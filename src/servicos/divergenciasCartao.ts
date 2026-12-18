/**
 * CONFERÊNCIA DE CARTÕES · DIVERGÊNCIAS E MAQUININHAS — o que a tela mostra
 * do cruzamento (cartoes-cruzamento.sql) e como ela pede para mudar.
 *
 * O cruzamento é do banco: roda sozinho quando chega parcela do RSYS ou
 * extrato, abre a divergência e a fecha quando a causa some. A tela só lê
 * as divergências das lojas que a pessoa confere (a RLS filtra), fecha à
 * mão com o motivo, escolhe o par quando há mais de um candidato e — quem
 * confere "Todas as lojas" — mantém os apelidos das maquininhas.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export type TipoDeDivergencia =
  | 'parcelas_diferentes'
  | 'valor_diferente'
  | 'maquininha_trocada'
  | 'autorizacao_divergente'
  | 'so_extrato'
  | 'so_rsys'
  | 'confirmar_par'
  | 'mesma_venda'
  | 'cancelada_na_maquininha';

/** Os tipos na ordem da seção 6 da especificação: é a ordem dos filtros. */
export const TIPOS_DE_DIVERGENCIA: TipoDeDivergencia[] = [
  'parcelas_diferentes',
  'valor_diferente',
  'maquininha_trocada',
  'autorizacao_divergente',
  'so_extrato',
  'so_rsys',
  'confirmar_par',
  'mesma_venda',
  'cancelada_na_maquininha',
];

export const NOME_DO_TIPO: Record<TipoDeDivergencia, string> = {
  parcelas_diferentes: 'Parcelas divergentes',
  valor_diferente: 'Valor diferente',
  maquininha_trocada: 'Maquininha trocada',
  autorizacao_divergente: 'Autorização divergente',
  so_extrato: 'Só no extrato',
  so_rsys: 'Só no RSYS',
  confirmar_par: 'Confirmar par',
  mesma_venda: 'É a mesma venda?',
  cancelada_na_maquininha: 'Cancelada na maquininha',
};

/** O que a divergência quer dizer, e o que a loja faz com ela. */
export const O_QUE_FAZER: Record<TipoDeDivergencia, string> = {
  parcelas_diferentes: 'A mesma venda tem um número de parcelas no RSYS e outro no extrato. Corrija as parcelas no RSYS.',
  valor_diferente: 'A mesma venda tem um valor no RSYS e outro no extrato. Corrija no RSYS — ou dê ciência, se o erro é do extrato.',
  maquininha_trocada: 'A venda passou nesta maquininha, mas está no RSYS em outra. Corrija a forma de pagamento no RSYS.',
  autorizacao_divergente: 'A mesma venda — maquininha, parcela, valor e vencimento iguais — está no RSYS com outra autorização. Corrija a autorização no RSYS.',
  so_extrato: 'A maquininha registrou e o RSYS não tem a parcela. Procure a venda no caixa do dia.',
  so_rsys: 'O RSYS espera esta parcela nesta maquininha, e o extrato do período não trouxe. Confira em que maquininha a venda passou.',
  confirmar_par: 'Mais de uma venda do RSYS combina com esta linha do extrato. Escolha qual é.',
  mesma_venda:
    'Parcela, valor e vencimento batem com uma venda do RSYS, mas a autorização é bem diferente. Só quem conhece a venda sabe se é a mesma.',
  cancelada_na_maquininha: 'A maquininha cancelou esta venda e o RSYS ainda tem as parcelas. Cancele a venda no RSYS.',
};

/**
 * A TELA PELO QUE A LOJA FAZ (Elias, 17/12/2026: "talvez não pareça tão
 * intuitivo"). Nove tipos viram quatro ações: quem abre a tela quer saber
 * o que fazer, não como o cruzamento classificou. Cada tipo está em uma
 * ação só (um teste confere). Em ordem: o que é rápido primeiro.
 */
