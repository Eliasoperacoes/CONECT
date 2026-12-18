/**
 * A CHAVE DE QUEM CHAMA DE FORA (o Painel de compras, o sistema das notas).
 *
 * A `receber-parcelas-cartao` tem uma cópia desta função dentro dela: está
 * no ar e não foi republicada para não mexer no que funciona. Um teste
 * (funcaoReceberSituacaoEncomendas.test.ts) confere que as duas são iguais;
 * na próxima vez que ela for publicada, passa a importar daqui.
 */

/** Compara as chaves sem parar no primeiro caractere diferente: o tempo da resposta não ensina a chave. */
export const mesmaChave = (recebida: string, certa: string): boolean => {
  const a = new TextEncoder().encode(recebida);
  const b = new TextEncoder().encode(certa);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
};
