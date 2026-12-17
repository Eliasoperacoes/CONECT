/**
 * A LEITURA DOS EXTRATOS (extratosCartao.ts), com arquivos INVENTADOS no
 * formato de cada maquininha: os extratos reais não entram no repositório.
 */
import { describe, expect, test } from 'bun:test';
import * as XLSX from 'xlsx';
import { lerSql } from '../../scripts/bancoLocal';
import {
  conferirOBotao,
  EVENTO_CANCELAMENTO,
  EVENTO_RECUSADO,
  lerArquivoDeExtrato,
  lerData,
  lerNumero,
  reconhecerExtrato,
  linhasMarcadas,
  NOME_DA_COBERTURA,
  NOME_DO_FORMATO,
  somaDe,
  totalDoExtrato,
  type ExtratoLido,
} from './extratosCartao';

const CAB_CONCIL = [
  'Filial', 'Data da Venda', 'Data do Pagamento', 'Adquirente', 'Estabelecimento', 'Bandeira', 'Produto', 'NSU',
  'Parcela / Qtd', 'Valor bruto (R$)', 'Taxa administrativa (%)', 'Valor da taxa (R$)', 'Valor liquido (R$)',
  'Autorização', 'Número do cartão', 'Tipo Evento', 'Terminal',
];
const concil = (dados: unknown[][], titulo = 'Relatório de pagamentos com vencimento normal', cab = CAB_CONCIL): unknown[][] => [
  ['Concil - Inteligência em Conciliação'],
  [titulo],
  [],
  ['Parâmetros de solicitação'],
  ['Período', 'de 01/12/2026 até 09/12/2026'],
  ['Empresa', 'LOJA DE TESTE'],
  [],
  cab,
  ...dados,
  [],
  [null, null, null, null, null, null, null, null, 'Subtotal:', 0],
];
const linhaConcil = (mudar: Record<number, unknown> = {}) => {
  const l: unknown[] = ['FILIAL TESTE', '15/09/2026', '05/12/2026', 'PAGSEGURO', '000000001', 'VISA', 'CREDITO', '11111111111', '03/10', 100.5, '2,25%', 2.26, 98.24, '000123', '400000*****0001', 'PAGAMENTO', 'T0001'];
  for (const [i, v] of Object.entries(mudar)) l[Number(i)] = v;
  return l;
};

const PRONTO = [
  'Data Vencimento;Data Venda;Estabelecimento;Nsu;Autorização;Tipo Produto;Bandeira;Parcela;Valor Líquido;POS',
  '16/12/2026;16/11/2026;9 - LOJA TESTE; 32000000001;ABC123;Crédito;Visa;1 de 2;         49,10;PR000001',
  '15/01/2027;16/11/2026;9 - LOJA TESTE; 32000000001;ABC123;Crédito;Visa;2 de 2;      1.049,10;PR000001',
  ' ; ; ; ; ; ; ;Valor Total:;           1098,20;',
].join('\r\n');

const CAB_CREDMOURA = ['Data de Lançamento', 'Data da Transação', 'Descrição', 'Modalidade', 'Bandeira', 'Número Dispositivo', 'Código de Autorização', 'Código da Fatura', 'Tipo', 'Valor', 'Crédito', 'Débito'];
const credmoura = [
  CAB_CREDMOURA,
  // 46366 é 10/12/2026 no número de série do Excel
  [46366, 46366, 'Venda em 4x - Cartão MASTER', 'Crédito 4x', 'MASTER', '90000001', 'X1Y2Z3', 'X1Y2Z3', 'Entrada', 400.0, 400.0, 0],
  [46365, 46365, 'Venda - Cartão ELO', 'Débito', 'ELO', '90000002', '654321', '654321', 'Entrada', 55.5, 55.5, 0],
];

const lido = (r: ReturnType<typeof reconhecerExtrato>): ExtratoLido => {
  if (!r.ok) throw new Error(r.erro);
  return r.extrato;
};

