/**
 * A FUNÇÃO DE SERVIDOR `enviar-encomendas-notas` (Supabase Edge Function, Deno).
 *
 * A conversa com o sistema das notas, nos dois sentidos, numa chamada só —
 * quem chama é o agendamento de minuto em minuto (encomendas-envio-agendar.sql),
 * com o segredo dos agendamentos.
 *
 * 1. O ENVIO (parte 2): a encomenda que Compras pediu ao fornecedor vai para
 *    lá sozinha, para a peça ser esperada sem ninguém digitar de novo;
 *    cancelada depois de ir, o cancelamento vai também.
 *
 *      POST <NOTAS_RECEBER_URL>, `x-chave: <NOTAS_ENVIO_CHAVE>`
 *      { "encomendas": [...], "canceladas": [{ conecta_id, destino }] }
 *      → { "recebidas", "atualizadas", "canceladas", "recusadas": [{ conecta_id, motivo }] }
 *
 * 2. A BUSCA (parte 1, Elias 23/12/2026: "CONECTA busca"): o que aconteceu
 *    lá com a nota de cada encomenda — lançada, em conferência, conferida.
 *    O sistema das notas não tem agendamento: ele guarda cada evento numa
 *    fila, e o CONECTA vem buscar. Falhou, a fila espera a próxima busca; e
 *    o CONECTA não precisa de rota pública para receber.
 *
 *      GET <NOTAS_EVENTOS_URL>?depois=<n>&limite=500, `x-chave: <NOTAS_ENVIO_CHAVE>`
 *      → { "eventos": [{ evento_id, conecta_id, situacao, ... }], "ultimo": <n> }
 *
 *    Os eventos vão para `encomendas_receber_das_notas` (a mesma regra de
 *    sempre: idempotente pelo evento_id); só depois o marcador avança.
 *
 * Sem custo e sem a observação (o cliente) no envio: o banco nem põe no lote.
 *
 * NÃO EDITE O ARQUIVO DA PASTA `supabase/functions/enviar-encomendas-notas`.
 * Ele é GERADO a partir deste (`bun scripts/gerar-funcao-apurar.ts`).
 */
import { chaveDeServico, responder } from './bancoNoServidor';
import { mesmaChave } from './chaveDeFora';
import { avisarNoCelular } from './recadosNoCelular';

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(tratar: (req: Request) => Promise<Response>): void;
};

/** Quantas encomendas por chamada. O resto vai no minuto seguinte. */
export const POR_LOTE = 200;
/** Quantos eventos por busca: o teto de `encomendas_receber_das_notas`. */
export const EVENTOS_POR_BUSCA = 500;
/** Quanto esperar o sistema das notas responder. */
export const ESPERA_MS = 30_000;

interface Lote {
  encomendas: { conecta_id: string }[];
  /** Com o destino da peça do cliente que desistiu: devolver, estoque, ou nulo (só cancelada) */
  canceladas: { conecta_id: string; destino: string | null }[];
}
interface Falha {
  conecta_id: string;
  motivo: string;
}

/** O erro de uma função do banco: só o status e o código (a mensagem do Postgres pode trazer a linha inteira) */
class ErroDoBanco extends Error {
  constructor(
    nome: string,
    readonly status: number,
    readonly codigo: string
  ) {
    super(`${nome}: ${status} ${codigo}`);
  }
}

const rpc = async <T,>(nome: string, args: Record<string, unknown>): Promise<T> => {
  const servico = chaveDeServico();
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${nome}`, {
    method: 'POST',
    headers: { apikey: servico, Authorization: `Bearer ${servico}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) {
    const codigo = ((await r.json().catch(() => ({}))) as { code?: string }).code ?? 'sem código';
    throw new ErroDoBanco(nome, r.status, codigo);
  }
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

const motivoDaFalha = (e: unknown) =>
  e instanceof Error && e.name === 'TimeoutError' ? 'sem resposta em 30 s' : 'sem conexão';

