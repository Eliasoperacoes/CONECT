/**
 * OS EXTRATOS DE CARTÃO QUE A LOJA SOBE — a leitura de cada formato
 * (especificação da Conferência de cartões, seção 4).
 *
 * A loja sobe o arquivo do jeito que baixa hoje. Aqui ele é reconhecido e
 * virado em linhas de um formato só, que o cruzamento (etapa 4) entende:
 *
 *   - Concil Card, relatório de pagamentos (.xlsx) — uma linha por parcela paga;
 *   - Concil Card, relatório de cancelamentos e estornos (.xlsx) — o PagSeguro
 *     não põe o cancelamento no extrato de pagamentos; sobe pelo botão próprio;
 *   - Pronto, "Saldo Detalhado" (.csv `;`, latin-1) — as parcelas a receber, só o líquido;
 *   - Pronto, "Relatório de Pagamento Detalhado" (.csv) — as pagas, bruto e líquido;
 *   - Sipag, "Relatório de vendas recebidas" (.csv) — as pagas, e o cancelamento
 *     vem dentro dele, como débito;
 *   - Credmoura (.xlsx, aba Vendas) — uma linha por VENDA, não por parcela;
 *   - Cielo, "Recebíveis Detalhado" (.xlsx) — as pagas, e o cancelamento dentro.
 *
 * Formato que não é nenhum desses: avisa e não importa nada. Linha torta
 * num formato reconhecido: avisa com o número da linha e não importa nada
 * — metade de um extrato conferida pareceria um extrato inteiro.
 *
 * O NÚMERO DO CARTÃO NÃO É LIDO, nem mascarado (o Concil traz
 * `520048*****9472`): só as colunas usadas abaixo saem daqui. Formato novo
 * é um leitor a mais e um nome na lista do banco (o teste confere).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type FormatoDoExtrato = 'concil' | 'concil_cancelamentos' | 'pronto' | 'pronto_pagamentos' | 'sipag' | 'credmoura' | 'cielo';

/**
 * O que o arquivo cobre: é o que diz o que "deveria estar" nele (seção 6).
 * `cancelamentos` não diz que nada "deveria estar": só aponta as vendas que
 * a maquininha cancelou.
 */
export type CoberturaDoExtrato = 'pagamentos' | 'a_receber' | 'vendas' | 'cancelamentos';

export const NOME_DO_FORMATO: Record<FormatoDoExtrato, string> = {
  concil: 'Concil Card · pagamentos',
  concil_cancelamentos: 'Concil Card · cancelamentos',
  pronto: 'Pronto · saldo a receber',
  pronto_pagamentos: 'Pronto · pagamentos',
  sipag: 'Sipag · vendas recebidas',
  credmoura: 'Credmoura · vendas',
  cielo: 'Cielo · recebíveis',
};

export const NOME_DA_COBERTURA: Record<CoberturaDoExtrato, string> = {
  pagamentos: 'pagamentos',
  a_receber: 'a receber',
  vendas: 'vendas',
  cancelamentos: 'cancelamentos',
};

/**
 * A LINHA QUE NÃO É DINHEIRO ENTRANDO. O cruzamento (cartoes_cruzar) lê o
 * `evento`: a cancelada procura a venda no RSYS para pedir o cancelamento
 * lá; a recusada (o Pronto não creditou) não casa com nada, e a parcela
 * dela fica "Só no RSYS" — o dinheiro não veio.
 */
export const EVENTO_CANCELAMENTO = 'CANCELAMENTO';
export const EVENTO_RECUSADO = 'RECUSADO';

export interface LinhaDoExtrato {
  dataVenda: string;
  /** Pagamento feito (Concil) ou previsto (Pronto); a Credmoura não traz. */
  dataPagamento: string | null;
  /** A maquininha como o extrato a chama: "PAGSEGURO 793499785", "CREDMOURA 44006113". */
  estabelecimento: string;
  terminal: string | null;
  bandeira: string | null;
  tipo: string | null;
  nsu: string | null;
  autorizacao: string | null;
  /** Nula quando a linha é a venda inteira (Credmoura). */
  parcela: number | null;
  parcelas: number | null;
  valorBruto: number | null;
  /** Em %. */
  taxa: number | null;
  valorLiquido: number | null;
  /** "PAGAMENTO", "PAGAMENTO ÚNICO"… (Concil); `EVENTO_CANCELAMENTO` e `EVENTO_RECUSADO` mudam o cruzamento */
  evento: string | null;
}

export interface ExtratoLido {
  formato: FormatoDoExtrato;
  cobre: CoberturaDoExtrato;
  /** Cada linha é uma venda, e não uma parcela. */
  porVenda: boolean;
  adquirente: string;
  /** O período do arquivo (AAAA-MM-DD), dito por ele ou pelas datas das linhas. */
  inicio: string;
  fim: string;
  /** As maquininhas do arquivo, em ordem. */
  estabelecimentos: string[];
  linhas: LinhaDoExtrato[];
}

export type LeituraDoExtrato = { ok: true; extrato: ExtratoLido } | { ok: false; erro: string };

/** Uma linha torta num formato reconhecido. */
class LinhaTorta extends Error {}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const texto = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