export type AcaoDaLoja = 'corrigir_no_rsys' | 'escolher_a_venda' | 'nao_achei_no_rsys' | 'nao_veio_no_extrato';
export const ACOES_DA_LOJA: readonly { id: AcaoDaLoja; nome: string; explica: string; tipos: readonly TipoDeDivergencia[] }[] = [
  {
    id: 'corrigir_no_rsys',
    nome: 'Corrigir no RSYS',
    explica: 'É a mesma venda, mas o RSYS está diferente do extrato. Faça no RSYS o que a ordem diz; no próximo cruzamento ela fecha sozinha.',
    tipos: ['autorizacao_divergente', 'parcelas_diferentes', 'valor_diferente', 'maquininha_trocada', 'cancelada_na_maquininha'],
  },
  {
    id: 'escolher_a_venda',
    nome: 'Escolher a venda',
    explica: 'O sistema achou uma venda parecida, ou mais de uma. Diga qual é — ou que não é.',
    tipos: ['mesma_venda', 'confirmar_par'],
  },
  {
    id: 'nao_achei_no_rsys',
    nome: 'Não achei no RSYS',
    explica: 'O dinheiro entrou na maquininha e o RSYS não tem a venda. Procure no caixa do dia — pode estar em outra forma de pagamento.',
    tipos: ['so_extrato'],
  },
  {
    id: 'nao_veio_no_extrato',
    nome: 'Não veio no extrato',
    explica: 'O RSYS tem a venda e o extrato do período não trouxe o pagamento. Confira em que maquininha ela passou, ou se foi cancelada.',
    tipos: ['so_rsys'],
  },
];
export const acaoDoTipo = (t: TipoDeDivergencia): AcaoDaLoja => ACOES_DA_LOJA.find((a) => a.tipos.includes(t))!.id;

export const emReais = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const emDia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

/** A parcela do RSYS como a divergência guardou (com os números de registro). */
export interface ParcelaNaDivergencia {
  id: string;
  maquininha: string | null;
  forma_pagamento: string | null;
  autorizacao: string | null;
  data_venda: string | null;
  valor_venda: number | null;
  parcelas: number | null;
  parcela: number | null;
  valor_parcela: number | null;
  vencimento: string | null;
  lancamento_caixa: number | null;
  duplicata: string | null;
  nf: number | null;
  serie: string | null;
  pedido: number | null;
  usuario_rsys: number | null;
  aviso_rsys: string | null;
}

/** A linha do extrato como a divergência guardou. */
export interface LinhaNaDivergencia {
  arquivo: string | null;
  estabelecimento: string | null;
  data_venda: string | null;
  data_pagamento: string | null;
  autorizacao: string | null;
  nsu: string | null;
  parcela: number | null;
  parcelas: number | null;
  valor_bruto: number | null;
  valor_liquido: number | null;
}

export type ComoFechou = 'corrigida' | 'a_mao' | 'par_confirmado' | 'cancelada';

/** Como fechou, numa palavra — a coluna do relatório da conferência. */
export const NOME_DE_COMO_FECHOU: Record<ComoFechou, string> = {
  a_mao: 'Ciente',
  corrigida: 'Corrigida',
  cancelada: 'Cancelada na maquininha',
  par_confirmado: 'Par confirmado',
};

export interface Divergencia {
  id: number;
  loja: string;
  tipo: TipoDeDivergencia;
  maquininha: string | null;
  dia: string | null;
  rsys: ParcelaNaDivergencia[];
  extrato: LinhaNaDivergencia[];
  candidatos: ParcelaNaDivergencia[];
  abertaEm: string;
  fechadaEm: string | null;
  fechadaComo: ComoFechou | null;
  fechadaPorNome: string | null;
  justificativa: string | null;
}

/**
 * Os números de registro do RSYS, para a loja achar o lançamento (seção 6):
 * "Lançamento 663541 · Duplicata 092381/1 · NF 92381/3 · Pedido 1901886 · Usuário 149".
 * O que o RSYS não trouxe fica de fora.
 */