describe('Concil Card, relatório de pagamentos', () => {
  test('cada linha vira uma parcela paga, com a maquininha pelo adquirente e o número', () => {
    const e = lido(reconhecerExtrato({ abas: { 'Relatório de Transações': concil([linhaConcil(), linhaConcil({ 1: '20/10/2026', 8: '02/02', 6: 'DEBITO' })]) } }));
    expect(e).toMatchObject({ formato: 'concil', cobre: 'pagamentos', porVenda: false, adquirente: 'PAGSEGURO', inicio: '2026-12-01', fim: '2026-12-09', estabelecimentos: ['PAGSEGURO 000000001'] });
    expect(e.linhas).toHaveLength(2);
    expect(e.linhas[0]).toEqual({
      dataVenda: '2026-09-15',
      dataPagamento: '2026-12-05',
      estabelecimento: 'PAGSEGURO 000000001',
      terminal: 'T0001',
      bandeira: 'VISA',
      tipo: 'credito',
      nsu: '11111111111',
      autorizacao: '000123',
      parcela: 3,
      parcelas: 10,
      valorBruto: 100.5,
      taxa: 2.25,
      valorLiquido: 98.24,
      evento: 'PAGAMENTO',
    });
    expect(e.linhas[1]).toMatchObject({ dataVenda: '2026-10-20', tipo: 'debito', parcela: 2, parcelas: 2 });
  });

  test('o número do cartão não sai daqui, nem mascarado', () => {
    const e = lido(reconhecerExtrato({ abas: { a: concil([linhaConcil()]) } }));
    expect(JSON.stringify(e)).not.toContain('*****');
    expect(JSON.stringify(e)).not.toContain('400000');
  });

  test('a versão sem "Valor liquido" e "Autorização" também é lida', () => {
    const cab = CAB_CONCIL.filter((c) => c !== 'Valor liquido (R$)' && c !== 'Autorização');
    const dados = [linhaConcil()].map((l) => l.filter((_, i) => i !== 12 && i !== 13));
    const [l] = lido(reconhecerExtrato({ abas: { a: concil(dados, undefined, cab) } })).linhas;
    expect(l).toMatchObject({ valorBruto: 100.5, valorLiquido: null, autorizacao: null });
  });

  test('outro relatório do Concil (vendas) não é lido como pagamentos', () => {
    const r = reconhecerExtrato({ abas: { a: concil([linhaConcil()], 'Relatório de vendas') } });
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.erro).toContain('só os relatórios de pagamentos e de cancelamentos');
  });

  test('uma linha torta recusa o arquivo inteiro, com o número da linha do Excel', () => {
    const r = reconhecerExtrato({ abas: { a: concil([linhaConcil(), linhaConcil({ 9: 'cem reais' })]) } });
    expect(r).toEqual({ ok: false, erro: 'Linha 10: valor bruto ilegível. Nada foi importado.' });
    const p = reconhecerExtrato({ abas: { a: concil([linhaConcil({ 8: '11/10' })]) } });
    expect(!p.ok && p.erro).toContain('Linha 9: parcela ilegível');
  });
});

describe('Concil Card, relatório de cancelamentos e estornos', () => {
  const cancelados = () =>
    concil(
      [linhaConcil({ 9: -216, 11: -4.86, 12: -211.14, 15: 'CANCELAMENTO' }), linhaConcil({ 8: '04/10', 9: -216, 11: -4.86, 12: -211.14, 15: 'ESTORNO' })],
      'Relatório de Cancelamentos e Estornos'
    );

  test('é outro formato, que cobre "cancelamentos": não diz que nada deveria estar nele', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cancelados() } }));
    expect(e).toMatchObject({ formato: 'concil_cancelamentos', cobre: 'cancelamentos', adquirente: 'PAGSEGURO', inicio: '2026-12-01', fim: '2026-12-09' });
  });

  test('o valor negativo vira positivo, para casar com a parcela do RSYS; toda linha é cancelamento', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cancelados() } }));
    expect(e.linhas.map((l) => [l.parcela, l.parcelas, l.valorBruto, l.valorLiquido, l.autorizacao, l.evento])).toEqual([
      [3, 10, 216, 211.14, '000123', EVENTO_CANCELAMENTO],
      [4, 10, 216, 211.14, '000123', EVENTO_CANCELAMENTO],
    ]);
  });

  test('o relatório de pagamentos continua com o valor e o evento que vierem', () => {
    const [l] = lido(reconhecerExtrato({ abas: { a: concil([linhaConcil({ 9: -5, 15: 'AJUSTE' })]) } })).linhas;
    expect(l).toMatchObject({ valorBruto: -5, evento: 'AJUSTE' });
  });
});

