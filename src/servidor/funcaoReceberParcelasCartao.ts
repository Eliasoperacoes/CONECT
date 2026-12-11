/**
 * A FUNÇÃO DE SERVIDOR `receber-parcelas-cartao` (Supabase Edge Function, Deno).
 *
 * O Painel de compras lê o RSYS na rede interna e manda para cá as
 * parcelas de cartão, de 5 em 5 minutos (especificação da Conferência de
 * cartões, seção 3.1). O CONECTA não acessa o RSYS: só recebe.
 *
 *   POST, cabeçalho `x-chave: <CARTOES_API_CHAVE>`
 *   corpo:    { "parcelas": [...até 500], "removidas": ["id", ...] }
 *   resposta: { "gravadas": n, "removidas": n, "recusadas": [{ id, motivo }] }
 *
 * Sem a chave certa: 401 e nada é gravado. Sem a chave configurada no
 * Supabase, ninguém entra — a porta fica fechada, não aberta.
 *
 * Cada parcela é conferida em `parcelasDoRsys.ts` (a torta volta em
 * "recusadas"); as boas vão ao banco numa transação só, pela chave de
 * serviço (`cartoes_receber_parcelas`, cartoes-parcelas.sql). Mandar o
 * mesmo lote duas vezes não duplica nada.
 *
 * NÃO EDITE O ARQUIVO DA PASTA `supabase/functions/receber-parcelas-cartao`.
 * Ele é GERADO a partir deste (`bun scripts/gerar-funcao-apurar.ts`).
 */
import { conferirLote } from '../servicos/parcelasDoRsys';
import { chaveDeServico, responder } from './bancoNoServidor';

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(tratar: (req: Request) => Promise<Response>): void;
};

/** Compara as chaves sem parar no primeiro caractere diferente: o tempo da resposta não ensina a chave. */
const mesmaChave = (recebida: string, certa: string): boolean => {
  const a = new TextEncoder().encode(recebida);
  const b = new TextEncoder().encode(certa);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ erro: 'Use POST.' }, 405);

  const chave = Deno.env.get('CARTOES_API_CHAVE');
  if (!chave || !mesmaChave(req.headers.get('x-chave') ?? '', chave)) {
    return responder({ erro: 'Não autorizado.' }, 401);
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return responder({ erro: 'O corpo não é JSON.' }, 400);
  }

  const conferido = conferirLote(corpo);
  if (!conferido.ok) return responder({ erro: conferido.erro }, conferido.status);
  const { parcelas, removidas, recusadas } = conferido.lote;

  try {
    const servico = chaveDeServico();
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/cartoes_receber_parcelas`, {
      method: 'POST',
      headers: { apikey: servico, Authorization: `Bearer ${servico}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_parcelas: parcelas, p_removidas: removidas }),
    });
    if (!r.ok) {
      // Só o status e o código do banco: a mensagem do Postgres pode trazer a
      // linha recusada inteira ("Failing row contains…"), com valor e
      // autorização, e o registro do Supabase não é lugar de dado financeiro
      const erro = (await r.json().catch(() => ({}))) as { code?: string };
      throw new Error(`Gravação das parcelas: ${r.status} ${erro.code ?? 'sem código'}`);
    }
    const [gravado] = (await r.json()) as { gravadas: number; removidas: number }[];
    const resultado = { gravadas: gravado?.gravadas ?? 0, removidas: gravado?.removidas ?? 0, recusadas };
    // Só as contagens no registro do Supabase: as parcelas são dado financeiro
    console.log('Parcelas recebidas:', JSON.stringify({ ...resultado, recusadas: recusadas.length }));
    return responder(resultado);
  } catch (e) {
    console.error('Recebimento das parcelas falhou:', e instanceof Error ? e.message : e);
    return responder({ erro: 'A gravação falhou; nada foi gravado. Mande o lote de novo.' }, 500);
  }
});
