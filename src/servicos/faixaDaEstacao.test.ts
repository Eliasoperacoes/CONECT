/**
 * A FAIXA DA ESTAÇÃO NO PC DE COMPRAS (Elias, 23/12/2026): parada tem cara
 * e botão. A estação parava e a faixa continuava dizendo "ativa" — ou nem
 * aparecia, quando ela não ligava ao abrir.
 */
import { test, expect } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { faixaDaEstacao, FaixaDaEstacaoNaTela } from '../componentes/AvisoEstacaoCotacao';

const base = { ativa: true, sites: { roles: 'ok', rolemar: 'ok' }, precisaRecarregar: false, problema: null } as const;

test('PC SEM A EXTENSÃO, ou que nunca foi a estação: nada aparece, nem com o motivo guardado', () => {
  expect(faixaDaEstacao({ ...base, ativa: false, sites: {}, problema: 'a extensão Cotador B2B não respondeu' }, false)).toEqual({ tipo: 'nada' });
  expect(faixaDaEstacao({ ...base, ativa: false, sites: {} }, true)).toEqual({ tipo: 'nada' });
});

test('O PC DA ESTAÇÃO que não ligou: faixa vermelha com o motivo', () => {
  expect(faixaDaEstacao({ ...base, ativa: false, sites: {}, problema: 'a extensão Cotador B2B não respondeu' }, true)).toEqual({
    tipo: 'parada',
    motivo: 'a extensão Cotador B2B não respondeu',
  });
});

test('ligada, mas o sinal não sai: parada — não "ativa"', () => {
  expect(faixaDaEstacao({ ...base, problema: 'o login do CONECTA venceu' }, true)).toEqual({ tipo: 'parada', motivo: 'o login do CONECTA venceu' });
});

test('extensão recarregada: parada, em qualquer PC', () => {
  expect(faixaDaEstacao({ ...base, ativa: false, precisaRecarregar: true }, false)).toEqual({ tipo: 'parada', motivo: 'a extensão foi recarregada' });
});

test('sem nenhum site aberto: no PC da estação é parada; em outro, só a linha discreta', () => {
  const fechados = { ...base, sites: { roles: 'fora', rolemar: 'fora' } } as const;
  expect(faixaDaEstacao(fechados, true)).toEqual({ tipo: 'parada', motivo: 'nenhum site de fornecedor aberto neste PC' });
  expect(faixaDaEstacao(fechados, false)).toEqual({ tipo: 'sem-sites-neste-pc' });
});

test('sites com problema pelo nome; todos ok, a linha discreta', () => {
  expect(faixaDaEstacao({ ...base, sites: { roles: 'ok', rolemar: 'deslogado', sky: 'fora' } }, true)).toEqual({
    tipo: 'sites-com-problema',
    problemas: ['Rolemar: deslogado', 'Sky: aba fechada'],
  });
  expect(faixaDaEstacao(base, true)).toEqual({ tipo: 'ativa', sites: 2 });
});

test('na tela: a parada tem o botão Reativar; os sites com problema, Conferir sites', () => {
  const tela = (faixa: Parameters<typeof FaixaDaEstacaoNaTela>[0]['faixa'], ocupado = false) =>
    renderToStaticMarkup(createElement(FaixaDaEstacaoNaTela, { faixa, ocupado, onReativar: () => {}, onConferir: () => {} }));
  const parada = tela({ tipo: 'parada', motivo: 'a extensão Cotador B2B não respondeu' });
  expect(parada).toContain('role="alert"');
  expect(parada).toContain('Estação de cotação parada: a extensão Cotador B2B não respondeu.');
  expect(parada).toContain('>Reativar</button>');
  expect(tela({ tipo: 'parada', motivo: 'x' }, true)).toContain('Reativando…');
  expect(tela({ tipo: 'sites-com-problema', problemas: ['Rolemar: deslogado'] })).toContain('>Conferir sites</button>');
  expect(tela({ tipo: 'nada' })).toBe('');
});