describe('cada botão com o seu arquivo', () => {
  const extrato = reconhecerExtrato({ abas: { a: concil([linhaConcil()]) } });
  const cancelamentos = reconhecerExtrato({ abas: { a: concil([linhaConcil({ 9: -10 })], 'Relatório de Cancelamentos e Estornos') } });

  test('os cancelados no botão do extrato: recusa e aponta o botão certo', () => {
    const r = conferirOBotao(cancelamentos, false);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.erro).toContain('"Subir cancelados"');
  });

  test('um extrato no botão dos cancelados: recusa e aponta o botão certo', () => {
    const r = conferirOBotao(extrato, true);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.erro).toContain('"Subir extrato"');
  });

  test('cada um no seu botão passa como veio; o erro de leitura também', () => {
    expect(conferirOBotao(extrato, false)).toBe(extrato);
    expect(conferirOBotao(cancelamentos, true)).toBe(cancelamentos);
    const torto = { ok: false as const, erro: 'x' };
    expect(conferirOBotao(torto, true)).toBe(torto);
  });
});

const PRONTO_PAGAMENTOS = [
  'Data Pagamento Efetivo;Valor Reembolso;Status;Data da Venda;Bandeira;Cessão;Data Cessão;Valor Cessão;Tipo;Parcela;NSU;CPF \\ CNPJ - Estabelecimento;Autorização;Valor Bruto;Valor Líquido;Valor Efeito Contrato',
  '02/12/26;      151,00;Processado;;;;;;;;; ',
  ';;;01/11/26;Visa;;;;Parcelado;1 de 2;       30000000001;9 - LOJA TESTE;AB1234;      100,00;       97,00;0,00',
  ';;;20/11/26;Elo;;;;Débito;1 de 1;       30000000002;9 - LOJA TESTE;CD5678;       55,00;       54,00;0,00',
  '03/12/26;        9,70;Recusado na data de crédito;;;;;;;;; ',
  ';;;25/11/26;Visa;;;;Parcelado;2 de 2;       30000000001;9 - LOJA TESTE;AB1234;      100,00;       97,00;0,00',
].join('\r\n');

describe('Pronto, relatório de pagamento detalhado', () => {
  test('as parcelas pagas, com bruto e líquido, no dia do grupo de cima', () => {
    const e = lido(reconhecerExtrato({ texto: PRONTO_PAGAMENTOS }));
    expect(e).toMatchObject({ formato: 'pronto_pagamentos', cobre: 'pagamentos', adquirente: 'PRONTO', inicio: '2026-12-02', fim: '2026-12-03', estabelecimentos: ['PRONTO 9 - LOJA TESTE'] });
    expect(e.linhas.map((l) => [l.dataVenda, l.dataPagamento, l.tipo, l.parcela, l.parcelas, l.valorBruto, l.valorLiquido, l.autorizacao, l.nsu])).toEqual([
      ['2026-11-01', '2026-12-02', 'credito', 1, 2, 100, 97, 'AB1234', '30000000001'],
      ['2026-11-20', '2026-12-02', 'debito', 1, 1, 55, 54, 'CD5678', '30000000002'],
      ['2026-11-25', '2026-12-03', 'credito', 2, 2, 100, 97, 'AB1234', '30000000001'],
    ]);
  });

  test('o grupo "Recusado na data de crédito" não creditou: as parcelas dele vão marcadas', () => {
    const e = lido(reconhecerExtrato({ texto: PRONTO_PAGAMENTOS }));
    expect(e.linhas.map((l) => l.evento)).toEqual([null, null, EVENTO_RECUSADO]);
  });

  test('em latin-1, como o Pronto baixa', async () => {
    const bytes = new Uint8Array([...PRONTO_PAGAMENTOS].map((ch) => ch.charCodeAt(0)));
    expect(lido(await lerArquivoDeExtrato('RelatorioPagamentoDetalhadoGeral.csv', bytes.buffer)).linhas).toHaveLength(3);
  });
});

