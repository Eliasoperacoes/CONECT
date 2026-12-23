/**
 * A COMPARAÇÃO DA CHAVE DE QUEM CHAMA DE FORA: uma só, em `chaveDeFora.ts`.
 * A `receber-parcelas-cartao` tem uma cópia dentro dela (está no ar e não
 * foi republicada); este teste prende as duas iguais.
 */
import { test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { mesmaChave } from './chaveDeFora';

test('a comparação da chave é a mesma da receber-parcelas-cartao (a cópia que está no ar)', () => {
  const corpo = (arquivo: string) => {
    const t = readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
    const i = t.indexOf('const mesmaChave = ');
    return t.slice(i, t.indexOf('\n};\n', i) + 3);
  };
  const daqui = corpo('src/servidor/chaveDeFora.ts');
  expect(daqui.length).toBeGreaterThan(200);
  expect(corpo('src/servidor/funcaoReceberParcelasCartao.ts')).toBe(daqui);
});

test('só a chave inteira e igual passa', () => {
  expect(mesmaChave('chave-certa', 'chave-certa')).toBe(true);
  for (const errada of ['', 'chave-cert', 'chave-certa-', 'Chave-certa', 'chave-certb']) {
    expect(mesmaChave(errada, 'chave-certa')).toBe(false);
  }
});