export const registroDaParcela = (p: ParcelaNaDivergencia): string =>
  [
    p.lancamento_caixa !== null && `Lançamento ${p.lancamento_caixa}`,
    p.duplicata && `Duplicata ${p.duplicata}`,
    p.nf !== null && `NF ${p.nf}${p.serie ? `/${p.serie}` : ''}`,
    p.pedido !== null && `Pedido ${p.pedido}`,
    p.usuario_rsys !== null && `Usuário ${p.usuario_rsys}`,
  ]
    .filter(Boolean)
    .join(' · ');

/** As parcelas de uma venda, uma vez por lançamento: o registro se repete em todas. */
export const vendasDasParcelas = (ps: ParcelaNaDivergencia[]): ParcelaNaDivergencia[][] => {
  const grupos = new Map<string, ParcelaNaDivergencia[]>();
  for (const p of ps) {
    const chave = p.lancamento_caixa !== null ? String(p.lancamento_caixa) : p.id;
    grupos.set(chave, [...(grupos.get(chave) ?? []), p]);
  }
  return [...grupos.values()];
};

/** Um lado numa linha da tabela: o valor e qual parcela é. */
export interface LadoNoResumo {
  valor: number | null;
  /** O extrato da Pronto só traz o líquido */
  liquido: boolean;
  /** "3/6", ou "6x" quando a linha é a venda inteira (Credmoura) */
  parcela: string;
  /** Linhas do extrato além da primeira (parcelas diferentes traz duas) */
  mais: number;
  /** Do RSYS: a maquininha em que a venda foi lançada ("maquininha trocada" mostra) */
  maquininha: string | null;
}

/** O que basta para reconhecer a divergência na tabela, sem abri-la. */
export interface ResumoDaDivergencia {
  extrato: LadoNoResumo | null;
  rsys: LadoNoResumo | null;
  /** "Confirmar par": quantas vendas do RSYS podem ser */
  candidatas: number;
  /** "Aut. J303M", "NSU 6213…" ou "Lanç. 30564": por onde achar no RSYS ou na maquininha */
  referencia: string;
}

/**
 * Lado a lado, a linha do extrato e a parcela do RSYS que corresponde a ela
 * (a de mesmo número, quando há): "3/8 R$ 78,75" contra "3/6 R$ 105,00".
 */
const ladoALado = (d: Pick<Divergencia, 'extrato' | 'rsys'>) => {
  const l = d.extrato[0];
  const porVenda = !!l && l.parcela === null;
  const p = (l && l.parcela !== null && d.rsys.find((q) => q.parcela === l.parcela)) || d.rsys[0];
  return { l, porVenda, p };
};

export const resumoDaDivergencia = (d: Pick<Divergencia, 'tipo' | 'extrato' | 'rsys' | 'candidatos'>): ResumoDaDivergencia => {
  // "É a mesma venda?": o lado do RSYS é a venda sugerida
  const { l, porVenda, p } = ladoALado({ extrato: d.extrato, rsys: d.tipo === 'mesma_venda' ? d.candidatos : d.rsys });
  const sugerida = d.candidatos[0];
  return {
    extrato: l
      ? {
          valor: l.valor_bruto ?? l.valor_liquido,
          liquido: l.valor_bruto === null && l.valor_liquido !== null,
          parcela: porVenda ? `${l.parcelas ?? 1}x` : `${l.parcela}/${l.parcelas ?? 1}`,
          mais: d.extrato.length - 1,
          maquininha: null,
        }
      : null,
    rsys: p
      ? {
          valor: porVenda ? p.valor_venda : p.valor_parcela,
          liquido: false,
          parcela: porVenda ? `${p.parcelas ?? 1}x` : `${p.parcela}/${p.parcelas ?? 1}`,
          mais: 0,
          maquininha: p.maquininha,
        }
      : null,
    candidatas: vendasDasParcelas(d.candidatos).length,
    referencia:
      // A autorização divergente: as duas, a do extrato primeiro — é a certa
      (d.tipo === 'autorizacao_divergente' && l?.autorizacao && p?.autorizacao && `Aut. ${l.autorizacao} × ${p.autorizacao}`) ||
      (d.tipo === 'mesma_venda' && l?.autorizacao && sugerida?.autorizacao && `Aut. ${l.autorizacao} × ${sugerida.autorizacao}`) ||
      (l?.autorizacao && `Aut. ${l.autorizacao}`) ||
      (p?.autorizacao && `Aut. ${p.autorizacao}`) ||
      (l?.nsu && `NSU ${l.nsu}`) ||
      (p?.lancamento_caixa != null && `Lanç. ${p.lancamento_caixa}`) ||
      '—',
  };
};

