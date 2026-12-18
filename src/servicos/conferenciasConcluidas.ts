/**
 * CONFERÊNCIA DE CARTÕES · A CONFERÊNCIA É O EXTRATO (Elias, 17/12/2026).
 *
 * A loja dá ciência às divergências de um extrato; com todas fechadas,
 * conclui. O banco guarda o relatório, que não muda mais
 * (cartoes_concluir_conferencia, cartoes-cruzamento.sql). Daqui saem o
 * andamento de cada extrato, o relatório para imprimir e a planilha.
 *
 * De que extrato é cada divergência, quem decide é o cruzamento — a tela
 * só lê o que o banco contou (cartoes_andamento_dos_extratos).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  NOME_DE_COMO_FECHOU,
  NOME_DO_TIPO,
  TIPOS_DE_DIVERGENCIA,
  emReais,
  paraDivergencia,
  registroDaParcela,
  resumoDaDivergencia,
  type Divergencia,
  type LadoNoResumo,
} from './divergenciasCartao';
import { NOME_DO_FORMATO, type FormatoDoExtrato } from './extratosCartao';
import { escapar } from './textoRico';

/** O que o banco contou de um extrato. */
export interface AndamentoDoExtrato {
  extratoId: string;
  /** As divergências dele que ainda não estão numa conferência concluída */
  divergencias: number;
  abertas: number;
  /** O cruzamento já rodou com este extrato, sem erro */
  cruzado: boolean;
  conferencia: { id: number; concluidaEm: string; concluidaPorNome: string | null } | null;
}

export type SituacaoDaConferencia =
  | { tipo: 'concluida'; id: number; concluidaEm: string; concluidaPorNome: string | null; novas: number }
  | { tipo: 'aguardando_cruzamento' }
  | { tipo: 'falta_ciencia'; comCiencia: number; total: number }
  | { tipo: 'pronta'; total: number };

/**
 * Em que pé está a conferência do extrato. Concluir só na "pronta": todas
 * fechadas e o cruzamento em dia (o banco confere de novo ao concluir).
 * Na concluída, "novas" são as que o cruzamento abriu depois.
 */
export const situacaoDaConferencia = (a: AndamentoDoExtrato): SituacaoDaConferencia => {
  if (a.conferencia) return { tipo: 'concluida', ...a.conferencia, novas: a.abertas };
  if (!a.cruzado) return { tipo: 'aguardando_cruzamento' };
  if (a.abertas > 0) return { tipo: 'falta_ciencia', comCiencia: a.divergencias - a.abertas, total: a.divergencias };
  return { tipo: 'pronta', total: a.divergencias };
};

const emDia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const quando = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—';
const periodo = (c: { inicio: string; fim: string }) => (c.inicio === c.fim ? emDia(c.inicio) : `${emDia(c.inicio)} a ${emDia(c.fim)}`);

/** A conferência concluída, com o relatório guardado. */
export interface ConferenciaConcluida {
  id: number;
  extratoId: string | null;
  loja: string;
  formato: FormatoDoExtrato;
  adquirente: string;
  estabelecimentos: string;
  inicio: string;
  fim: string;
  arquivo: string;
  linhas: number;
  enviadoPorNome: string | null;
  enviadoEm: string;
  concluidaEm: string;
  concluidaPorNome: string | null;
  /** Linhas do extrato que casaram com o RSYS */
  casadas: number;
  divergencias: Divergencia[];
}

/** A conferência na lista da aba Fechadas: só o cabeçalho. */
export type ConferenciaNaLista = Pick<
  ConferenciaConcluida,
  'id' | 'loja' | 'estabelecimentos' | 'inicio' | 'fim' | 'arquivo' | 'concluidaEm' | 'concluidaPorNome'
>;

/** "Cielo 1006601942 · Pirassununga · 01/11/2026 a 30/11/2026" — o nome na lista. */
export const nomeDaConferencia = (c: Pick<ConferenciaConcluida, 'estabelecimentos' | 'loja' | 'inicio' | 'fim'>): string =>
  `${c.estabelecimentos} · ${c.loja} · ${periodo(c)}`;

