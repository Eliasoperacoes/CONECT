/**
 * O que a tela das divergências calcula (divergenciasCartao.ts), e as
 * regras que moram nos dois lados — tela e cartoes-cruzamento.sql — e não
 * podem divergir: os tipos e o tamanho mínimo do motivo. Dados INVENTADOS.
 */
import { describe, expect, test } from 'bun:test';
import { lerSql } from '../../scripts/bancoLocal';
import {
  comoFechou,
  contarPorTipo,
  motivoServe,
  nomesDoTexto,
  paraDivergencia,
  registroDaParcela,
  vendasDasParcelas,
  MOTIVO_MINIMO,
  NOME_DO_TIPO,
  O_QUE_FAZER,
  TIPOS_DE_DIVERGENCIA,
  type ParcelaNaDivergencia,
} from './divergenciasCartao';

const parcela = (mudar: Partial<ParcelaNaDivergencia> = {}): ParcelaNaDivergencia => ({
  id: '1-9001',
  maquininha: 'PRONTO',
  forma_pagamento: 'PRONTO VISA CREDITO',
  autorizacao: '123456',
  data_venda: '2026-07-30',
  valor_venda: 600,
  parcelas: 6,
  parcela: 5,
  valor_parcela: 100,
  vencimento: '2026-12-28',
  lancamento_caixa: 111111,
  duplicata: '022222/1',
  nf: 22222,
  serie: '3',
  pedido: 3333333,
  usuario_rsys: 44,
  aviso_rsys: null,
  ...mudar,
});

describe('o que a loja lê', () => {
  test('os números de registro do RSYS, para achar o lançamento (seção 6)', () => {
    expect(registroDaParcela(parcela())).toBe('Lançamento 111111 · Duplicata 022222/1 · NF 22222/3 · Pedido 3333333 · Usuário 44');
  });

  test('o que o RSYS não trouxe fica de fora, sem "null" no meio', () => {
    expect(registroDaParcela(parcela({ duplicata: null, nf: null, pedido: null }))).toBe('Lançamento 111111 · Usuário 44');
    expect(registroDaParcela(parcela({ serie: null }))).toContain('NF 22222 ·');
  });

  test('as parcelas viram vendas pelo lançamento — o registro aparece uma vez por venda', () => {
    const vendas = vendasDasParcelas([
      parcela({ id: '1-1' }),
      parcela({ id: '1-2', parcela: 6 }),
      parcela({ id: '1-3', lancamento_caixa: 222222 }),
      parcela({ id: '1-4', lancamento_caixa: null }),
    ]);
    expect(vendas.map((v) => v.map((p) => p.id))).toEqual([['1-1', '1-2'], ['1-3'], ['1-4']]);
  });

  test('a contagem dos filtros: todo tipo aparece, mesmo com zero', () => {
    const conta = contarPorTipo([{ tipo: 'so_rsys' }, { tipo: 'so_rsys' }, { tipo: 'confirmar_par' }]);
    expect(conta.so_rsys).toBe(2);
    expect(conta.confirmar_par).toBe(1);
    expect(conta.valor_diferente).toBe(0);
    expect(Object.keys(conta)).toEqual(TIPOS_DE_DIVERGENCIA);
  });

  test('como fechou: corrigida, à mão com o motivo, par confirmado', () => {
    const em = '2026-12-12T17:30:00Z';
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'corrigida', fechadaPorNome: null, justificativa: null })).toBe('Corrigida em 12/12/2026, 14:30');
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'a_mao', fechadaPorNome: 'Ana Teste', justificativa: 'Estorno' })).toBe(
      'Fechada à mão por Ana Teste em 12/12/2026, 14:30: Estorno'
    );
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'par_confirmado', fechadaPorNome: 'Ana Teste', justificativa: null })).toBe(
      'Par confirmado por Ana Teste em 12/12/2026, 14:30'
    );
    expect(comoFechou({ fechadaEm: null, fechadaComo: null, fechadaPorNome: null, justificativa: null })).toBe('');
  });

  test('o que vem do banco: jsonb vazio ou ausente vira lista vazia', () => {
    const d = paraDivergencia({ id: '7', loja: 'Palmeiras', tipo: 'so_extrato', rsys: null, extrato: [{ nsu: '1' }], aberta_em: 'x' });
    expect(d.id).toBe(7);
    expect(d.rsys).toEqual([]);
    expect(d.candidatos).toEqual([]);
    expect(d.extrato).toHaveLength(1);
  });

  test('os nomes digitados da maquininha: um por linha, sem vazio, sem repetido, sem espaço sobrando', () => {
    expect(nomesDoTexto('  PAGSEGURO   1 \n\nPAGBANK\nPAGBANK\n')).toEqual(['PAGSEGURO 1', 'PAGBANK']);
  });

  test('todo tipo tem nome e o que fazer', () => {
    for (const t of TIPOS_DE_DIVERGENCIA) {
      expect(NOME_DO_TIPO[t]).toBeTruthy();
      expect(O_QUE_FAZER[t]).toBeTruthy();
    }
  });
});

describe('a tela e o banco dizem o mesmo (cartoes-cruzamento.sql)', () => {
  const sql = lerSql('cartoes-cruzamento.sql');

  test('os tipos de divergência são os mesmos, na mesma ordem', () => {
    const doBanco = /tipo\s+text not null check \(tipo in \(([^)]*)\)\)/.exec(sql)?.[1];
    expect(doBanco).toBeTruthy();
    expect([...doBanco!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(TIPOS_DE_DIVERGENCIA);
  });

  test('o motivo mínimo para fechar à mão é o mesmo', () => {
    const doBanco = /length\(btrim\(coalesce\(p_justificativa, ''\)\)\) < (\d+)/.exec(sql)?.[1];
    expect(Number(doBanco)).toBe(MOTIVO_MINIMO);
    expect(motivoServe('a'.repeat(MOTIVO_MINIMO))).toBe(true);
    expect(motivoServe(`  ${'a'.repeat(MOTIVO_MINIMO - 1)}   `)).toBe(false);
  });
});
