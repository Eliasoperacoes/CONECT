/**
 * A FUNÇÃO DE SERVIDOR `receber-situacao-encomendas` (Supabase Edge Function, Deno).
 *
 * O sistema das notas (a conferência das notas de entrada) conta ao
 * CONECTA o que aconteceu com a peça de cada encomenda: a nota lançada, a
 * conferência começada, a conferência concluída (com a quantidade e a
 * divergência). O CONECTA muda a encomenda pela mesma regra dos botões de
 * Compras (encomendas-sistema-notas.sql).
 *
 *   POST, cabeçalho `x-chave: <NOTAS_API_CHAVE>`
 *   corpo:    { "atualizacoes": [...até 500] }
 *   resposta: { "aplicadas": n, "repetidas": n, "recusadas": [{ evento_id, motivo }] }
 *
 * Sem a chave certa: 401 e nada é gravado. Sem a chave configurada no
 * Supabase, ninguém entra. Com a integração desligada no banco
 * (config_compras.integracao_notas_ligada), 503 e nada muda: o sistema das
 * notas guarda e manda de novo depois. Mandar o mesmo evento duas vezes não
 * repete nada (evento_id).
 *
 * NÃO EDITE O ARQUIVO DA PASTA `supabase/functions/receber-situacao-encomendas`.
 * Ele é GERADO a partir deste (`bun scripts/gerar-funcao-apurar.ts`).
 */
import { chavePublica, chaveDeServico, responder } from './bancoNoServidor';
import { mesmaChave } from './chaveDeFora';

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(tratar: (req: Request) => Promise<Response>): void;
};

/** O teto da função do banco: um lote maior é recusado antes de ir até lá. */
export const MAXIMO_DO_LOTE = 500;

/** O teto do caminho dos recados na `enviar-aviso`. */
export const RECADOS_POR_AVISO = 100;

/**
 * O AVISO NO CELULAR (Elias, 18/12/2026). O recado nasce no banco, na
 * mesma transação da chegada ou do problema; o toque no bolso é pedido à
 * `enviar-aviso`, onde mora o Firebase, pelo caminho dos recados do
 * servidor, com o segredo dos agendamentos. Lá só entra id de recado de
 * encomenda recém-criado, e o texto sai do banco.
 *
 * Falhar aqui não desfaz nada nem muda a resposta: a encomenda já mudou e
 * o recado já está no chat. Mandar o lote de novo só daria "repetida".
 */
const avisarNoCelular = async (recados: string[]): Promise<void> => {
  const segredo = Deno.env.get('APURAR_SEGREDO');
  if (recados.length === 0) return;
  if (!segredo) {
    console.error('Aviso dos recados: sem APURAR_SEGREDO no ambiente; o recado ficou só no chat.');
    return;
  }
  try {
    for (let i = 0; i < recados.length; i += RECADOS_POR_AVISO) {
      const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/enviar-aviso`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: chavePublica(), 'x-apurar-segredo': segredo },
        body: JSON.stringify({ recadosDoServidor: recados.slice(i, i + RECADOS_POR_AVISO) }),
      });
      if (!r.ok) console.error('Aviso dos recados: enviar-aviso respondeu', r.status);
    }
  } catch (e) {
    console.error('Aviso dos recados falhou:', e instanceof Error ? e.message : e);
  }
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ erro: 'Use POST.' }, 405);

  const chave = Deno.env.get('NOTAS_API_CHAVE');
  if (!chave || !mesmaChave(req.headers.get('x-chave') ?? '', chave)) {
    return responder({ erro: 'Não autorizado.' }, 401);
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return responder({ erro: 'O corpo não é JSON.' }, 400);
  }
  const atualizacoes = (corpo as { atualizacoes?: unknown } | null)?.atualizacoes;
  if (!Array.isArray(atualizacoes)) return responder({ erro: 'Mande { "atualizacoes": [...] }.' }, 400);
  if (atualizacoes.length > MAXIMO_DO_LOTE) return responder({ erro: `Até ${MAXIMO_DO_LOTE} atualizações por vez.` }, 413);

  try {
    const servico = chaveDeServico();
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/encomendas_receber_das_notas`, {
      method: 'POST',
      headers: { apikey: servico, Authorization: `Bearer ${servico}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_atualizacoes: atualizacoes }),
    });
    if (!r.ok) {
      // Só o status e o código do banco: a mensagem do Postgres pode trazer
      // a linha inteira, e o registro do Supabase não é lugar de dado
      const erro = (await r.json().catch(() => ({}))) as { code?: string };
      if (erro.code === '55000') {
        return responder({ erro: 'A integração está desligada no CONECTA. Guarde e mande de novo depois.' }, 503);
      }
      throw new Error(`Recebimento das encomendas: ${r.status} ${erro.code ?? 'sem código'}`);
    }
    const feito = (await r.json()) as { aplicadas: number; repetidas: number; recusadas: unknown[]; recados: string[] };
    const resultado = { aplicadas: feito.aplicadas ?? 0, repetidas: feito.repetidas ?? 0, recusadas: feito.recusadas ?? [] };
    // Só as contagens no registro do Supabase
    console.log(
      'Encomendas recebidas:',
      JSON.stringify({ ...resultado, recusadas: resultado.recusadas.length, recados: feito.recados?.length ?? 0 })
    );
    await avisarNoCelular(Array.isArray(feito.recados) ? feito.recados : []);
    return responder(resultado);
  } catch (e) {
    console.error('Recebimento das encomendas falhou:', e instanceof Error ? e.message : e);
    return responder({ erro: 'A gravação falhou; nada foi gravado. Mande o lote de novo.' }, 500);
  }
});
