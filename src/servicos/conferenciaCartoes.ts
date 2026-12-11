/**
 * CONFERÊNCIA DE CARTÕES — cruza as parcelas de cartão do RSYS com o
 * extrato do banco ou da maquininha e aponta as divergências
 * (especificação do Painel de compras, 11/12/2026).
 *
 * O ACESSO VEM DE UMA LISTA DE RESPONSÁVEIS, não do setor nem do nível (a
 * dupla, 11/12: "selecionar os colaboradores responsáveis por cada loja pra
 * não ter erro"): quem confere uma loja vê só ela; "Todas as lojas" vê
 * todas; quem não está na lista não vê. A trava é do banco
 * (`cartoes_lojas_que_confiro`, cartoes-responsaveis.sql); aqui só se pede
 * e se mostra.
 *
 * Quem edita a lista: Diretoria, TI e RH, pelo setor.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { INFORMACOES_LOJAS, type Colaborador, type Loja } from '../tipos';

/** O valor da lista para quem vê as cinco lojas. */
export const TODAS_AS_LOJAS = 'Todas as lojas';

/** As lojas que têm caixa: as do cadastro único, sem a central (Rede). */
export const LOJAS_DA_CONFERENCIA: Loja[] = INFORMACOES_LOJAS.filter((l) => l.tipo !== 'Central').map((l) => l.nome);

export type LojaDaLista = Loja | typeof TODAS_AS_LOJAS;

/** Os grupos da tela Responsáveis, na ordem em que aparecem. */
export const GRUPOS_DA_LISTA: LojaDaLista[] = [...LOJAS_DA_CONFERENCIA, TODAS_AS_LOJAS];

/** Quem edita a lista. Par de `cartoes_edito_responsaveis` no banco. */
export const SETORES_QUE_EDITAM = ['Diretoria', 'TI', 'RH'];
export const editaResponsaveisDosCartoes = (c: { setor: string }): boolean => SETORES_QUE_EDITAM.includes(c.setor);

export interface Responsavel {
  colaboradorId: string;
  loja: LojaDaLista;
  incluidoEm: string;
}

export interface MudancaDeResponsavel {
  quando: string;
  porNome: string | null;
  acao: 'incluiu' | 'retirou';
  colaboradorNome: string;
  loja: LojaDaLista;
}

export interface PessoaDaLista {
  id: string;
  nome: string;
  setor: string;
  lojaDaFicha: string;
  /** Ficha inativa continua na lista, mas não confere nada (o banco ignora). */
  ativo: boolean;
}

/**
 * A lista arrumada para a tela: um grupo por loja, na ordem do cadastro, e
 * "Todas as lojas" no fim; as pessoas de cada grupo por nome. Linha de
 * alguém que não está no cadastro aparece pelo id, para não sumir calada.
 */
export const agruparPorLoja = (
  responsaveis: Responsavel[],
  colaboradores: Pick<Colaborador, 'id' | 'nome' | 'setor' | 'loja' | 'ativo'>[]
): { loja: LojaDaLista; pessoas: PessoaDaLista[] }[] => {
  const porId = new Map(colaboradores.map((c) => [c.id, c]));
  return GRUPOS_DA_LISTA.map((loja) => ({
    loja,
    pessoas: responsaveis
      .filter((r) => r.loja === loja)
      .map((r) => {
        const c = porId.get(r.colaboradorId);
        return {
          id: r.colaboradorId,
          nome: c?.nome ?? r.colaboradorId,
          setor: c?.setor ?? '',
          lojaDaFicha: c?.loja ?? '',
          ativo: !!c && c.ativo !== false,
        };
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  }));
};

/** Sem acento e em minúsculas, para a busca achar "Gonçalves" digitando "goncalves". */
const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/**
 * Quem dá para incluir num grupo: as fichas ativas que ainda não estão
 * nele, que batem com a busca (nome, setor ou loja), por nome.
 */
export const candidatosPara = (
  loja: LojaDaLista,
  busca: string,
  responsaveis: Responsavel[],
  colaboradores: Pick<Colaborador, 'id' | 'nome' | 'setor' | 'loja' | 'ativo'>[]
): Pick<Colaborador, 'id' | 'nome' | 'setor' | 'loja'>[] => {
  const ja = new Set(responsaveis.filter((r) => r.loja === loja).map((r) => r.colaboradorId));
  const termo = semAcento(busca.trim());
  return colaboradores
    .filter((c) => c.ativo !== false && !ja.has(c.id))
    .filter((c) => !termo || semAcento(`${c.nome} ${c.setor} ${c.loja}`).includes(termo))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
};

/** "Elias Camila Ferreira incluiu Ana Souza em Pirassununga" */
export const fraseDaMudanca = (m: MudancaDeResponsavel): string =>
  `${m.porNome ?? 'Alguém'} ${m.acao} ${m.colaboradorNome} ${m.acao === 'incluiu' ? 'em' : 'de'} ${m.loja}`;

export interface AcessoAosCartoes {
  lojas: Loja[];
  todas: boolean;
  edita: boolean;
}

export const cartoesPeloSupabase = (supabase: SupabaseClient) => ({
  async meuAcesso(): Promise<AcessoAosCartoes> {
    const { data, error } = await supabase.rpc('cartoes_meu_acesso');
    if (error) throw error;
    const linha = ((data ?? []) as { lojas: Loja[] | null; todas: boolean; edita: boolean }[])[0];
    return { lojas: linha?.lojas ?? [], todas: !!linha?.todas, edita: !!linha?.edita };
  },
  async listarResponsaveis(): Promise<Responsavel[]> {
    const { data, error } = await supabase
      .from('cartoes_responsaveis')
      .select('colaborador_id, loja, incluido_em')
      .order('incluido_em');
    if (error) throw error;
    return ((data ?? []) as { colaborador_id: string; loja: LojaDaLista; incluido_em: string }[]).map((r) => ({
      colaboradorId: r.colaborador_id,
      loja: r.loja,
      incluidoEm: r.incluido_em,
    }));
  },
  /** As últimas mudanças da lista, da mais nova para a mais antiga. */
  async historico(limite = 30): Promise<MudancaDeResponsavel[]> {
    const { data, error } = await supabase
      .from('cartoes_responsaveis_historico')
      .select('quando, por_nome, acao, colaborador_nome, loja')
      .order('quando', { ascending: false })
      .limit(limite);
    if (error) throw error;
    return (
      (data ?? []) as { quando: string; por_nome: string | null; acao: 'incluiu' | 'retirou'; colaborador_nome: string; loja: LojaDaLista }[]
    ).map((m) => ({ quando: m.quando, porNome: m.por_nome, acao: m.acao, colaboradorNome: m.colaborador_nome, loja: m.loja }));
  },
  async incluir(colaboradorId: string, loja: LojaDaLista): Promise<void> {
    const { error } = await supabase.rpc('cartoes_incluir_responsavel', { p_colaborador: colaboradorId, p_loja: loja });
    if (error) throw error;
  },
  async retirar(colaboradorId: string, loja: LojaDaLista): Promise<void> {
    const { error } = await supabase.rpc('cartoes_retirar_responsavel', { p_colaborador: colaboradorId, p_loja: loja });
    if (error) throw error;
  },
});
