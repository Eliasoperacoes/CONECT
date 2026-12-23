/**
 * O AVISO NO CELULAR DOS RECADOS DAS ENCOMENDAS (Elias, 18/12/2026).
 *
 * O recado nasce no banco, na mesma transação da chegada (a função
 * `encomendas_receber_das_notas`); o toque no bolso é pedido à `enviar-aviso`,
 * onde mora o Firebase, pelo caminho dos recados do servidor, com o segredo
 * dos agendamentos. Lá só entra id de recado de encomenda recém-criado, e o
 * texto sai do banco.
 *
 * Falhar aqui não desfaz nada: a encomenda já mudou e o recado já está no
 * chat. Por isso não lança erro — só registra.
 */
import { chavePublica } from './bancoNoServidor';

declare const Deno: { env: { get(nome: string): string | undefined } };

/** O teto do caminho dos recados na `enviar-aviso`. */
export const RECADOS_POR_AVISO = 100;

export const avisarNoCelular = async (recados: string[]): Promise<void> => {
  if (recados.length === 0) return;
  const segredo = Deno.env.get('APURAR_SEGREDO');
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