/** 2026-02-30 não existe; "31/02" num extrato é linha torta, e não 03/03. */
const dataIso = (a: number, m: number, d: number): string | null => {
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** "09/12/2026", "2026-12-09" ou o número de série do Excel (46366). */
export const lerData = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return dataIso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const s = texto(v);
  if (!s) return null;
  let m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);
  if (m) return dataIso(Number(m[3]), Number(m[2]), Number(m[1]));
  // "30/11/26" (Pronto, relatório de pagamento)
  m = /^(\d{2})\/(\d{2})\/(\d{2})(?!\d)/.exec(s);
  if (m) return dataIso(2000 + Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return dataIso(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
};

/** 176.6, "1.234,56", "  38,71", "2,25%" → número; vazio → nulo; o resto é torto. */
export const lerNumero = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v).replace(/[R$%\s]/g, '');
  if (s === '') return null;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : NaN;
};

const centavos = (n: number | null): number | null => (n === null ? null : Math.round(n * 100) / 100);

/** "credito", "debito", ou o que vier, sem acento ("pix", "voucher"). */
const tipoDe = (v: unknown): string | null => {
  const s = texto(v);
  if (!s) return null;
  const t = semAcento(s);
  if (t.includes('credito')) return 'credito';
  if (t.includes('debito')) return 'debito';
  return t;
};

/** "09/10" (Concil) ou "1 de 2" (Pronto) → [9, 10]. */
const lerParcela = (v: unknown): [number, number] | null => {
  const m = /^(\d+)\s*(?:\/|de)\s*(\d+)$/i.exec(texto(v) ?? '');
  if (!m) return null;
  const [p, q] = [Number(m[1]), Number(m[2])];
  return p >= 1 && q >= 1 && p <= q ? [p, q] : null;
};

/** O valor obrigatório da linha, ou o motivo de ela ser torta. */
const exigir = <T>(v: T | null, oQue: string, linha: number): T => {
  if (v === null || (typeof v === 'number' && Number.isNaN(v))) throw new LinhaTorta(`Linha ${linha}: ${oQue}`);
  return v;
};
const opcional = (v: number | null, oQue: string, linha: number): number | null => {
  if (typeof v === 'number' && Number.isNaN(v)) throw new LinhaTorta(`Linha ${linha}: ${oQue}`);
  return v;
};

const periodoDas = (datas: (string | null)[]): [string, string] => {
  const d = datas.filter((x): x is string => !!x).sort();
  return [d[0], d[d.length - 1]];
};

const fechar = (base: Omit<ExtratoLido, 'estabelecimentos' | 'inicio' | 'fim'>, periodo?: [string, string]): LeituraDoExtrato => {
  if (base.linhas.length === 0) return { ok: false, erro: `${NOME_DO_FORMATO[base.formato]}: o arquivo não tem nenhuma linha de venda.` };
  const [inicio, fim] =
    periodo ?? periodoDas(base.linhas.map((l) => (base.cobre === 'vendas' ? l.dataVenda : l.dataPagamento ?? l.dataVenda)));
  return {
    ok: true,
    extrato: { ...base, inicio, fim, estabelecimentos: [...new Set(base.linhas.map((l) => l.estabelecimento))].sort() },
  };
};

/** Onde cada coluna está, pelo nome do cabeçalho (sem acento, sem caixa). */
const colunas = (cabecalho: unknown[]) => {
  const nomes = cabecalho.map((c) => semAcento(String(c ?? '')));
  return (nome: string) => nomes.indexOf(semAcento(nome));
};

// ─── Concil Card ─────────────────────────────────────────────────────────────

