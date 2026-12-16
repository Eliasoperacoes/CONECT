/**
 * A LEITURA DOS EXTRATOS (extratosCartao.ts), com arquivos INVENTADOS no
 * formato de cada maquininha: os extratos reais não entram no repositório.
 */
import { describe, expect, test } from 'bun:test';
import * as XLSX from 'xlsx';
import { lerArquivoDeExtrato, lerData, lerNumero, reconhecerExtrato, somaDe, type ExtratoLido } from './extratosCartao';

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
    expect(!r.ok && r.erro).toContain('só o relatório de pagamentos');
  });

  test('uma linha torta recusa o arquivo inteiro, com o número da linha do Excel', () => {
    const r = reconhecerExtrato({ abas: { a: concil([linhaConcil(), linhaConcil({ 9: 'cem reais' })]) } });
    expect(r).toEqual({ ok: false, erro: 'Linha 10: valor bruto ilegível. Nada foi importado.' });
    const p = reconhecerExtrato({ abas: { a: concil([linhaConcil({ 8: '11/10' })]) } });
    expect(!p.ok && p.erro).toContain('Linha 9: parcela ilegível');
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