const SIPAG = [
  'Relatório de vendas recebidas',
  'Estabelecimento(s);CB-000000000001',
  'Nº do estabelecimento;Data da transação;Nº da transação;ID Venda;Bandeira;Forma de Pagamento;Plano de venda;Parcela;Total de parcela;Número da autorização;Tipo cartão;Número do cartão;Número do terminal;Tipo captura;Indicador Crédito/Débito;Indicador de cancelamento da venda;Nº resumo da venda;Data prevista de liquidação;Seu número;Nº ordem de pagamento;Status;Data do pagamento;Nº do banco;Nº da agência;Nº da conta;Valor parcela bruto;Desconto parcela;Valor parcela liquido',
  'CB-000000000001;04/11/2026 10:15:00;123456;-;Visa;Crédito;Parcelado;2;3;A1B2C3;-;400000******0001;T0000001;1;C;000;-;06/12/2026;-;-;Pagamento Realizado;06/12/2026;000;0001;1234567;R$ 100,00;R$ 2,50;R$ 97,50',
  'CB-000000000001;05/11/2026 11:00:00;0;-;Mastercard;Débito;A vista;1;1;0;-;5******;-;1;D;000;-;07/11/2026;-;-;Pagamento Realizado;07/11/2026;000;0001;1234567;-R$ 64,90;R$ 0,00;-R$ 64,90',
  'CB-000000000001;06/11/2026 09:00:00;654321;-;Visa;Crédito;Parcelado;3;8;D4E5F6;-;400000******0002;T0000001;1;C;002;-;08/12/2026;-;-;Pagamento Realizado;08/12/2026;000;0001;1234567;-R$ 50,00;R$ 0,00;-R$ 48,00',
  'Total;;;;;;;;;;;;;;;;;;;;;;;;;R$ -14,90;R$ 2,50;R$ -15,40',
].join('\r\n');

describe('Sipag, relatório de vendas recebidas', () => {
  test('as parcelas pagas, no dia do pagamento; a linha do total fica de fora', () => {
    const e = lido(reconhecerExtrato({ texto: SIPAG }));
    expect(e).toMatchObject({ formato: 'sipag', cobre: 'pagamentos', adquirente: 'SIPAG', inicio: '2026-11-07', fim: '2026-12-08', estabelecimentos: ['SIPAG CB-000000000001'] });
    expect(e.linhas[0]).toEqual({
      dataVenda: '2026-11-04',
      dataPagamento: '2026-12-06',
      estabelecimento: 'SIPAG CB-000000000001',
      terminal: 'T0000001',
      bandeira: 'Visa',
      tipo: 'credito',
      nsu: '123456',
      autorizacao: 'A1B2C3',
      parcela: 2,
      parcelas: 3,
      valorBruto: 100,
      taxa: null,
      valorLiquido: 97.5,
      evento: null,
    });
  });

  test('o débito ("D") ou o indicador de cancelamento, cada um sozinho, viram cancelamento, com o valor positivo', () => {
    const e = lido(reconhecerExtrato({ texto: SIPAG }));
    expect(e.linhas.slice(1).map((l) => [l.valorBruto, l.valorLiquido, l.evento])).toEqual([
      [64.9, 64.9, EVENTO_CANCELAMENTO],
      [50, 48, EVENTO_CANCELAMENTO],
    ]);
  });

  test('autorização, transação e terminal "0" ou "-" são vazios, e não um número que casaria', () => {
    const [, l] = lido(reconhecerExtrato({ texto: SIPAG })).linhas;
    expect([l.autorizacao, l.nsu, l.terminal]).toEqual([null, null, null]);
  });

  test('o número do cartão não sai daqui, nem mascarado', () => {
    const e = lido(reconhecerExtrato({ texto: SIPAG }));
    expect(JSON.stringify(e)).not.toContain('******');
    expect(JSON.stringify(e)).not.toContain('400000');
  });

  test('em UTF-8 com a marca, como a Sipag baixa', async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(SIPAG)]);
    expect(lido(await lerArquivoDeExtrato('relatorio_vendas_recebidas.csv', bytes.buffer)).linhas).toHaveLength(3);
  });
});