const lerConcil = (linhas: unknown[][]): LeituraDoExtrato => {
  const titulo = semAcento(String(linhas[1]?.[0] ?? ''));
  /**
   * O RELATÓRIO DE CANCELAMENTOS E ESTORNOS tem as mesmas colunas, com o
   * valor negativo. O PagSeguro não põe o cancelamento no de pagamentos
   * (Elias, 16/12/2026): é por este que a conferência sabe da venda
   * cancelada na maquininha. O valor é guardado positivo, para casar com a
   * parcela do RSYS, e a linha leva o evento de cancelamento.
   */
  const cancelamentos = titulo.includes('cancelamento');
  if (!cancelamentos && !titulo.includes('pagamento')) {
    return { ok: false, erro: `Concil Card: só os relatórios de pagamentos e de cancelamentos são lidos (este é "${String(linhas[1]?.[0] ?? '')}").` };
  }
  const positivo = (v: number | null) => (v === null || Number.isNaN(v) || !cancelamentos ? v : Math.abs(v));
  const iCab = linhas.findIndex((l) => semAcento(String(l[0] ?? '')) === 'filial' && semAcento(String(l[1] ?? '')) === 'data da venda');
  if (iCab < 0) return { ok: false, erro: 'Concil Card: não achei a linha de cabeçalho ("Filial", "Data da Venda"…).' };
  const col = colunas(linhas[iCab]);
  const obrigatorias = ['Data da Venda', 'Data do Pagamento', 'Estabelecimento', 'Bandeira', 'Produto', 'NSU', 'Parcela / Qtd', 'Valor bruto (R$)'];
  const faltam = obrigatorias.filter((n) => col(n) < 0);
  if (faltam.length) return { ok: false, erro: `Concil Card: faltam as colunas ${faltam.join(', ')}.` };

  const c = {
    venda: col('Data da Venda'),
    pagamento: col('Data do Pagamento'),
    adquirente: col('Adquirente'),
    estab: col('Estabelecimento'),
    bandeira: col('Bandeira'),
    produto: col('Produto'),
    nsu: col('NSU'),
    parcela: col('Parcela / Qtd'),
    bruto: col('Valor bruto (R$)'),
    taxa: col('Taxa administrativa (%)'),
    // Há versão do relatório sem estas duas: o cruzamento vai sem autorização
    liquido: col('Valor liquido (R$)'),
    autorizacao: col('Autorização'),
    evento: col('Tipo Evento'),
    terminal: col('Terminal'),
  };
  const em = (l: unknown[], i: number) => (i < 0 ? null : l[i]);

  const saida: LinhaDoExtrato[] = [];
  let adquirente = '';
  linhas.slice(iCab + 1).forEach((l, k) => {
    const n = iCab + k + 2; // a linha como o Excel mostra
    // Linha em branco, "Subtotal:", "Total:": não é venda
    if (!lerData(l[c.venda])) return;
    const qual = lerParcela(l[c.parcela]);
    const adq = texto(em(l, c.adquirente)) ?? '';
    adquirente ||= adq;
    saida.push({
      dataVenda: lerData(l[c.venda])!,
      dataPagamento: exigir(lerData(l[c.pagamento]), 'data do pagamento ilegível', n),
      estabelecimento: `${adq} ${exigir(texto(l[c.estab]), 'sem estabelecimento', n)}`.trim(),
      terminal: texto(em(l, c.terminal)),
      bandeira: texto(l[c.bandeira]),
      tipo: tipoDe(l[c.produto]),
      nsu: texto(l[c.nsu]),
      autorizacao: texto(em(l, c.autorizacao)),
      parcela: exigir(qual, 'parcela ilegível (esperado "09/10")', n)[0],
      parcelas: qual![1],
      valorBruto: centavos(positivo(exigir(lerNumero(l[c.bruto]), 'valor bruto ilegível', n))),
      taxa: opcional(lerNumero(em(l, c.taxa)), 'taxa ilegível', n),
      valorLiquido: centavos(positivo(opcional(lerNumero(em(l, c.liquido)), 'valor líquido ilegível', n))),
      evento: cancelamentos ? EVENTO_CANCELAMENTO : texto(em(l, c.evento)),
    });
  });

  // "de 01/12/2026 até 09/12/2026", na linha "Período" do cabeçalho
  const periodo = linhas.slice(0, iCab).find((l) => semAcento(String(l[0] ?? '')) === 'periodo');
  const m = /de (\d{2}\/\d{2}\/\d{4}) ate (\d{2}\/\d{2}\/\d{4})/.exec(semAcento(String(periodo?.[1] ?? '')));
  const dito = m && lerData(m[1]) && lerData(m[2]) ? ([lerData(m[1])!, lerData(m[2])!] as [string, string]) : undefined;

  return fechar(
    cancelamentos
      ? { formato: 'concil_cancelamentos', cobre: 'cancelamentos', porVenda: false, adquirente: adquirente || 'CONCIL', linhas: saida }
      : { formato: 'concil', cobre: 'pagamentos', porVenda: false, adquirente: adquirente || 'CONCIL', linhas: saida },
    dito
  );
};

// ─── Pronto ──────────────────────────────────────────────────────────────────

const CABECALHO_PRONTO = 'data vencimento;data venda;estabelecimento;nsu;autorizacao';

const lerPronto = (textoDoArquivo: string): LeituraDoExtrato => {
  const linhas = textoDoArquivo.split(/\r?\n/).map((l) => l.split(';').map((c) => c.trim()));
  const col = colunas(linhas[0]);
  const obrigatorias = ['Data Vencimento', 'Data Venda', 'Estabelecimento', 'Autorização', 'Parcela', 'Valor Líquido'];
  const faltam = obrigatorias.filter((n) => col(n) < 0);
  if (faltam.length) return { ok: false, erro: `Pronto: faltam as colunas ${faltam.join(', ')}.` };
  const c = {
    vencimento: col('Data Vencimento'),
    venda: col('Data Venda'),
    estab: col('Estabelecimento'),
    nsu: col('Nsu'),
    autorizacao: col('Autorização'),
    produto: col('Tipo Produto'),
    bandeira: col('Bandeira'),
    parcela: col('Parcela'),
    liquido: col('Valor Líquido'),
    pos: col('POS'),
  };
  const em = (l: string[], i: number) => (i < 0 ? null : l[i]);

  const saida: LinhaDoExtrato[] = [];
  linhas.slice(1).forEach((l, k) => {
    const n = k + 2;
    // A linha "Valor Total:" do fim, e as vazias
    if (!lerData(l[c.venda])) return;
    const qual = exigir(lerParcela(l[c.parcela]), 'parcela ilegível (esperado "1 de 2")', n);
    saida.push({
      dataVenda: lerData(l[c.venda])!,
      dataPagamento: exigir(lerData(l[c.vencimento]), 'data de vencimento ilegível', n),
      estabelecimento: `PRONTO ${exigir(texto(l[c.estab]), 'sem estabelecimento', n)}`,
      terminal: texto(em(l, c.pos)),
      bandeira: texto(em(l, c.bandeira)),
      tipo: tipoDe(em(l, c.produto)),
      nsu: texto(em(l, c.nsu)),
      autorizacao: texto(l[c.autorizacao]),
      parcela: qual[0],
      parcelas: qual[1],
      valorBruto: null,
      taxa: null,
      valorLiquido: centavos(exigir(lerNumero(l[c.liquido]), 'valor líquido ilegível', n)),
      evento: null,
    });
  });
  return fechar({ formato: 'pronto', cobre: 'a_receber', porVenda: false, adquirente: 'PRONTO', linhas: saida });
};