/** O arquivo da planilha, sem barra nem caractere que o Windows recusa. */
export const nomeDaPlanilha = (c: Pick<ConferenciaConcluida, 'estabelecimentos' | 'loja' | 'inicio' | 'fim'>): string =>
  `Conferência ${nomeDaConferencia(c)}`.replace(/\//g, '-').replace(/[\\:*?"<>|]/g, '').replace(/\s+/g, ' ') + '.xlsx';

export const COLUNAS_DO_RELATORIO = [
  'Divergência',
  'Maquininha',
  'Venda',
  'Referência',
  'No extrato',
  'No RSYS',
  'Registro no RSYS',
  'Como fechou',
  'Por',
  'Quando',
  'Observação',
] as const;

const lado = (l: LadoNoResumo | null) => (l ? `${l.parcela} ${emReais(l.valor)}${l.liquido ? ' (líquido)' : ''}` : '—');

/** Uma linha por divergência, na ordem das colunas — a mesma para imprimir e para a planilha. */
export const linhasDoRelatorio = (c: Pick<ConferenciaConcluida, 'divergencias'>): string[][] =>
  c.divergencias.map((d) => {
    const r = resumoDaDivergencia(d);
    const parcela = d.rsys[0] ?? d.candidatos[0];
    return [
      NOME_DO_TIPO[d.tipo] ?? d.tipo,
      d.maquininha ?? '—',
      emDia(d.dia),
      r.referencia,
      lado(r.extrato),
      lado(r.rsys),
      parcela ? registroDaParcela(parcela) : '',
      d.fechadaComo ? NOME_DE_COMO_FECHOU[d.fechadaComo] : '—',
      d.fechadaPorNome ?? '',
      quando(d.fechadaEm),
      d.justificativa ?? '',
    ];
  });

/** Quantas de cada tipo e de cada jeito de fechar — só o que aparece, na ordem dos filtros. */
export const resumoDoRelatorio = (c: Pick<ConferenciaConcluida, 'divergencias'>) => {
  const contar = <K extends string>(chaves: readonly K[], de: (d: Divergencia) => K | null) =>
    chaves.map((k) => [k, c.divergencias.filter((d) => de(d) === k).length] as const).filter(([, n]) => n > 0);
  return {
    porTipo: contar(TIPOS_DE_DIVERGENCIA, (d) => d.tipo).map(([k, n]) => [NOME_DO_TIPO[k], n] as const),
    porComo: contar(Object.keys(NOME_DE_COMO_FECHOU) as (keyof typeof NOME_DE_COMO_FECHOU)[], (d) => d.fechadaComo).map(
      ([k, n]) => [NOME_DE_COMO_FECHOU[k], n] as const
    ),
  };
};

/** O cabeçalho, em pares rótulo × valor — o mesmo no papel e na planilha. */
export const cabecalhoDoRelatorio = (c: ConferenciaConcluida): [string, string][] => [
  ['Loja', c.loja],
  ['Extrato', `${NOME_DO_FORMATO[c.formato] ?? c.formato} · ${c.estabelecimentos}`],
  ['Período', periodo(c)],
  ['Arquivo', c.arquivo],
  ['Linhas', `${c.linhas} no extrato · ${c.casadas} casadas com o RSYS · ${c.divergencias.length} divergências`],
  ['Enviado', `${c.enviadoPorNome ?? '—'}, ${quando(c.enviadoEm)}`],
  ['Concluída', `${c.concluidaPorNome ?? '—'}, ${quando(c.concluidaEm)}`],
];

/** O relatório para imprimir (A4 deitado). Todo texto que vem do banco passa por `escapar`. */
export const htmlDoRelatorio = (c: ConferenciaConcluida): string => {
  const e = (t: string | number) => escapar(String(t));
  const { porTipo, porComo } = resumoDoRelatorio(c);
  const pares = (ps: readonly (readonly [string, number])[]) => ps.map(([k, n]) => `<span><b>${e(n)}</b> ${e(k)}</span>`).join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${e(`Conferência ${nomeDaConferencia(c)}`)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font: 11px/1.4 Arial, sans-serif; color: #111; margin: 0; }
  h1 { font-size: 16px; margin: 0 0 8px; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0 0 10px; }
  dt { color: #555; } dd { margin: 0; }
  .resumo { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 0 0 10px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border-bottom: 1px solid #ccc; padding: 3px 4px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; font-size: 10px; text-transform: uppercase; }
  tr { break-inside: avoid; }
  .vazio { color: #555; font-style: italic; }
  .rotulo { color: #555; min-width: 80px; }
</style></head><body>
<h1>Conferência de cartões — ${e(c.loja)}</h1>
<dl>${cabecalhoDoRelatorio(c).map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}</dl>
${
  c.divergencias.length
    ? `<div class="resumo"><span class="rotulo">Por tipo:</span>${pares(porTipo)}</div><div class="resumo"><span class="rotulo">Como fechou:</span>${pares(porComo)}</div>`
    : ''
}
${
  c.divergencias.length
    ? `<table><thead><tr>${COLUNAS_DO_RELATORIO.map((k) => `<th>${e(k)}</th>`).join('')}</tr></thead><tbody>${linhasDoRelatorio(c)
        .map((l) => `<tr>${l.map((v) => `<td>${e(v)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`
    : '<p class="vazio">Nenhuma divergência: todas as linhas do extrato casaram com o RSYS.</p>'
}
</body></html>`;
};

/** A planilha: o cabeçalho em cima, a lista embaixo. */
export const planilhaDoRelatorio = (XLSX: typeof import('xlsx'), c: ConferenciaConcluida) => {
  const linhas: (string | number)[][] = [
    ['Conferência de cartões'],
    ...cabecalhoDoRelatorio(c),
    [],
    [...COLUNAS_DO_RELATORIO],
    ...linhasDoRelatorio(c),
  ];
  const folha = XLSX.utils.aoa_to_sheet(linhas);
  folha['!cols'] = [22, 24, 11, 20, 18, 18, 40, 20, 22, 16, 40].map((wch) => ({ wch }));
  const livro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(livro, folha, 'Conferência');
  return livro;
};

/** Baixa a planilha. A biblioteca só chega a quem exporta. */
export const baixarRelatorioXlsx = async (c: ConferenciaConcluida): Promise<void> => {
  const XLSX = await import('xlsx');
  XLSX.writeFile(planilhaDoRelatorio(XLSX, c), nomeDaPlanilha(c));
};

const paraConferencia = (r: Record<string, unknown>): ConferenciaConcluida => {
  const relatorio = (r.relatorio ?? {}) as { casadas?: number; divergencias?: Record<string, unknown>[] };
  return {
    id: Number(r.id),
    extratoId: (r.extrato_id as string | null) ?? null,
    loja: String(r.loja),
    formato: r.formato as FormatoDoExtrato,
    adquirente: String(r.adquirente),
    estabelecimentos: String(r.estabelecimentos),
    inicio: String(r.inicio),
    fim: String(r.fim),
    arquivo: String(r.arquivo),
    linhas: Number(r.linhas),
    enviadoPorNome: (r.enviado_por_nome as string | null) ?? null,
    enviadoEm: String(r.enviado_em),
    concluidaEm: String(r.concluida_em),
    concluidaPorNome: (r.concluida_por_nome as string | null) ?? null,
    casadas: Number(relatorio.casadas ?? 0),
    divergencias: (relatorio.divergencias ?? []).map(paraDivergencia),
  };
};

export const conferenciasPeloSupabase = (supabase: SupabaseClient) => ({
  /** O andamento de cada extrato das lojas que confiro (a RLS filtra). */
  async andamento(): Promise<AndamentoDoExtrato[]> {
    const { data, error } = await supabase.rpc('cartoes_andamento_dos_extratos');
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      extratoId: String(r.extrato_id),
      divergencias: Number(r.divergencias ?? 0),
      abertas: Number(r.abertas ?? 0),
      cruzado: r.cruzado === true,
      conferencia:
        r.conferencia_id == null
          ? null
          : { id: Number(r.conferencia_id), concluidaEm: String(r.concluida_em), concluidaPorNome: (r.concluida_por_nome as string | null) ?? null },
    }));
  },
  /** Conclui; o banco recusa se faltar ciência ou o cruzamento não tiver rodado. Devolve o id da conferência. */
  async concluir(extratoId: string): Promise<number> {
    const { data, error } = await supabase.rpc('cartoes_concluir_conferencia', { p_extrato: extratoId });
    if (error) throw error;
    return Number(data);
  },
  /** As concluídas das lojas que confiro, da mais nova para trás — só o cabeçalho: o relatório desce ao imprimir. */
  async listar(limite = 100): Promise<ConferenciaNaLista[]> {
    const { data, error } = await supabase
      .from('cartoes_conferencias')
      .select('id, loja, estabelecimentos, inicio, fim, arquivo, concluida_em, concluida_por_nome')
      .order('concluida_em', { ascending: false })
      .limit(limite);
    if (error) throw error;
    return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: Number(r.id),
      loja: String(r.loja),
      estabelecimentos: String(r.estabelecimentos),
      inicio: String(r.inicio),
      fim: String(r.fim),
      arquivo: String(r.arquivo),
      concluidaEm: String(r.concluida_em),
      concluidaPorNome: (r.concluida_por_nome as string | null) ?? null,
    }));
  },
  /** Uma conferência, com o relatório inteiro. */
  async obter(id: number): Promise<ConferenciaConcluida> {
    const { data, error } = await supabase.from('cartoes_conferencias').select('*').eq('id', id).single();
    if (error) throw error;
    return paraConferencia(data as Record<string, unknown>);
  },
});

export type ServicoDeConferencias = ReturnType<typeof conferenciasPeloSupabase>;