describe('o total da prévia bate com o do arquivo', () => {
  test('Sipag: a cancelada desconta, como a linha "Total" do arquivo', () => {
    const e = lido(reconhecerExtrato({ texto: SIPAG }));
    expect([totalDoExtrato(e, 'valorBruto'), totalDoExtrato(e, 'valorLiquido')]).toEqual([-14.9, -15.4]);
    expect(linhasMarcadas(e.linhas)).toEqual({ canceladas: 2, recusadas: 0 });
  });

  test('Pronto: a recusada não conta, como o "Valor Reembolso" do grupo processado', () => {
    const e = lido(reconhecerExtrato({ texto: PRONTO_PAGAMENTOS }));
    expect([totalDoExtrato(e, 'valorBruto'), totalDoExtrato(e, 'valorLiquido')]).toEqual([155, 151]);
    expect(linhasMarcadas(e.linhas)).toEqual({ canceladas: 0, recusadas: 1 });
  });

  test('o relatório de cancelamentos soma o que foi cancelado', () => {
    const e = lido(reconhecerExtrato({ abas: { a: concil([linhaConcil({ 9: -216 }), linhaConcil({ 9: -216 })], 'Relatório de Cancelamentos e Estornos') } }));
    expect(totalDoExtrato(e, 'valorBruto')).toBe(432);
  });
});

describe('Pronto, saldo detalhado', () => {
  test('as parcelas a receber, só com o líquido; a linha do total fica de fora', () => {
    const e = lido(reconhecerExtrato({ texto: PRONTO }));
    expect(e).toMatchObject({ formato: 'pronto', cobre: 'a_receber', adquirente: 'PRONTO', inicio: '2026-12-16', fim: '2027-01-15', estabelecimentos: ['PRONTO 9 - LOJA TESTE'] });
    expect(e.linhas.map((l) => [l.parcela, l.parcelas, l.valorBruto, l.valorLiquido, l.terminal, l.nsu])).toEqual([
      [1, 2, null, 49.1, 'PR000001', '32000000001'],
      [2, 2, null, 1049.1, 'PR000001', '32000000001'],
    ]);
    expect(somaDe(e.linhas, 'valorLiquido')).toBe(1098.2);
  });

  test('o arquivo em latin-1, como o Pronto baixa, é lido com os acentos', async () => {
    const bytes = new Uint8Array([...PRONTO].map((ch) => ch.charCodeAt(0)));
    expect(bytes.some((b) => b > 127)).toBe(true); // o "ç" e o "í" num byte só
    const r = await lerArquivoDeExtrato('Saldo_Detalhado.csv', bytes.buffer);
    expect(lido(r).linhas).toHaveLength(2);
  });
});

describe('Credmoura, vendas', () => {
  test('uma linha por venda: parcelas pela modalidade, data pelo número de série do Excel', () => {
    const e = lido(reconhecerExtrato({ abas: { Vendas: credmoura } }));
    expect(e).toMatchObject({ formato: 'credmoura', cobre: 'vendas', porVenda: true, inicio: '2026-12-09', fim: '2026-12-10' });
    expect(e.estabelecimentos).toEqual(['CREDMOURA 90000001', 'CREDMOURA 90000002']);
    expect(e.linhas.map((l) => [l.dataVenda, l.tipo, l.parcela, l.parcelas, l.valorLiquido, l.autorizacao])).toEqual([
      ['2026-12-10', 'credito', null, 4, 400, 'X1Y2Z3'],
      ['2026-12-09', 'debito', null, 1, 55.5, '654321'],
    ]);
  });

  test('o "Valor" da Credmoura é o LÍQUIDO, não o bruto (Dani, 16/12/2026)', () => {
    // Lido como bruto, toda venda virava "valor diferente" do RSYS: o
    // extrato vinha 1,99% (à vista) ou 4,89% (parcelado) abaixo — a taxa.
    const e = lido(reconhecerExtrato({ abas: { Vendas: credmoura } }));
    expect(e.linhas.every((l) => l.valorBruto === null)).toBe(true);
    expect(e.linhas.map((l) => l.valorLiquido)).toEqual([400, 55.5]);
  });

  test('lida de um .xlsx de verdade', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(credmoura), 'Vendas');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(lido(await lerArquivoDeExtrato('extrato-credmoura.xlsx', bytes)).linhas).toHaveLength(2);
  });
});