// ─── Credmoura ───────────────────────────────────────────────────────────────

const ehCabecalhoCredmoura = (l: unknown[]) => {
  const col = colunas(l);
  return col('Data de Lançamento') >= 0 && col('Data da Transação') >= 0 && col('Código de Autorização') >= 0;
};

const lerCredmoura = (linhas: unknown[][]): LeituraDoExtrato => {
  const iCab = linhas.findIndex(ehCabecalhoCredmoura);
  const col = colunas(linhas[iCab]);
  const faltam = ['Modalidade', 'Número Dispositivo', 'Valor'].filter((n) => col(n) < 0);
  if (faltam.length) return { ok: false, erro: `Credmoura: faltam as colunas ${faltam.join(', ')}.` };
  const c = {
    transacao: col('Data da Transação'),
    modalidade: col('Modalidade'),
    bandeira: col('Bandeira'),
    dispositivo: col('Número Dispositivo'),
    autorizacao: col('Código de Autorização'),
    tipo: col('Tipo'),
    valor: col('Valor'),
  };

  const saida: LinhaDoExtrato[] = [];
  linhas.slice(iCab + 1).forEach((l, k) => {
    const n = iCab + k + 2;
    if (!lerData(l[c.transacao])) return;
    // "Crédito 4x" → 4 parcelas; "Débito" → à vista
    const modalidade = exigir(texto(l[c.modalidade]), 'sem modalidade', n);
    const vezes = /(\d+)\s*x/i.exec(modalidade);
    saida.push({
      dataVenda: lerData(l[c.transacao])!,
      dataPagamento: null,
      estabelecimento: `CREDMOURA ${exigir(texto(l[c.dispositivo]), 'sem número do dispositivo', n)}`,
      terminal: null,
      bandeira: texto(l[c.bandeira]),
      tipo: tipoDe(modalidade),
      nsu: null,
      autorizacao: texto(l[c.autorizacao]),
      parcela: null,
      parcelas: vezes ? Number(vezes[1]) : 1,
      /**
       * O "Valor" da Credmoura é o LÍQUIDO: o que caiu na conta, já sem a
       * taxa. Lido como bruto, toda venda virava "valor diferente" do RSYS
       * (que manda o bruto) — 11 de 13 em Pirassununga, sempre 1,99% a
       * menos no débito e no crédito à vista e 4,89% no parcelado (Dani,
       * 16/12/2026). Como líquido, o cruzamento já desconta a taxa.
       */
      valorBruto: null,
      taxa: null,
      valorLiquido: centavos(exigir(lerNumero(l[c.valor]), 'valor ilegível', n)),
      evento: texto(c.tipo < 0 ? null : l[c.tipo]),
    });
  });
  return fechar({ formato: 'credmoura', cobre: 'vendas', porVenda: true, adquirente: 'CREDMOURA', linhas: saida });
};

// ─── Pronto, relatório de pagamento detalhado ────────────────────────────────

const CABECALHO_PRONTO_PAGAMENTOS = 'data pagamento efetivo;valor reembolso;status;data da venda';

/**
 * Em grupos: uma linha com o dia do pagamento, o total e a situação
 * ("Processado"), e embaixo as parcelas daquele pagamento, com a primeira
 * coluna vazia. Diferente do "Saldo Detalhado", traz o BRUTO — compara
 * bruto com bruto. O grupo "Recusado na data de crédito" não creditou: as
 * parcelas dele entram marcadas, e não casam com nada.
 */
