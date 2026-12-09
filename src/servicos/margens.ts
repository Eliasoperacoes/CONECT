/**
 * MARGENS POR MARCA DO COTADOR (docs/cotador/SPEC-precificacao.md)
 *
 * Venda = custo × fator da marca, arredondada para cima em ,90. A conta, a
 * validação e o "como o B2B escreve a marca" moram no banco
 * (supabase/cotador-precificacao.sql); aqui só se lê e se pede para gravar,
 * para nenhuma regra existir duas vezes.
 *
 * Quem mexe: Gerente para cima (nível ≥ 3), a mesma regra do banco. A
 * planilha inteira de Compras (tabelaDeMarkups.ts) também Compras.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { NIVEL_GERENTE } from '../tipos';

export const MARCA_PADRAO = '(PADRÃO)';
export const FATOR_MINIMO = 1;
export const FATOR_MAXIMO = 5;

export interface FatorDaMarca {
  marca: string;
  /** O tipo de peça, quando a mesma marca tem fatores diferentes (ISAPA: PISTÃO). Vazio quando não tem. */
  variante: string;
  fator: number;
  atualizado_em: string;
  /** Quem deu o fator: digitado na tela, ou a planilha de Compras. Nulo: carga antiga, pelo SQL. */
  origem?: 'tela' | 'planilha' | null;
}

/** Uma atualização pela Tabela de Markups (atualizacoes_de_margens). */
export interface AtualizacaoDeMargens {
  quando: string;
  por_nome: string | null;
  planilha: string;
  gravados: number;
  mudaram: number;
  novos: number;
}

export interface MarcaSemMargem {
  marca: string;
  vezes: number;
}

export interface Apelido {
  apelido: string;
  marca: string;
}

/** Cuida das margens? Par de `meu_nivel() >= 3` nas regras de escrita do banco. */
export const cuidaDasMargens = (c: { nivel: number }): boolean => c.nivel >= NIVEL_GERENTE;

/**
 * Atualiza as margens pela Tabela de Markups: Compras, que faz a planilha
 * toda semana, e Gerente para cima (Elias, 09/12/2026). Só a planilha
 * inteira — o fator de uma marca, na mão, continua de Gerente para cima.
 * Par de `posso_atualizar_margens()` (cotador-margens-pela-planilha.sql).
 */
export const atualizaPelaPlanilha = (c: { nivel: number; setor: string }): boolean =>
  c.setor === 'Compras' || c.nivel >= NIVEL_GERENTE;

/** "1,83" ou "1.83" → 1.83; fora de 1,00 a 5,00 ou ilegível → null. */
export const lerFator = (texto: string): number | null => {
  const limpo = texto.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;
  const n = Number(limpo);
  return n >= FATOR_MINIMO && n <= FATOR_MAXIMO ? n : null;
};

/**
 * A VENDA COM O FATOR QUE O VENDEDOR DIGITOU (Callcenter, Elias 26/10/2026:
 * "o vendedor vê o preço de custo e em cima dele adiciona a margem").
 *
 * A conta é a de `preco_de_venda` no banco — custo × fator, para cima em ,90
 * — repetida aqui DE PROPÓSITO: o preço muda a cada tecla, sem ir ao banco.
 * Em centavos inteiros, para não haver erro de vírgula. O banco é o que vale
 * (a encomenda recalcula lá); precificacaoNoBanco.test.ts confere as duas
 * contas lado a lado. Mudou uma, mude a outra.
 */
export const precoComFator = (base: number, fator: number): number | null => {
  if (!(base > 0) || !(fator > 0)) return null;
  const centavos = Math.round(base * 100);
  const centesimos = Math.round(fator * 100);
  // custo × fator em décimos de milésimo (exato), arredondado para centavos como o round(…, 2) do Postgres
  const bruto = Math.floor((centavos * centesimos + 50) / 100);
  // ceil(v - 0,90) + 0,90
  return (Math.ceil((bruto - 90) / 100) * 100 + 90) / 100;
};

/** 1.8 → "1,80" */
export const mostrarFator = (fator: number): string => fator.toFixed(2).replace('.', ',');

export const margensPeloSupabase = (supabase: SupabaseClient) => ({
  async listar(): Promise<FatorDaMarca[]> {
    const { data, error } = await supabase
      .from('margens_por_marca')
      .select('marca, variante, fator, atualizado_em, origem')
      .order('marca')
      .order('variante');
    if (error) throw error;
    return (data ?? []).map((m) => ({ ...m, fator: Number(m.fator) })) as FatorDaMarca[];
  },
  async apelidos(): Promise<Apelido[]> {
    const { data, error } = await supabase.from('apelidos_de_marca').select('apelido, marca').order('apelido');
    if (error) throw error;
    return (data ?? []) as Apelido[];
  },
  async semMargem(): Promise<MarcaSemMargem[]> {
    const { data, error } = await supabase.rpc('marcas_sem_margem');
    if (error) throw error;
    return ((data ?? []) as { marca: string; vezes: number }[]).map((m) => ({ marca: m.marca, vezes: Number(m.vezes) }));
  },
  async salvar(marca: string, variante: string, fator: number): Promise<void> {
    const { error } = await supabase.rpc('salvar_fator', { marca, variante, fator });
    if (error) throw error;
  },
  async apontarApelido(marcaDoB2b: string, marca: string): Promise<void> {
    const { error } = await supabase.rpc('apontar_apelido', { marca_do_b2b: marcaDoB2b, marca });
    if (error) throw error;
  },
  async removerApelido(apelido: string): Promise<void> {
    const { error } = await supabase.from('apelidos_de_marca').delete().eq('apelido', apelido);
    if (error) throw error;
  },
  /** A última atualização pela planilha, ou nulo se nunca houve. */
  async ultimaAtualizacao(): Promise<AtualizacaoDeMargens | null> {
    const { data, error } = await supabase
      .from('atualizacoes_de_margens')
      .select('quando, por_nome, planilha, gravados, mudaram, novos')
      .order('quando', { ascending: false })
      .limit(1);
    if (error) throw error;
    return ((data ?? [])[0] as AtualizacaoDeMargens | undefined) ?? null;
  },
  /** Grava a planilha inteira de uma vez: ou entram todos os fatores, ou nenhum. */
  async gravarPlanilha(
    planilha: string,
    fatores: { marca: string; variante: string; fator: number }[]
  ): Promise<{ gravados: number; mudaram: number; novos: number }> {
    const { data, error } = await supabase.rpc('atualizar_margens_pela_planilha', { planilha, fatores });
    if (error) throw error;
    const r = ((data ?? []) as { gravados: number; mudaram: number; novos: number }[])[0];
    return { gravados: Number(r?.gravados ?? 0), mudaram: Number(r?.mudaram ?? 0), novos: Number(r?.novos ?? 0) };
  },
});