// O "Recebíveis Detalhado" do portal da Cielo: o quadro de totais no alto,
// e o cabeçalho com as colunas que a leitura usa (o real tem 61)
const CAB_CIELO = [
  'Data de pagamento', 'Data do lançamento', 'Estabelecimento', 'Tipo de lançamento', 'Forma de pagamento', 'Bandeira',
  'Valor bruto', 'Taxa/tarifa', 'Valor líquido', 'Status de pagamento', 'Data da venda', 'Código da autorização', 'NSU/DOC',
  'Número do cartão', 'Número da parcela', 'Quantidade total de parcelas', 'Número da máquina', 'Taxa total (%)',
];
const cielo = (dados: unknown[][]): unknown[][] => [
  ['Ouvidoria: 0800 000 0000', 'Informações de acesso: Usuário 000'],
  ['Recebíveis Detalhado - Lançamentos'],
  [],
  ['Filtros: Data de pagamento: 01/11/2026 a 30/11/2026'],
  [],
  ['Totalizador'],
  ['Quantidade de lançamentos', 'Valor bruto', 'Taxa/tarifa', 'Valor líquido'],
  [String(dados.length), 'R$ 0,00', 'R$ 0,00', 'R$ 0,00'],
  [],
  CAB_CIELO,
  ...dados,
];
const VENDAS_CIELO = [
  ['03/11/2026', '31/08/2026', '9000000001', 'Venda parcelada', 'Crédito parcelado loja', 'Visa', 44.4, -0.93, 43.47, 'Pago', '31/08/2026', 'AB1234', '111111', '400000 **** 0001', '02', '10', '00000001', 2.09],
  ['04/11/2026', '03/11/2026', '9000000001', 'Venda débito', 'Débito à vista', 'Elo', 30, -0.38, 29.62, 'Pago', '03/11/2026', 'CD5678', '222222', '650000 **** 0002', '', '', '00000002', 1.25],
  ['10/11/2026', '07/11/2026', '9000000001', 'Aluguel de máquina', 'Crédito à vista', 'Visa', -39.9, 0, -39.9, 'Pago', '06/11/2026', '', '', '', '', '', '00000001', null],
  ['26/11/2026', '25/11/2026', '9000000001', 'Cancelamento de venda', 'Débito pré-pago', 'Mastercard', -253.2, 1.85, -251.35, 'Pago', '24/11/2026', 'EF9012', '333333', '520000 **** 0003', '', '', '00000002', 0.73],
];

describe('Cielo, recebíveis detalhado', () => {
  test('as parcelas pagas, com a parcela; a à vista é 1 de 1', () => {
    const e = lido(reconhecerExtrato({ abas: { Recebiveis_cielo_detalhe1: cielo(VENDAS_CIELO) } }));
    expect(e).toMatchObject({ formato: 'cielo', cobre: 'pagamentos', porVenda: false, adquirente: 'CIELO', inicio: '2026-11-03', fim: '2026-11-26', estabelecimentos: ['CIELO 9000000001'] });
    expect(e.linhas[0]).toEqual({
      dataVenda: '2026-08-31',
      dataPagamento: '2026-11-03',
      estabelecimento: 'CIELO 9000000001',
      terminal: '00000001',
      bandeira: 'Visa',
      tipo: 'credito',
      nsu: '111111',
      autorizacao: 'AB1234',
      parcela: 2,
      parcelas: 10,
      valorBruto: 44.4,
      taxa: 2.09,
      valorLiquido: 43.47,
      evento: null,
    });
    expect([e.linhas[1].tipo, e.linhas[1].parcela, e.linhas[1].parcelas]).toEqual(['debito', 1, 1]);
  });

  test('o aluguel da máquina não é venda: fica de fora', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cielo(VENDAS_CIELO) } }));
    expect(e.linhas.map((l) => l.autorizacao)).toEqual(['AB1234', 'CD5678', 'EF9012']);
  });

  test('o cancelamento vem negativo: entra positivo, marcado, e desconta no total', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cielo(VENDAS_CIELO) } }));
    expect([e.linhas[2].valorBruto, e.linhas[2].valorLiquido, e.linhas[2].evento]).toEqual([253.2, 251.35, EVENTO_CANCELAMENTO]);
    expect(linhasMarcadas(e.linhas)).toEqual({ canceladas: 1, recusadas: 0 });
    expect(totalDoExtrato(e, 'valorBruto')).toBe(-178.8);
  });

  test('o relatório dividido em duas abas é lido inteiro', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cielo(VENDAS_CIELO.slice(0, 1)), b: cielo(VENDAS_CIELO.slice(1)) } }));
    expect(e.linhas).toHaveLength(3);
  });

  test('parcela torta não importa nada', () => {
    const torta = [...VENDAS_CIELO[0]];
    torta[14] = '11';
    expect(reconhecerExtrato({ abas: { a: cielo([torta]) } })).toMatchObject({ ok: false });
  });

  test('o número do cartão não sai daqui, nem mascarado', () => {
    const e = lido(reconhecerExtrato({ abas: { a: cielo(VENDAS_CIELO) } }));
    expect(JSON.stringify(e)).not.toContain('****');
    expect(JSON.stringify(e)).not.toContain('400000');
  });

  test('o resumo por bandeira, sem estabelecimento nem parcela, não é reconhecido', () => {
    const resumo = [
      ['Data de pagamento', 'Data da venda', 'Forma de pagamento', 'Bandeira', 'Valor bruto', 'Valor líquido', 'Código da autorização'],
      ['03/11/2026', '31/08/2026', 'Crédito parcelado loja', 'Visa', 44.4, 43.47, 'AB1234'],
    ];
    expect(reconhecerExtrato({ abas: { VISA: resumo } })).toMatchObject({ ok: false });
  });

  test('lido de um .xlsx de verdade', async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cielo(VENDAS_CIELO)), 'Recebiveis_cielo_detalhe1');
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(lido(await lerArquivoDeExtrato('Recebiveis_cielo_detalhe.xlsx', bytes)).linhas).toHaveLength(3);
  });
});