const lerProntoPagamentos = (textoDoArquivo: string): LeituraDoExtrato => {
  const linhas = textoDoArquivo.split(/\r?\n/).map((l) => l.split(';').map((c) => c.trim()));
  const col = colunas(linhas[0]);
  const obrigatorias = ['Data Pagamento Efetivo', 'Status', 'Data da Venda', 'Parcela', 'Autorização', 'Valor Bruto', 'Valor Líquido'];
  const faltam = obrigatorias.filter((n) => col(n) < 0);
  if (faltam.length) return { ok: false, erro: `Pronto: faltam as colunas ${faltam.join(', ')}.` };
  const c = {
    pagamento: col('Data Pagamento Efetivo'),
    status: col('Status'),
    venda: col('Data da Venda'),
    bandeira: col('Bandeira'),
    tipo: col('Tipo'),
    parcela: col('Parcela'),
    nsu: col('NSU'),
    estab: col('CPF \\ CNPJ - Estabelecimento'),
    autorizacao: col('Autorização'),
    bruto: col('Valor Bruto'),
    liquido: col('Valor Líquido'),
  };
  const em = (l: string[], i: number) => (i < 0 ? null : l[i]);

  const saida: LinhaDoExtrato[] = [];
  let pago: string | null = null;
  let recusado = false;
  linhas.slice(1).forEach((l, k) => {
    const n = k + 2;
    if (lerData(l[c.pagamento])) {
      pago = lerData(l[c.pagamento]);
      recusado = !semAcento(l[c.status] ?? '').startsWith('processado');
      return;
    }
    if (!lerData(l[c.venda])) return;
    const qual = exigir(lerParcela(l[c.parcela]), 'parcela ilegível (esperado "1 de 2")', n);
    saida.push({
      dataVenda: lerData(l[c.venda])!,
      dataPagamento: exigir(pago, 'parcela sem o dia do pagamento acima dela', n),
      estabelecimento: `PRONTO ${exigir(texto(em(l, c.estab)), 'sem estabelecimento', n)}`,
      terminal: null,
      bandeira: texto(em(l, c.bandeira)),
      tipo: tipoDe(em(l, c.tipo)) === 'debito' ? 'debito' : 'credito',
      nsu: texto(em(l, c.nsu)),
      autorizacao: texto(l[c.autorizacao]),
      parcela: qual[0],
      parcelas: qual[1],
      valorBruto: centavos(exigir(lerNumero(l[c.bruto]), 'valor bruto ilegível', n)),
      taxa: null,
      valorLiquido: centavos(opcional(lerNumero(l[c.liquido]), 'valor líquido ilegível', n)),
      evento: recusado ? EVENTO_RECUSADO : null,
    });
  });
  return fechar({ formato: 'pronto_pagamentos', cobre: 'pagamentos', porVenda: false, adquirente: 'PRONTO', linhas: saida });
};

// ─── Sipag, relatório de vendas recebidas ────────────────────────────────────

/**
 * Uma linha por parcela paga, no dia do pagamento. O cancelamento vem
 * DENTRO dele, como débito ("D", indicador de cancelamento diferente de
 * "000", valor negativo): a linha entra com o valor positivo e o evento de
 * cancelamento. Autorização e transação "0" são vazias. O número do cartão
 * não é lido.
 */
const lerSipag = (textoDoArquivo: string): LeituraDoExtrato => {
  const linhas = textoDoArquivo.split(/\r?\n/).map((l) => l.split(';').map((c) => c.trim()));
  const iCab = linhas.findIndex((l) => semAcento(l[0] ?? '') === semAcento('Nº do estabelecimento'));
  if (iCab < 0) return { ok: false, erro: 'Sipag: não achei a linha de cabeçalho ("Nº do estabelecimento"…).' };
  const col = colunas(linhas[iCab]);
  const obrigatorias = ['Data da transação', 'Parcela', 'Total de parcela', 'Número da autorização', 'Data do pagamento', 'Valor parcela bruto', 'Valor parcela liquido'];
  const faltam = obrigatorias.filter((n) => col(n) < 0);
  if (faltam.length) return { ok: false, erro: `Sipag: faltam as colunas ${faltam.join(', ')}.` };
  const c = {
    estab: col('Nº do estabelecimento'),
    transacao: col('Data da transação'),
    nsu: col('Nº da transação'),
    bandeira: col('Bandeira'),
    forma: col('Forma de Pagamento'),
    parcela: col('Parcela'),
    parcelas: col('Total de parcela'),
    autorizacao: col('Número da autorização'),
    terminal: col('Número do terminal'),
    debito: col('Indicador Crédito/Débito'),
    cancelamento: col('Indicador de cancelamento da venda'),
    pagamento: col('Data do pagamento'),
    bruto: col('Valor parcela bruto'),
    desconto: col('Desconto parcela'),
    liquido: col('Valor parcela liquido'),
  };
  const em = (l: string[], i: number) => (i < 0 ? null : l[i]);
  const semZero = (v: string | null) => (v === null || /^[0-]+$/.test(v) ? null : v);

  const saida: LinhaDoExtrato[] = [];
  linhas.slice(iCab + 1).forEach((l, k) => {
    const n = iCab + k + 2;
    // A linha "Total" do fim, e as vazias
    if (!lerData(l[c.transacao])) return;
    const indicador = texto(em(l, c.cancelamento));
    const cancelada = texto(em(l, c.debito)) === 'D' || (indicador !== null && !/^0+$/.test(indicador));
    const positivo = (v: number | null) => (v === null || Number.isNaN(v) ? v : Math.abs(v));
    const parcela = exigir(lerNumero(l[c.parcela]), 'parcela ilegível', n);
    const parcelas = exigir(lerNumero(l[c.parcelas]), 'total de parcelas ilegível', n);
    saida.push({
      dataVenda: lerData(l[c.transacao])!,
      dataPagamento: exigir(lerData(l[c.pagamento]), 'data do pagamento ilegível', n),
      estabelecimento: `SIPAG ${exigir(texto(em(l, c.estab)), 'sem estabelecimento', n)}`,
      terminal: semZero(texto(em(l, c.terminal))),
      bandeira: texto(em(l, c.bandeira)),
      tipo: tipoDe(em(l, c.forma)),
      nsu: semZero(texto(em(l, c.nsu))),
      autorizacao: semZero(texto(l[c.autorizacao])),
      parcela: Math.max(1, Math.round(parcela)),
      parcelas: Math.max(1, Math.round(parcelas)),
      valorBruto: centavos(positivo(exigir(lerNumero(l[c.bruto]), 'valor bruto ilegível', n))),
      taxa: null,
      valorLiquido: centavos(positivo(opcional(lerNumero(l[c.liquido]), 'valor líquido ilegível', n))),
      evento: cancelada ? EVENTO_CANCELAMENTO : null,
    });
  });
  return fechar({ formato: 'sipag', cobre: 'pagamentos', porVenda: false, adquirente: 'SIPAG', linhas: saida });
};