/**
 * O que a loja faz, com os números (Elias, 17/12/2026): "Troque a
 * autorização 501657 por 601657 no lançamento 655084". Sem o número para
 * trocar, null — vale a explicação do tipo (O_QUE_FAZER).
 */
export const ordemDaDivergencia = (d: Pick<Divergencia, 'tipo' | 'extrato' | 'rsys' | 'maquininha'>): string | null => {
  const { l, porVenda, p } = ladoALado(d);
  if (!p) return null;
  const onde = p.lancamento_caixa !== null ? `no lançamento ${p.lancamento_caixa}` : `na venda de ${emDia(p.data_venda)}`;
  switch (d.tipo) {
    case 'autorizacao_divergente':
      return l?.autorizacao && p.autorizacao ? `Troque a autorização ${p.autorizacao} por ${l.autorizacao} ${onde}.` : null;
    case 'parcelas_diferentes':
      return l?.parcelas && p.parcelas ? `Troque ${p.parcelas} parcelas por ${l.parcelas} ${onde}.` : null;
    case 'valor_diferente':
      // Só com o bruto: o líquido (Pronto, Credmoura) não é o valor que o RSYS guarda
      if (!l || l.valor_bruto === null) return null;
      return porVenda
        ? `Troque o total de ${emReais(p.valor_venda)} por ${emReais(l.valor_bruto)} ${onde} — ou dê ciência, se o erro é do extrato.`
        : `Troque ${emReais(p.valor_parcela)} por ${emReais(l.valor_bruto)} na parcela ${p.parcela}/${p.parcelas} ${onde} — ou dê ciência, se o erro é do extrato.`;
    case 'maquininha_trocada':
      return d.maquininha && p.forma_pagamento ? `Troque a forma de pagamento ${p.forma_pagamento} por uma da ${d.maquininha} ${onde}.` : null;
    case 'cancelada_na_maquininha':
      return p.lancamento_caixa !== null ? `Cancele no RSYS o lançamento ${p.lancamento_caixa}.` : `Cancele no RSYS a venda de ${emDia(p.data_venda)}.`;
    default:
      return null;
  }
};

const valorEmTexto = (n: number | null) => (n === null ? [] : [Number(n).toFixed(2), Number(n).toFixed(2).replace('.', ',')]);

/**
 * A busca da tela: autorização, NSU, lançamento, duplicata, NF, pedido,
 * maquininha ou valor ("44,83" ou "44.83"). Sem diferença de maiúscula.
 */
export const combinaComBusca = (d: Divergencia, busca: string): boolean => {
  const termo = busca.trim().toLowerCase();
  if (!termo) return true;
  const parcelas = [...d.rsys, ...d.candidatos];
  const campos = [
    d.loja,
    d.maquininha,
    ...d.extrato.flatMap((l) => [l.autorizacao, l.nsu, l.estabelecimento, ...valorEmTexto(l.valor_bruto), ...valorEmTexto(l.valor_liquido)]),
    ...parcelas.flatMap((p) => [
      p.autorizacao,
      p.maquininha,
      p.lancamento_caixa,
      p.duplicata,
      p.nf,
      p.pedido,
      ...valorEmTexto(p.valor_parcela),
      ...valorEmTexto(p.valor_venda),
    ]),
  ];
  return campos.some((c) => c !== null && c !== undefined && String(c).toLowerCase().includes(termo));
};