describe('o que não é extrato', () => {
  test('formato desconhecido: avisa e não importa nada', async () => {
    expect(reconhecerExtrato({ texto: 'nome;valor\nfulano;10' })).toMatchObject({ ok: false });
    expect(reconhecerExtrato({ abas: { Plan1: [['Data', 'Valor'], ['01/12/2026', 10]] } })).toMatchObject({ ok: false });
    const r = await lerArquivoDeExtrato('foto.xlsx', new Uint8Array([1, 2, 3]).buffer);
    expect(!r.ok && r.erro).toContain('Formato não reconhecido');
  });

  test('extrato reconhecido sem nenhuma venda também não entra', () => {
    expect(reconhecerExtrato({ abas: { a: concil([]) } })).toMatchObject({ ok: false });
  });
});

describe('datas e números do jeito que os extratos escrevem', () => {
  test('datas', () => {
    expect(lerData('09/12/2026')).toBe('2026-12-09');
    expect(lerData('2026-12-09T00:00:00')).toBe('2026-12-09');
    expect(lerData(46366)).toBe('2026-12-10');
    expect(lerData('30/11/26')).toBe('2026-11-30');
    expect(lerData('04/11/2026 10:15:00')).toBe('2026-11-04');
    expect(lerData('30/11/261')).toBeNull();
    expect(lerData('31/02/2026')).toBeNull();
    expect(lerData('Subtotal:')).toBeNull();
  });
  test('números', () => {
    expect(lerNumero('1.234,56')).toBe(1234.56);
    expect(lerNumero('         38,71')).toBe(38.71);
    expect(lerNumero('2,25%')).toBe(2.25);
    expect(lerNumero(176.6)).toBe(176.6);
    expect(lerNumero('')).toBeNull();
    expect(lerNumero('abc')).toBeNaN();
  });
});

describe('a leitura e o banco aceitam os mesmos formatos', () => {
  const lista = (sql: string, coluna: string) => {
    const m = new RegExp(`${coluna}\\s+text not null check \\(${coluna} in \\(([^)]*)\\)\\)|check \\(${coluna} in \\(([^)]*)\\)\\);`).exec(sql);
    return [...(m?.[1] ?? m?.[2] ?? '').matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
  };
  test('formato e cobertura: os de extratosCartao.ts, na origem e no delta que trocou a lista', () => {
    // Formato que a leitura devolve e o banco recusa: a loja vê erro ao gravar
    for (const f of ['cartoes-extratos.sql', 'cartoes-extratos-cielo.sql']) {
      expect(lista(lerSql(f), 'formato')).toEqual(Object.keys(NOME_DO_FORMATO));
      expect(lista(lerSql(f), 'cobre')).toEqual(Object.keys(NOME_DA_COBERTURA));
    }
  });
});