// ─── Cielo, recebíveis detalhado ─────────────────────────────────────────────

/**
 * O "Recebíveis Detalhado" do portal da Cielo (.xlsx): um quadro de totais
 * no alto, depois uma linha por lançamento pago — a parcela, no dia em que
 * caiu. Parcela e total vazios são a venda à vista (1 de 1). O
 * "Cancelamento de venda" vem negativo: entra positivo, como cancelamento.
 * O "Aluguel de máquina" e o que mais não for venda não têm autorização nem
 * venda no RSYS: ficam de fora. O número do cartão não é lido.
 *
 * O resumo por bandeira (abas VISA, MASTER e OUTROS, 17/12/2026) não traz
 * o estabelecimento nem a parcela, e não é reconhecido: sobe o do portal.
 */
const ehCabecalhoCielo = (l: unknown[]) => {
  const col = colunas(l);
  return col('Data de pagamento') >= 0 && col('Tipo de lançamento') >= 0 && col('Número da parcela') >= 0 && col('Estabelecimento') >= 0;
};

const lerCielo = (abas: unknown[][][]): LeituraDoExtrato => {
  const saida: LinhaDoExtrato[] = [];
  for (const linhas of abas) {
    const iCab = linhas.findIndex(ehCabecalhoCielo);
    if (iCab < 0) continue;
    const col = colunas(linhas[iCab]);
    const obrigatorias = ['Data da venda', 'Forma de pagamento', 'Valor bruto', 'Valor líquido', 'Código da autorização', 'Quantidade total de parcelas'];
    const faltam = obrigatorias.filter((n) => col(n) < 0);
    if (faltam.length) return { ok: false, erro: `Cielo: faltam as colunas ${faltam.join(', ')}.` };
    const c = {
      pagamento: col('Data de pagamento'),
      estab: col('Estabelecimento'),
      lancamento: col('Tipo de lançamento'),
      forma: col('Forma de pagamento'),
      bandeira: col('Bandeira'),
      bruto: col('Valor bruto'),
      liquido: col('Valor líquido'),
      venda: col('Data da venda'),
      autorizacao: col('Código da autorização'),
      nsu: col('NSU/DOC'),
      parcela: col('Número da parcela'),
      parcelas: col('Quantidade total de parcelas'),
      maquina: col('Número da máquina'),
      taxa: col('Taxa total (%)'),
    };
    const em = (l: unknown[], i: number) => (i < 0 ? null : l[i]);
    linhas.slice(iCab + 1).forEach((l, k) => {
      const n = iCab + k + 2;
      if (!lerData(l[c.pagamento])) return;
      const lancamento = semAcento(texto(l[c.lancamento]) ?? '');
      const cancelada = lancamento.startsWith('cancelamento') || lancamento.includes('estorno') || lancamento.includes('chargeback');
      if (!lancamento.startsWith('venda') && !cancelada) return;
      const positivo = (v: number | null) => (v === null || Number.isNaN(v) ? v : Math.abs(v));
      const parcela = texto(l[c.parcela]);
      const parcelas = texto(l[c.parcelas]);
      const [p, q] =
        parcela === null && parcelas === null
          ? [1, 1]
          : [exigir(lerNumero(parcela), 'número da parcela ilegível', n), exigir(lerNumero(parcelas), 'total de parcelas ilegível', n)];
      if (!(p >= 1 && q >= p)) throw new LinhaTorta(`Linha ${n}: parcela ${p} de ${q}`);
      saida.push({
        dataVenda: exigir(lerData(l[c.venda]), 'data da venda ilegível', n),
        dataPagamento: lerData(l[c.pagamento]),
        estabelecimento: `CIELO ${exigir(texto(l[c.estab]), 'sem estabelecimento', n)}`,
        terminal: texto(em(l, c.maquina)),
        bandeira: texto(em(l, c.bandeira)),
        tipo: tipoDe(l[c.forma]),
        nsu: texto(em(l, c.nsu)),
        autorizacao: texto(l[c.autorizacao]),
        parcela: Math.round(p),
        parcelas: Math.round(q),
        valorBruto: centavos(positivo(exigir(lerNumero(l[c.bruto]), 'valor bruto ilegível', n))),
        taxa: c.taxa < 0 ? null : centavos(opcional(lerNumero(l[c.taxa]), 'taxa ilegível', n)),
        valorLiquido: centavos(positivo(opcional(lerNumero(l[c.liquido]), 'valor líquido ilegível', n))),
        evento: cancelada ? EVENTO_CANCELAMENTO : null,
      });
    });
  }
  return fechar({ formato: 'cielo', cobre: 'pagamentos', porVenda: false, adquirente: 'CIELO', linhas: saida });
};