/** As maquininhas que aparecem na lista, para o filtro — em ordem alfabética. */
export const maquininhasDaLista = (ds: Pick<Divergencia, 'maquininha'>[]): string[] =>
  [...new Set(ds.map((d) => d.maquininha).filter((m): m is string => !!m))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

/** Quantas abertas de cada tipo — os números dos filtros. */
export const contarPorTipo = (ds: Pick<Divergencia, 'tipo'>[]): Record<TipoDeDivergencia, number> => {
  const conta = Object.fromEntries(TIPOS_DE_DIVERGENCIA.map((t) => [t, 0])) as Record<TipoDeDivergencia, number>;
  for (const d of ds) conta[d.tipo] += 1;
  return conta;
};

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** "Corrigida em 12/12/2026, 14:30" · "Ciente: Ana em …: observação" · "Par confirmado por Ana em …". */
export const comoFechou = (d: Pick<Divergencia, 'fechadaEm' | 'fechadaComo' | 'fechadaPorNome' | 'justificativa'>): string => {
  if (!d.fechadaEm || !d.fechadaComo) return '';
  const por = d.fechadaPorNome ? ` por ${d.fechadaPorNome}` : '';
  if (d.fechadaComo === 'corrigida') return `Corrigida em ${quando(d.fechadaEm)}`;
  if (d.fechadaComo === 'cancelada') return `A maquininha cancelou a venda · fechou em ${quando(d.fechadaEm)}`;
  if (d.fechadaComo === 'par_confirmado') return `Par confirmado${por} em ${quando(d.fechadaEm)}`;
  // A ciência (Elias, 17/12/2026): fechada à mão, com ou sem observação
  return `Ciente${d.fechadaPorNome ? `: ${d.fechadaPorNome}` : ''} em ${quando(d.fechadaEm)}${d.justificativa ? ` · ${d.justificativa}` : ''}`;
};

/**
 * As fechadas que se pode apagar (Elias, 17/12/2026: senão acumulam na aba
 * Fechadas). A fechada À MÃO não: é a linha dela que impede o cruzamento de
 * abri-la de novo. A mesma lista está em cartoes_apagar_fechadas(), que é a
 * que vale; um teste confere as duas.
 */
export const FECHADAS_QUE_SE_APAGAM: readonly ComoFechou[] = ['corrigida', 'cancelada', 'par_confirmado'];
export const podeApagar = (d: Pick<Divergencia, 'fechadaEm' | 'fechadaComo'>): boolean =>
  !!d.fechadaEm && !!d.fechadaComo && FECHADAS_QUE_SE_APAGAM.includes(d.fechadaComo);

const lista = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export const paraDivergencia = (r: Record<string, unknown>): Divergencia => ({
  id: Number(r.id),
  loja: String(r.loja),
  tipo: r.tipo as TipoDeDivergencia,
  maquininha: (r.maquininha as string | null) ?? null,
  dia: (r.dia as string | null) ?? null,
  rsys: lista<ParcelaNaDivergencia>(r.rsys),
  extrato: lista<LinhaNaDivergencia>(r.extrato),
  candidatos: lista<ParcelaNaDivergencia>(r.candidatos),
  abertaEm: String(r.aberta_em),
  fechadaEm: (r.fechada_em as string | null) ?? null,
  fechadaComo: (r.fechada_como as ComoFechou | null) ?? null,
  fechadaPorNome: (r.fechada_por_nome as string | null) ?? null,
  justificativa: (r.justificativa as string | null) ?? null,
});

/** Quando o cruzamento de cada loja rodou, e se deu erro. */
export interface Cruzamento {
  loja: string;
  rodouEm: string | null;
  abertas: number | null;
  erro: string | null;
  erroEm: string | null;
}

const COLUNAS_DA_DIVERGENCIA =
  'id, loja, tipo, maquininha, dia, rsys, extrato, candidatos, aberta_em, fechada_em, fechada_como, fechada_por_nome, justificativa';

export const divergenciasPeloSupabase = (supabase: SupabaseClient) => ({
  /** As abertas das lojas que confiro (a RLS filtra), da venda mais nova à mais antiga. */
  async abertas(limite = 2000): Promise<Divergencia[]> {
    const { data, error } = await supabase
      .from('cartoes_divergencias')
      .select(COLUNAS_DA_DIVERGENCIA)
      .is('fechada_em', null)
      .order('dia', { ascending: false, nullsFirst: false })
      .order('id', { ascending: true })
      .limit(limite);
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map(paraDivergencia);
  },
  /**
   * As últimas fechadas, da mais recente para trás — fora das conferências
   * concluídas: essas aparecem pela conferência, com o relatório (Elias, 17/12/2026).
   */
  async fechadas(limite = 200): Promise<Divergencia[]> {
    const { data, error } = await supabase
      .from('cartoes_divergencias')
      .select(COLUNAS_DA_DIVERGENCIA)
      .not('fechada_em', 'is', null)
      .is('conferencia_id', null)
      .order('fechada_em', { ascending: false })
      .limit(limite);
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map(paraDivergencia);
  },
  async cruzamentos(): Promise<Cruzamento[]> {
    const { data, error } = await supabase.from('cartoes_cruzamentos').select('loja, rodou_em, abertas, erro, erro_em').order('loja');
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      loja: String(r.loja),
      rodouEm: (r.rodou_em as string | null) ?? null,
      abertas: r.abertas === null || r.abertas === undefined ? null : Number(r.abertas),
      erro: (r.erro as string | null) ?? null,
      erroEm: (r.erro_em as string | null) ?? null,
    }));
  },
  /** "Ciente": fecha à mão; a observação é opcional (Elias, 17/12/2026). */
  async fechar(id: number, observacao = ''): Promise<void> {
    const { error } = await supabase.rpc('cartoes_fechar_divergencia', { p_divergencia: id, p_justificativa: observacao.trim() || null });
    if (error) throw error;
  },
  /** Ciência em lote: as selecionadas (o filtro inteiro, por exemplo). Devolve quantas fecharam. */
  async darCiencia(ids: number[], observacao = ''): Promise<number> {
    const { data, error } = await supabase.rpc('cartoes_dar_ciencia', { p_ids: ids, p_justificativa: observacao.trim() || null });
    if (error) throw error;
    return Number(data ?? 0);
  },
  async confirmarPar(id: number, parcela: string): Promise<void> {
    const { error } = await supabase.rpc('cartoes_confirmar_par', { p_divergencia: id, p_parcela: parcela });
    if (error) throw error;
  },
  /** "Não é" a "É a mesma venda?": a venda não é sugerida de novo para a linha. */
  async recusarPar(id: number, parcela: string): Promise<void> {
    const { error } = await supabase.rpc('cartoes_recusar_par', { p_divergencia: id, p_parcela: parcela });
    if (error) throw error;
  },
  /** Quem confere todas as lojas apaga fechadas; para os demais o botão nem aparece. */
  async possoApagar(): Promise<boolean> {
    const { data, error } = await supabase.rpc('cartoes_confiro_todas');
    if (error) throw error;
    return data === true;
  },
  /** Apaga as fechadas que se pode apagar; as outras o banco ignora. Devolve quantas saíram. */
  async apagarFechadas(ids: number[]): Promise<number> {
    const { data, error } = await supabase.rpc('cartoes_apagar_fechadas', { p_ids: ids });
    if (error) throw error;
    return Number(data ?? 0);
  },
});

