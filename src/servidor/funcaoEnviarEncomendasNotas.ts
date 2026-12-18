/**
 * A FUNÇÃO DE SERVIDOR `enviar-encomendas-notas` (Supabase Edge Function, Deno).
 *
 * Parte 2 da integração com o sistema das notas: a encomenda que Compras
 * pediu ao fornecedor vai para lá sozinha, para a peça ser esperada sem
 * ninguém digitar de novo; cancelada depois de ir, o cancelamento vai também.
 *
 * Quem chama é o agendamento de minuto em minuto (encomendas-envio-agendar.sql),
 * com o segredo dos agendamentos, e só quando o banco diz que há o que
 * enviar. A função pede o lote ao banco (encomendas-envio-notas.sql), manda
 * ao sistema das notas e conta de volta o que foi aceito.
 *
 *   para lá:   POST <NOTAS_RECEBER_URL>, cabeçalho `x-chave: <NOTAS_ENVIO_CHAVE>`
 *              { "encomendas": [...], "canceladas": [conecta_id] }
 *   de lá:     { "recebidas", "atualizadas", "canceladas", "recusadas": [{ conecta_id, motivo }] }
 *
 * Sem custo e sem a observação (o cliente): o banco nem põe no lote.
 * Falhou (fora do ar, resposta torta, recusada): o banco anota e tenta de
 * novo mais tarde. Lá é idempotente pelo conecta_id, então mandar de novo
 * não duplica.
 *
 * NÃO EDITE O ARQUIVO DA PASTA `supabase/functions/enviar-encomendas-notas`.
 * Ele é GERADO a partir deste (`bun scripts/gerar-funcao-apurar.ts`).
 */
import { chaveDeServico, responder } from './bancoNoServidor';
import { mesmaChave } from './chaveDeFora';

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(tratar: (req: Request) => Promise<Response>): void;
};

/** Quantas encomendas por chamada. O resto vai no minuto seguinte. */
export const POR_LOTE = 200;
/** Quanto esperar o sistema das notas responder. */
export const ESPERA_MS = 30_000;

interface Lote {
  encomendas: { conecta_id: string }[];
  canceladas: string[];
}
interface Falha {
  conecta_id: string;
  motivo: string;
}

const rpc = async <T,>(nome: string, args: Record<string, unknown>): Promise<T> => {
  const servico = chaveDeServico();
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: servico, Authorization: `Bearer ${servico}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  // Só o status e o código: a mensagem do Postgres pode trazer a linha inteira
  if (!r.ok) throw new Error(`${nome}: ${r.status} ${((await r.json().catch(() => ({}))) as { code?: string }).code ?? 'sem código'}`);
  return (await r.json()) as T;
};

/** A resposta de lá, conferida: o que não tiver o formato do contrato conta como falha. */
const lerResposta = (corpo: unknown, enviados: Set<string>): Falha[] | null => {
  const recusadas = (corpo as { recusadas?: unknown } | null)?.recusadas;
  if (!Array.isArray(recusadas)) return null;
  return recusadas
    .map((r) => ({
      conecta_id: String((r as Falha | null)?.conecta_id ?? ''),
      motivo: String((r as Falha | null)?.motivo ?? 'recusada').slice(0, 300),
    }))
    .filter((r) => enviados.has(r.conecta_id));
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ erro: 'Use POST.' }, 405);

  const segredo = Deno.env.get('APURAR_SEGREDO');
  if (!segredo || !mesmaChave(req.headers.get('x-apurar-segredo') ?? '', segredo)) {
    return responder({ erro: 'Não autorizado.' }, 401);
  }

  // A chave vai no cabeçalho: só por https, e só para o endereço configurado
  const destino = Deno.env.get('NOTAS_RECEBER_URL') ?? '';
  const chave = Deno.env.get('NOTAS_ENVIO_CHAVE') ?? '';
  if (!destino.startsWith('https://') || !chave) {
    return responder({ erro: 'Falta NOTAS_RECEBER_URL (https) ou NOTAS_ENVIO_CHAVE nos Secrets.' }, 503);
  }

  try {
    const lote = await rpc<Lote>('encomendas_envio_notas_lote', { p_limite: POR_LOTE });
    const novas = (lote.encomendas ?? []).map((e) => String(e.conecta_id));
    const canceladas = (lote.canceladas ?? []).map(String);
    if (novas.length === 0 && canceladas.length === 0) return responder({ enviadas: 0, cancelamentos: 0, falhas: 0 });
    const enviados = new Set([...novas, ...canceladas]);

    let falhas: Falha[] | null;
    let motivoGeral = '';
    try {
      const r = await fetch(destino, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-chave': chave },
        body: JSON.stringify({ encomendas: lote.encomendas ?? [], canceladas }),
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      falhas = r.ok ? lerResposta(await r.json().catch(() => null), enviados) : null;
      if (!r.ok) motivoGeral = `o sistema das notas respondeu ${r.status}`;
      else if (!falhas) motivoGeral = 'resposta fora do contrato';
    } catch (e) {
      falhas = null;
      motivoGeral = e instanceof Error && e.name === 'TimeoutError' ? 'sem resposta em 30 s' : 'sem conexão';
    }

    // A chamada inteira falhou: o lote todo volta para a fila, com o motivo
    if (!falhas) {
      falhas = [...enviados].map((conecta_id) => ({ conecta_id, motivo: motivoGeral }));
    }
    const recusadas = new Set(falhas.map((f) => f.conecta_id));
    const resultado = await rpc<{ aceitas: number; canceladas: number; falhas: number }>('encomendas_envio_notas_resultado', {
      p_aceitas: novas.filter((id) => !recusadas.has(id)),
      p_canceladas_aceitas: canceladas.filter((id) => !recusadas.has(id)),
      p_falhas: falhas,
    });

    // Só as contagens no registro do Supabase
    const resumo = { enviadas: resultado.aceitas, cancelamentos: resultado.canceladas, falhas: resultado.falhas };
    if (motivoGeral) console.error('Envio das encomendas falhou:', motivoGeral, JSON.stringify(resumo));
    else console.log('Encomendas enviadas:', JSON.stringify(resumo));
    return responder(resumo, motivoGeral ? 502 : 200);
  } catch (e) {
    console.error('Envio das encomendas:', e instanceof Error ? e.message : e);
    return responder({ erro: 'O envio falhou; o agendamento tenta de novo.' }, 500);
  }
});