// ─── O reconhecimento ────────────────────────────────────────────────────────

const NAO_RECONHECIDO =
  'Formato não reconhecido. A conferência lê o relatório de pagamentos do Concil Card (.xlsx), o "Saldo Detalhado" e o "Relatório de Pagamento Detalhado" do Pronto (.csv), o "Relatório de vendas recebidas" da Sipag (.csv), o extrato de vendas da Credmoura (.xlsx) e o "Recebíveis Detalhado" da Cielo (.xlsx). Nada foi importado.';

/** Um extrato já aberto: as abas de uma planilha, ou o texto de um .csv. */
export const reconhecerExtrato = (arquivo: { abas: Record<string, unknown[][]> } | { texto: string }): LeituraDoExtrato => {
  try {
    if ('texto' in arquivo) {
      const corpo = arquivo.texto.replace(/^﻿/, '');
      const primeira = semAcento(corpo.split(/\r?\n/)[0] ?? '');
      if (primeira.startsWith(CABECALHO_PRONTO)) return lerPronto(corpo);
      if (primeira.startsWith(CABECALHO_PRONTO_PAGAMENTOS)) return lerProntoPagamentos(corpo);
      if (primeira.startsWith('relatorio de vendas recebidas')) return lerSipag(corpo);
      return { ok: false, erro: NAO_RECONHECIDO };
    }
    // A Cielo pode dividir o relatório em mais de uma aba: lidas juntas
    const abas = Object.values(arquivo.abas);
    if (abas.some((linhas) => linhas.some(ehCabecalhoCielo))) return lerCielo(abas);
    for (const linhas of abas) {
      if (semAcento(String(linhas[0]?.[0] ?? '')).startsWith('concil')) return lerConcil(linhas);
      if (linhas.some(ehCabecalhoCredmoura)) return lerCredmoura(linhas);
    }
    return { ok: false, erro: NAO_RECONHECIDO };
  } catch (e) {
    if (e instanceof LinhaTorta) return { ok: false, erro: `${e.message}. Nada foi importado.` };
    throw e;
  }
};

/**
 * CADA BOTÃO COM O SEU ARQUIVO (Elias, 16/12/2026: os cancelados têm botão
 * próprio). O relatório de cancelamentos no botão do extrato, ou um extrato
 * no dos cancelados, é recusado com o caminho certo — e nada é importado.
 */
export const conferirOBotao = (leitura: LeituraDoExtrato, cancelados: boolean): LeituraDoExtrato => {
  if (!leitura.ok) return leitura;
  const ehCancelamento = leitura.extrato.cobre === 'cancelamentos';
  if (ehCancelamento && !cancelados) {
    return { ok: false, erro: 'Este é o relatório de cancelamentos. Suba pelo botão "Subir cancelados". Nada foi importado.' };
  }
  if (!ehCancelamento && cancelados) {
    return { ok: false, erro: 'Este não é o relatório de cancelamentos e estornos do Concil Card. Extrato sobe pelo botão "Subir extrato". Nada foi importado.' };
  }
  return leitura;
};

/**
 * O ARQUIVO como a loja escolheu: .csv é lido como texto (latin-1, o do
 * Pronto; UTF-8 se vier com a marca), o resto como planilha. A biblioteca
 * de planilha só chega a quem abre uma (`abasDoArquivo`).
 */
export const lerArquivoDeExtrato = async (nome: string, conteudo: ArrayBuffer): Promise<LeituraDoExtrato> => {
  if (/\.(csv|txt)$/i.test(nome)) {
    const bytes = new Uint8Array(conteudo);
    const utf8 = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    return reconhecerExtrato({ texto: new TextDecoder(utf8 ? 'utf-8' : 'windows-1252').decode(bytes) });
  }
  try {
    const { abasDoArquivo } = await import('./tabelaDeMarkups');
    return reconhecerExtrato({ abas: await abasDoArquivo(conteudo) });
  } catch {
    return { ok: false, erro: NAO_RECONHECIDO };
  }
};

/** A soma de um valor das linhas, em centavos exatos. */
export const somaDe = (linhas: LinhaDoExtrato[], campo: 'valorBruto' | 'valorLiquido'): number | null => {
  const valores = linhas.map((l) => l[campo]).filter((v): v is number => v !== null);
  return valores.length ? Math.round(valores.reduce((a, b) => a + Math.round(b * 100), 0)) / 100 : null;
};

/**
 * O QUE O ARQUIVO DIZ QUE ENTROU, para a prévia bater com o total do
 * próprio arquivo: a linha cancelada desconta (a Sipag mostra o débito) e a
 * recusada não conta (o Pronto não creditou). O relatório de cancelamentos
 * soma o que foi cancelado.
 */