export type ServicoDeDivergencias = ReturnType<typeof divergenciasPeloSupabase>;

// ─── Maquininhas ─────────────────────────────────────────────────────────

export interface Maquininha {
  id: number;
  loja: string;
  nome: string;
  noExtrato: string[];
  noRsys: string[];
  /**
   * A empresa do RSYS, só na loja que tem mais de uma (Pirassununga: 1 e 7).
   * Desempata o nome do RSYS que é de duas maquininhas; vazia, vale para todas.
   */
  empresa: number | null;
  atualizadoPorNome: string | null;
  atualizadoEm: string;
}

/** Um nome que aparece no extrato ou no RSYS e não é de nenhuma maquininha. */
export interface NomeSemMaquininha {
  loja: string;
  lado: 'extrato' | 'rsys';
  nome: string;
  quantas: number;
  ultima: string | null;
}

/** Os nomes digitados, um por linha: sem linha vazia nem repetido. O banco ainda passa para maiúsculas. */
export const nomesDoTexto = (texto: string): string[] => [
  ...new Set(
    texto
      .split('\n')
      .map((n) => n.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
  ),
];

/** O nome no formato de comparar — o mesmo de `cartoes_nome()` no banco: espaços juntos, maiúsculas. */
export const nomeDeComparar = (nome: string): string => nome.replace(/\s+/g, ' ').trim().toUpperCase();

/** De quem é cada maquininha que o extrato traz, para a loja escolhida ao subir. */
export interface MaquininhaDoExtrato {
  estabelecimento: string;
  /** desta_loja: entra no cruzamento · outra_loja: cadastrada só em outra loja · sem_cadastro: em nenhuma que a pessoa vê */
  situacao: 'desta_loja' | 'outra_loja' | 'sem_cadastro';
  /** O nome cadastrado ("PagSeguro 796358055") */
  maquininha: string | null;
  /** Onde ela está cadastrada, quando não é nesta loja */
  lojas: string[];
}

/**
 * Antes de gravar: a linha do extrato só entra no cruzamento se a maquininha
 * dela estiver cadastrada NA LOJA escolhida. Sem isto, o extrato de Palmeiras
 * subido em Pirassununga grava 50 linhas que nada conferem — calado (12/12/2026).
 */
export const conferirMaquininhasDoExtrato = (
  loja: string,
  estabelecimentos: string[],
  maquininhas: Pick<Maquininha, 'loja' | 'nome' | 'noExtrato'>[]
): MaquininhaDoExtrato[] =>
  estabelecimentos.map((estabelecimento) => {
    const nome = nomeDeComparar(estabelecimento);
    const donas = maquininhas.filter((m) => m.noExtrato.some((n) => nomeDeComparar(n) === nome));
    const daLoja = donas.find((m) => m.loja === loja);
    if (daLoja) return { estabelecimento, situacao: 'desta_loja', maquininha: daLoja.nome, lojas: [] };
    if (donas.length) {
      return { estabelecimento, situacao: 'outra_loja', maquininha: donas[0].nome, lojas: [...new Set(donas.map((m) => m.loja))].sort() };
    }
    return { estabelecimento, situacao: 'sem_cadastro', maquininha: null, lojas: [] };
  });

export const maquininhasPeloSupabase = (supabase: SupabaseClient) => ({
  async listar(): Promise<Maquininha[]> {
    const { data, error } = await supabase
      .from('cartoes_maquininhas')
      .select('id, loja, nome, no_extrato, no_rsys, empresa, atualizado_por_nome, atualizado_em')
      .order('loja')
      .order('nome');
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: Number(r.id),
      loja: String(r.loja),
      nome: String(r.nome),
      noExtrato: lista<string>(r.no_extrato),
      noRsys: lista<string>(r.no_rsys),
      empresa: r.empresa == null ? null : Number(r.empresa),
      atualizadoPorNome: (r.atualizado_por_nome as string | null) ?? null,
      atualizadoEm: String(r.atualizado_em),
    }));
  },
  async salvar(m: {
    id: number | null;
    loja: string;
    nome: string;
    noExtrato: string[];
    noRsys: string[];
    empresa: number | null;
  }): Promise<number> {
    const { data, error } = await supabase.rpc('cartoes_salvar_maquininha', {
      p_id: m.id,
      p_loja: m.loja,
      p_nome: m.nome.trim(),
      p_no_extrato: m.noExtrato,
      p_no_rsys: m.noRsys,
      p_empresa: m.empresa,
    });
    if (error) throw error;
    return Number(data);
  },
  async apagar(id: number): Promise<void> {
    const { error } = await supabase.rpc('cartoes_apagar_maquininha', { p_id: id });
    if (error) throw error;
  },
  async nomesSemMaquininha(): Promise<NomeSemMaquininha[]> {
    const { data, error } = await supabase.rpc('cartoes_nomes_sem_maquininha');
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      loja: String(r.loja),
      lado: r.lado as 'extrato' | 'rsys',
      nome: String(r.nome),
      quantas: Number(r.quantas),
      ultima: (r.ultima as string | null) ?? null,
    }));
  },
});
