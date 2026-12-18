/**
 * A CONFERÊNCIA CONCLUÍDA: em que pé está cada extrato, o relatório para
 * imprimir e a planilha. Dados INVENTADOS.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import * as XLSX from 'xlsx';
import {
  COLUNAS_DO_RELATORIO,
  htmlDoRelatorio,
  linhasDoRelatorio,
  nomeDaPlanilha,
  planilhaDoRelatorio,
  resumoDoRelatorio,
  situacaoDaConferencia,
  type ConferenciaConcluida,
} from './conferenciasConcluidas';
import type { Divergencia } from './divergenciasCartao';

const andamento = (mudar = {}) => ({ extratoId: 'e1', divergencias: 5, abertas: 2, cruzado: true, conferencia: null, ...mudar });

describe('em que pé está a conferência do extrato', () => {
  test('falta ciência: quantas já têm, de quantas', () => {
    expect(situacaoDaConferencia(andamento())).toEqual({ tipo: 'falta_ciencia', comCiencia: 3, total: 5 });
  });
  test('todas com ciência: pronta para concluir — e sem nenhuma divergência também', () => {
    expect(situacaoDaConferencia(andamento({ abertas: 0 }))).toEqual({ tipo: 'pronta', total: 5 });
    expect(situacaoDaConferencia(andamento({ divergencias: 0, abertas: 0 }))).toEqual({ tipo: 'pronta', total: 0 });
  });
  test('sem o cruzamento com o extrato, "nenhuma aberta" não quer dizer nada: aguarda', () => {
    expect(situacaoDaConferencia(andamento({ divergencias: 0, abertas: 0, cruzado: false }))).toEqual({ tipo: 'aguardando_cruzamento' });
  });
  test('concluída vence o resto, e conta as que o cruzamento abriu depois', () => {
    const conferencia = { id: 7, concluidaEm: '2026-12-18T15:00:00Z', concluidaPorNome: 'Ana' };
    expect(situacaoDaConferencia(andamento({ conferencia, divergencias: 1, abertas: 1 }))).toEqual({ tipo: 'concluida', ...conferencia, novas: 1 });
  });
});

const divergencia = (mudar: Partial<Divergencia>): Divergencia => ({
  id: 1,
  loja: 'Pirassununga',
  tipo: 'valor_diferente',
  maquininha: 'Cielo 1006601942',
  dia: '2026-11-10',
  rsys: [
    {
      id: '1-10021', maquininha: 'CIELO 1006601942', forma_pagamento: 'CIELO VISA', autorizacao: 'A2002', data_venda: '2026-11-10',
      valor_venda: 80, parcelas: 1, parcela: 1, valor_parcela: 80, vencimento: '2026-12-12', lancamento_caixa: 2002,
      duplicata: '2002/1', nf: 2002, serie: '3', pedido: 7002, usuario_rsys: 21, aviso_rsys: null,
    },
  ],
  extrato: [
    { arquivo: 'x.xlsx', estabelecimento: 'CIELO 1006601942', data_venda: '2026-11-10', data_pagamento: '2026-12-12', autorizacao: 'A2002', nsu: null, parcela: 1, parcelas: 1, valor_bruto: 85, valor_liquido: null },
  ],
  candidatos: [],
  abertaEm: '2026-12-01T10:00:00Z',
  fechadaEm: '2026-12-18T14:30:00Z',
  fechadaComo: 'a_mao',
  fechadaPorNome: 'Ana <b>Teste</b>',
  justificativa: 'erro do extrato',
  ...mudar,
});
const conferencia = (divergencias: Divergencia[]): ConferenciaConcluida => ({
  id: 7, extratoId: 'e1', loja: 'Pirassununga', formato: 'cielo', adquirente: 'CIELO', estabelecimentos: 'CIELO 1006601942',
  inicio: '2026-11-01', fim: '2026-11-30', arquivo: 'Recebiveis.xlsx', linhas: 40, enviadoPorNome: 'Dani', enviadoEm: '2026-12-17T12:00:00Z',
  concluidaEm: '2026-12-18T15:00:00Z', concluidaPorNome: 'Dani', casadas: 38, divergencias,
});

describe('o relatório', () => {
  test('uma linha por divergência, com os dois lados, o registro do RSYS e quem deu ciência', () => {
    const [l] = linhasDoRelatorio(conferencia([divergencia({})]));
    expect(l).toHaveLength(COLUNAS_DO_RELATORIO.length);
    // O "R$" do toLocaleString vem com espaço inseparável
    expect(Object.fromEntries(COLUNAS_DO_RELATORIO.map((k, i) => [k, l[i].replace(/ /g, ' ')]))).toEqual({
      Quando: '18/12/2026, 11:30',
      Divergência: 'Valor diferente',
      Maquininha: 'Cielo 1006601942',
      Venda: '10/11/2026',
      Referência: 'Aut. A2002',
      'No extrato': '1/1 R$ 85,00',
      'No RSYS': '1/1 R$ 80,00',
      'Registro no RSYS': 'Lançamento 2002 · Duplicata 2002/1 · NF 2002/3 · Pedido 7002 · Usuário 21',
      'Como fechou': 'Ciente',
      Por: 'Ana <b>Teste</b>',
      Observação: 'erro do extrato',
    });
  });

  test('o resumo conta por tipo e por jeito de fechar, só o que aparece', () => {
    const c = conferencia([
      divergencia({}),
      divergencia({ id: 2, tipo: 'so_rsys', extrato: [] }),
      divergencia({ id: 3, tipo: 'so_rsys', extrato: [], fechadaComo: 'corrigida', fechadaPorNome: null }),
    ]);
    expect(resumoDoRelatorio(c)).toEqual({
      porTipo: [['Valor diferente', 1], ['Só no RSYS', 2]],
      porComo: [['Ciente', 2], ['Corrigida', 1]],
    });
  });

  test('no HTML, o que vem do banco não vira marcação', () => {
    const html = htmlDoRelatorio(conferencia([divergencia({ justificativa: '<script>alert(1)</script>' })]));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>Teste</b>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('<title>Conferência CIELO 1006601942 · Pirassununga · 01/11/2026 a 30/11/2026</title>');
  });

  test('sem divergência, o relatório diz que tudo casou', () => {
    expect(htmlDoRelatorio(conferencia([]))).toContain('Nenhuma divergência');
  });

  test('a planilha: o cabeçalho em cima, as colunas e uma linha por divergência', () => {
    const livro = XLSX.read(XLSX.write(planilhaDoRelatorio(XLSX, conferencia([divergencia({})])), { type: 'buffer', bookType: 'xlsx' }));
    const linhas = XLSX.utils.sheet_to_json<string[]>(livro.Sheets['Conferência'], { header: 1, defval: '' });
    expect(linhas[0][0]).toBe('Conferência de cartões');
    expect(linhas[1].slice(0, 2)).toEqual(['Loja', 'Pirassununga']);
    const i = linhas.findIndex((l) => l[0] === 'Divergência');
    expect(linhas[i]).toEqual([...COLUNAS_DO_RELATORIO]);
    expect(linhas.slice(i + 1).map((l) => [l[0], l[7], l[10]])).toEqual([['Valor diferente', 'Ciente', 'erro do extrato']]);
  });

  test('o nome da planilha não leva barra', () => {
    expect(nomeDaPlanilha(conferencia([]))).toBe('Conferência CIELO 1006601942 · Pirassununga · 01-11-2026 a 30-11-2026.xlsx');
  });
});

test('o relatório que o banco guarda traz cada campo que a tela lê da divergência', () => {
  /* paraDivergencia lê as colunas da tabela; o relatório é um retrato
     montado à mão em cartoes_concluir_conferencia. Campo esquecido lá vira
     "—" no papel, calado. */
  const sql = readFileSync('supabase/cartoes-cruzamento.sql', 'utf8');
  const i = sql.indexOf('create or replace function public.cartoes_concluir_conferencia(');
  const corpo = sql.slice(i, sql.indexOf('\n$$;', i));
  const doRelatorio = [...corpo.matchAll(/'(\w+)', d\.(\w+)/g)].map((m) => {
    expect(m[1]).toBe(m[2]);
    return m[1];
  });
  const tela = readFileSync('src/servicos/divergenciasCartao.ts', 'utf8');
  const colunas = tela.match(/COLUNAS_DA_DIVERGENCIA =\s*'([^']+)'/)![1].split(',').map((c) => c.trim());
  expect(doRelatorio.sort()).toEqual(colunas.sort());
});
