/**
 * O "ENCOMENDAR" DO CALLCENTER SEM O FATOR.
 *
 * Em 17/12/2026 o Werique Gonçalves de Sousa (Callcenter) cotou nos B2B, a
 * resposta veio e o botão não estava lá: sem o fator digitado o cartão o
 * escondia, sem dizer por quê. Sem fator continua sem encomenda, mas o botão
 * fica e leva ao campo do fator.
 */
import { test, expect } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { oQueOEncomendarFaz } from '../componentes/cotador/CartaoDaCotacao';
import type { ItemParaEncomendar } from '../componentes/cotador/JanelaEncomendar';

const item = { codigo: 'ABC123' } as ItemParaEncomendar;

test('sem o fator, o botão existe e pede o fator, sem encomendar', () => {
  const encomendadas: ItemParaEncomendar[] = [];
  let pedidos = 0;
  const tocar = oQueOEncomendarFaz((i) => encomendadas.push(i), true, () => pedidos++);
  expect(tocar).toBeDefined();
  tocar!(item);
  expect(pedidos).toBe(1);
  expect(encomendadas).toEqual([]);
});

test('com o fator (ou fora do Callcenter), o botão encomenda', () => {
  const encomendadas: ItemParaEncomendar[] = [];
  let pedidos = 0;
  oQueOEncomendarFaz((i) => encomendadas.push(i), false, () => pedidos++)!(item);
  expect(encomendadas).toEqual([item]);
  expect(pedidos).toBe(0);
});

test('sem quem encomende (sem banco), não há botão', () => {
  expect(oQueOEncomendarFaz(undefined, true, () => {})).toBeUndefined();
  expect(oQueOEncomendarFaz(undefined, false, () => {})).toBeUndefined();
});

test('o bloco do fornecedor usa a regra, e o cartão liga o pedido ao campo do fator', () => {
  const fonte = readFileSync(join(import.meta.dir, '../componentes/cotador/CartaoDaCotacao.tsx'), 'utf8');
  const bloco = fonte.slice(fonte.indexOf('const BlocoFornecedor'), fonte.indexOf('const BlocoDoComprador'));
  expect(bloco).toContain('oQueOEncomendarFaz(aoEncomendar, semPreco, aoPedirFator)');
  // A volta do jeito antigo: o botão sumia sem o fator
  expect(bloco).not.toContain('semPreco ? undefined');
  expect(fonte).toContain('aoPedirFator={pedirOFator}');
  expect(fonte).toContain('ref={campoDoFator}');
  expect(fonte).toContain('Digite o fator para encomendar');
});