export const totalDoExtrato = (e: Pick<ExtratoLido, 'cobre' | 'linhas'>, campo: 'valorBruto' | 'valorLiquido'): number | null => {
  if (e.cobre === 'cancelamentos') return somaDe(e.linhas, campo);
  const centavosDe = e.linhas
    .filter((l) => l.evento !== EVENTO_RECUSADO && l[campo] !== null)
    .map((l) => (l.evento === EVENTO_CANCELAMENTO ? -1 : 1) * Math.round(l[campo]! * 100));
  return centavosDe.length ? centavosDe.reduce((a, b) => a + b, 0) / 100 : null;
};

/** As linhas que não são dinheiro entrando, para a prévia avisar. */
export const linhasMarcadas = (linhas: LinhaDoExtrato[]) => ({
  canceladas: linhas.filter((l) => l.evento === EVENTO_CANCELAMENTO).length,
  recusadas: linhas.filter((l) => l.evento === EVENTO_RECUSADO).length,
});

// ─── No banco (cartoes-extratos.sql) ─────────────────────────────────────────

/** Um extrato já enviado, como a lista da tela mostra. */
export interface ExtratoEnviado {
  id: string;
  loja: string;
  formato: FormatoDoExtrato;
  cobre: CoberturaDoExtrato;
  adquirente: string;
  estabelecimentos: string;
  inicio: string;
  fim: string;
  arquivo: string;
  linhas: number;
  enviadoPorNome: string | null;
  enviadoEm: string;
}

/** As maquininhas do arquivo numa chave só: é por ela que o mesmo extrato é reconhecido. */
export const chaveDasMaquininhas = (e: Pick<ExtratoLido, 'estabelecimentos'>): string => e.estabelecimentos.join(', ');

/**
 * QUAIS EXTRATOS O NOVO SUBSTITUI: mesma loja, mesmo formato, mesmas
 * maquininhas, e o período do antigo cabe dentro do novo. É o par do
 * `delete` de `cartoes_gravar_extrato` — o banco é quem apaga; aqui é só
 * para a prévia avisar antes.
 */
export const extratosSubstituidos = (loja: string, novo: ExtratoLido, enviados: ExtratoEnviado[]): ExtratoEnviado[] =>
  enviados.filter(
    (e) =>
      e.loja === loja &&
      e.formato === novo.formato &&
      e.estabelecimentos === chaveDasMaquininhas(novo) &&
      e.inicio >= novo.inicio &&
      e.fim <= novo.fim
  );

/** A linha como a gravação espera (os nomes das colunas). */
export const paraLinhaDoBanco = (l: LinhaDoExtrato) => ({
  data_venda: l.dataVenda,
  data_pagamento: l.dataPagamento,
  estabelecimento: l.estabelecimento,
  terminal: l.terminal,
  bandeira: l.bandeira,
  tipo: l.tipo,
  nsu: l.nsu,
  autorizacao: l.autorizacao,
  parcela: l.parcela,
  parcelas: l.parcelas,
  valor_bruto: l.valorBruto,
  taxa: l.taxa,
  valor_liquido: l.valorLiquido,
  evento: l.evento,
});

export const paraExtratoDoBanco = (loja: string, arquivo: string, e: ExtratoLido) => ({
  loja,
  formato: e.formato,
  cobre: e.cobre,
  por_venda: e.porVenda,
  adquirente: e.adquirente,
  estabelecimentos: chaveDasMaquininhas(e),
  inicio: e.inicio,
  fim: e.fim,
  arquivo,
});

export const extratosPeloSupabase = (supabase: SupabaseClient) => ({
  /** Os últimos enviados das lojas que confiro (a RLS filtra), do mais novo ao mais antigo. */
  async listar(limite = 60): Promise<ExtratoEnviado[]> {
    const { data, error } = await supabase
      .from('cartoes_extratos')
      .select('id, loja, formato, cobre, adquirente, estabelecimentos, inicio, fim, arquivo, linhas, enviado_por_nome, enviado_em')
      .order('enviado_em', { ascending: false })
      .limit(limite);
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: String(r.id),
      loja: String(r.loja),
      formato: r.formato as FormatoDoExtrato,
      cobre: r.cobre as CoberturaDoExtrato,
      adquirente: String(r.adquirente),
      estabelecimentos: String(r.estabelecimentos),
      inicio: String(r.inicio),
      fim: String(r.fim),
      arquivo: String(r.arquivo),
      linhas: Number(r.linhas),
      enviadoPorNome: (r.enviado_por_nome as string | null) ?? null,
      enviadoEm: String(r.enviado_em),
    }));
  },
  async gravar(loja: string, arquivo: string, e: ExtratoLido): Promise<{ extrato: string; substituidos: number }> {
    const { data, error } = await supabase.rpc('cartoes_gravar_extrato', {
      p_extrato: paraExtratoDoBanco(loja, arquivo, e),
      p_linhas: e.linhas.map(paraLinhaDoBanco),
    });
    if (error) throw error;
    const [r] = (data ?? []) as { extrato: string; substituidos: number }[];
    return { extrato: r?.extrato ?? '', substituidos: r?.substituidos ?? 0 };
  },
  async apagar(id: string): Promise<void> {
    const { error } = await supabase.rpc('cartoes_apagar_extrato', { p_extrato: id });
    if (error) throw error;
  },
});