interface ResumoDoEnvio {
  enviadas: number;
  cancelamentos: number;
  falhas: number;
  /** O que deu errado na chamada inteira; vazio, deu certo */
  erro: string;
}

const enviar = async (destino: string, chave: string): Promise<ResumoDoEnvio> => {
  const lote = await rpc<Lote>('encomendas_envio_notas_lote', { p_limite: POR_LOTE });
  const novas = (lote.encomendas ?? []).map((e) => String(e.conecta_id));
  const canceladas = (lote.canceladas ?? []).map((c) => String(c.conecta_id));
  if (novas.length === 0 && canceladas.length === 0) return { enviadas: 0, cancelamentos: 0, falhas: 0, erro: '' };
  const enviados = new Set([...novas, ...canceladas]);

  let falhas: Falha[] | null;
  let motivoGeral = '';
  try {
    const r = await fetch(destino, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-chave': chave },
      body: JSON.stringify({ encomendas: lote.encomendas ?? [], canceladas: lote.canceladas ?? [] }),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    falhas = r.ok ? lerResposta(await r.json().catch(() => null), enviados) : null;
    if (!r.ok) motivoGeral = `o sistema das notas respondeu ${r.status}`;
    else if (!falhas) motivoGeral = 'resposta fora do contrato';
  } catch (e) {
    falhas = null;
    motivoGeral = motivoDaFalha(e);
  }

  // A chamada inteira falhou: o lote todo volta para a fila, com o motivo
  if (!falhas) falhas = [...enviados].map((conecta_id) => ({ conecta_id, motivo: motivoGeral }));
  const recusadas = new Set(falhas.map((f) => f.conecta_id));
  const resultado = await rpc<{ aceitas: number; canceladas: number; falhas: number }>('encomendas_envio_notas_resultado', {
    p_aceitas: novas.filter((id) => !recusadas.has(id)),
    p_canceladas_aceitas: canceladas.filter((id) => !recusadas.has(id)),
    p_falhas: falhas,
  });
  return { enviadas: resultado.aceitas, cancelamentos: resultado.canceladas, falhas: resultado.falhas, erro: motivoGeral };
};

interface ResumoDaBusca {
  eventos: number;
  aplicadas: number;
  repetidas: number;
  recusadas: number;
  erro: string;
}

/** A resposta da fila de lá, conferida. Fora do contrato: nada é aplicado e o marcador não anda. */
const lerEventos = (corpo: unknown, depois: number): { eventos: unknown[]; ultimo: number } | null => {
  const c = corpo as { eventos?: unknown; ultimo?: unknown } | null;
  if (!c || !Array.isArray(c.eventos) || c.eventos.length > EVENTOS_POR_BUSCA) return null;
  if (typeof c.ultimo !== 'number' || !Number.isSafeInteger(c.ultimo) || c.ultimo < depois) return null;
  // Evento sem marcador que ande não pode chegar: seria lido de novo para sempre
  if (c.eventos.length > 0 && c.ultimo === depois) return null;
  return { eventos: c.eventos, ultimo: c.ultimo };
};

const buscar = async (origem: string, chave: string): Promise<ResumoDaBusca> => {
  const vazio = { eventos: 0, aplicadas: 0, repetidas: 0, recusadas: 0 };
  const depois = Number(await rpc<number>('encomendas_notas_marcador', {}));
  const url = new URL(origem);
  url.searchParams.set('depois', String(depois));
  url.searchParams.set('limite', String(EVENTOS_POR_BUSCA));

  let lido: { eventos: unknown[]; ultimo: number } | null;
  try {
    const r = await fetch(url.toString(), { headers: { 'x-chave': chave }, signal: AbortSignal.timeout(ESPERA_MS) });
    if (!r.ok) return { ...vazio, erro: `a fila de lá respondeu ${r.status}` };
    lido = lerEventos(await r.json().catch(() => null), depois);
  } catch (e) {
    return { ...vazio, erro: motivoDaFalha(e) };
  }
  if (!lido) return { ...vazio, erro: 'fila fora do contrato' };
  if (lido.eventos.length === 0) return { ...vazio, erro: '' };

  let feito: { aplicadas?: number; repetidas?: number; recusadas?: unknown[]; recados?: string[] };
  try {
    feito = await rpc('encomendas_receber_das_notas', { p_atualizacoes: lido.eventos });
  } catch (e) {
    // Desligada no CONECTA: a fila fica lá, intacta, para quando ligar
    if (e instanceof ErroDoBanco && e.codigo === '55000') return { ...vazio, eventos: lido.eventos.length, erro: 'integração desligada no CONECTA' };
    throw e;
  }
  await avisarNoCelular(Array.isArray(feito.recados) ? feito.recados : []);
  // Só depois de gravado: o marcador nunca passa à frente do que entrou
  await rpc('encomendas_notas_marcador_salvar', { p_marcador: lido.ultimo });
  return {
    eventos: lido.eventos.length,
    aplicadas: feito.aplicadas ?? 0,
    repetidas: feito.repetidas ?? 0,
    recusadas: Array.isArray(feito.recusadas) ? feito.recusadas.length : 0,
    erro: '',
  };
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ erro: 'Use POST.' }, 405);

  const segredo = Deno.env.get('APURAR_SEGREDO');
  if (!segredo || !mesmaChave(req.headers.get('x-apurar-segredo') ?? '', segredo)) {
    return responder({ erro: 'Não autorizado.' }, 401);
  }

  // A chave vai no cabeçalho: só por https, e só para os endereços configurados
  const destino = Deno.env.get('NOTAS_RECEBER_URL') ?? '';
  const origem = Deno.env.get('NOTAS_EVENTOS_URL') ?? '';
  const chave = Deno.env.get('NOTAS_ENVIO_CHAVE') ?? '';
  if (!destino.startsWith('https://') || !origem.startsWith('https://') || !chave) {
    return responder({ erro: 'Falta NOTAS_RECEBER_URL ou NOTAS_EVENTOS_URL (https), ou NOTAS_ENVIO_CHAVE, nos Secrets.' }, 503);
  }

  try {
    // Um sentido não segura o outro: o envio falhar não impede a busca
    const envio = await enviar(destino, chave).catch((e): ResumoDoEnvio => {
      console.error('Envio das encomendas:', e instanceof Error ? e.message : e);
      return { enviadas: 0, cancelamentos: 0, falhas: 0, erro: 'o envio falhou no CONECTA' };
    });
    const busca = await buscar(origem, chave).catch((e): ResumoDaBusca => {
      console.error('Busca dos eventos:', e instanceof Error ? e.message : e);
      return { eventos: 0, aplicadas: 0, repetidas: 0, recusadas: 0, erro: 'a busca falhou no CONECTA' };
    });

    // Só as contagens no registro do Supabase
    const resumo = {
      enviadas: envio.enviadas,
      cancelamentos: envio.cancelamentos,
      falhas: envio.falhas,
      eventos: busca.eventos,
      aplicadas: busca.aplicadas,
      repetidas: busca.repetidas,
      recusadas: busca.recusadas,
      ...(envio.erro ? { erroNoEnvio: envio.erro } : {}),
      ...(busca.erro ? { erroNaBusca: busca.erro } : {}),
    };
    if (envio.erro || busca.erro) console.error('Sistema das notas:', JSON.stringify(resumo));
    else if (envio.enviadas || envio.cancelamentos || busca.eventos) console.log('Sistema das notas:', JSON.stringify(resumo));
    return responder(resumo, envio.erro || busca.erro ? 502 : 200);
  } catch (e) {
    console.error('Sistema das notas:', e instanceof Error ? e.message : e);
    return responder({ erro: 'A conversa falhou; o agendamento tenta de novo.' }, 500);
  }
});
