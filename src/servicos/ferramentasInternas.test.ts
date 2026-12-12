/**
 * A SEÇÃO FERRAMENTAS: um bloco por sistema (o cotador é um só — Elias,
 * 21/10/2026), e dentro dele só as partes que a pessoa pode usar; bloco sem
 * parte não aparece, e sem bloco não há seção.
 */
import { test, expect } from 'bun:test';
import { ferramentasDe, FERRAMENTAS_INTERNAS } from './ferramentasInternas';
import { FERRAMENTAS } from './ferramentas';
import { telasQueVejo, type ContextoDoAcesso } from './telasPorAssunto';
import type { Colaborador } from '../tipos';

const pessoa = (setor: string, nivel: number) => ({ id: 'x', nome: 'X', setor, nivel, loja: 'Pirassununga' }) as unknown as Colaborador;
const tudoLigado = () => true;
/** "bloco: partes" de cada bloco que a pessoa vê */
const vê = (setor: string, nivel: number, pode: (c: string) => boolean = tudoLigado) =>
  ferramentasDe(pessoa(setor, nivel), pode).map((f) => `${f.id}: ${f.partes.map((p) => p.id).join(', ')}`);

test('o cotador é UM bloco só, com as partes de cada pessoa dentro', () => {
  expect(FERRAMENTAS_INTERNAS.map((f) => f.id)).toEqual(['cotador', 'cartoes']);
  expect(vê('Balcão', 1)).toEqual(['cotador: cotar, encomendas, historico']);
  expect(vê('Callcenter', 1)).toEqual(['cotador: cotar, encomendas, historico']);
  expect(vê('Gerência', 3)).toEqual(['cotador: cotar, encomendas, historico, relatorios, margens']);
  // Compras não cota, mas cuida do frete (Elias, 21/10/2026) e atualiza as
  // margens pela Tabela de Markups (Elias, 09/12/2026)
  expect(vê('Compras', 2)).toEqual(['cotador: painel, solicitacoes, pedidos, historico, relatorios, fretes, margens']);
  // O Callcenter vê custo, mas não mexe nas margens
  expect(vê('Callcenter', 2)).toEqual(['cotador: cotar, encomendas, historico']);
  expect(vê('TI', 5)).toEqual([
    'cotador: painel, cotar, encomendas, solicitacoes, pedidos, historico, relatorios, fretes, margens',
    'cartoes: responsaveis',
  ]);
  // Sem parte nenhuma, o bloco nem aparece
  expect(vê('Estoque', 1)).toEqual([]);
});

test('a conferência de cartões: a lista de responsáveis só para Diretoria, TI e RH, pelo setor', () => {
  // Quem edita a lista é o setor (a dupla, 11/12/2026), não o nível
  expect(vê('RH', 2)).toContain('cartoes: responsaveis');
  expect(vê('Diretoria', 4)).toContain('cartoes: responsaveis');
  expect(vê('Gerência', 3).some((b) => b.startsWith('cartoes'))).toBe(false);
  expect(vê('Tesouraria', 1)).toEqual([]);
  // A porta do catálogo fecha a ferramenta inteira
  expect(vê('RH', 2, (c) => c !== 'conferencia_cartoes').some((b) => b.startsWith('cartoes'))).toBe(false);
});

test('a conferência de cartões: quem está na lista de responsáveis vê as divergências e sobe os extratos, seja de que setor for', () => {
  const comLista = (
    setor: string,
    nivel: number,
    confereCartoes: boolean,
    pode: (c: string) => boolean = tudoLigado,
    confereTodasAsLojas = false
  ) =>
    ferramentasDe({ ...pessoa(setor, nivel), confereCartoes, confereTodasAsLojas }, pode)
      .filter((f) => f.id === 'cartoes')
      .map((f) => f.partes.map((p) => p.id).join(', '));
  // A Caixa da loja não edita a lista, mas confere: divergências e extratos, e só eles
  expect(comLista('Caixas', 1, true)).toEqual(['divergencias, extratos']);
  expect(comLista('Caixas', 1, false)).toEqual([]);
  // O RH edita a lista; o resto, só se também estiver nela
  expect(comLista('RH', 2, false)).toEqual(['responsaveis']);
  expect(comLista('RH', 2, true)).toEqual(['divergencias, extratos, responsaveis']);
  // As maquininhas, só quem confere "Todas as lojas" (o financeiro)
  expect(comLista('Tesouraria', 1, true, tudoLigado, true)).toEqual(['divergencias, extratos, maquininhas']);
  // O nível não abre nada: o Gerente fora da lista não vê a ferramenta
  expect(comLista('Gerência', 3, false)).toEqual([]);
  // E a porta do catálogo fecha também para quem confere
  expect(comLista('Caixas', 1, true, (c) => c !== 'conferencia_cartoes')).toEqual([]);
  // No computador, conferir cartões basta para a seção Ferramentas existir
  const ctx: ContextoDoAcesso = { pode: tudoLigado, temEquipe: false, batePonto: true };
  expect(telasQueVejo(pessoa('Estoque', 1), { ...ctx, confereCartoes: true }).has('ferramentas')).toBe(true);
  expect(telasQueVejo(pessoa('Estoque', 1), ctx).has('ferramentas')).toBe(false);
});

test('desligar a permissão no catálogo tira a parte, mesmo do gerente', () => {
  expect(vê('Gerência', 3, (c) => c !== 'margens_cotador')).toEqual(['cotador: cotar, encomendas, historico, relatorios']);
  expect(vê('Gerência', 3, (c) => c !== 'cotar_b2b')).toEqual(['cotador: encomendas, historico, relatorios, margens']);
});

test('a seção existe só para quem tem algum bloco (computador)', () => {
  const ctx: ContextoDoAcesso = { pode: tudoLigado, temEquipe: false, batePonto: true };
  expect(telasQueVejo(pessoa('Balcão', 1), ctx).has('ferramentas')).toBe(true);
  expect(telasQueVejo(pessoa('Estoque', 1), ctx).has('ferramentas')).toBe(false);
});

test('toda parte tem a chave no catálogo de permissões (senão nunca apareceria)', () => {
  const chaves = new Set(FERRAMENTAS.map((f) => f.chave));
  const semChave = FERRAMENTAS_INTERNAS.flatMap((f) => f.partes).filter((p) => !chaves.has(p.chave));
  expect(semChave.map((p) => p.id)).toEqual([]);
});

test('o lugar lembrado só abre o que a pessoa alcança', async () => {
  const { lugarParaAbrir, escreverLugar } = await import('./ferramentasInternas');
  const doGerente = ferramentasDe(pessoa('Gerência', 3), tudoLigado);
  expect(lugarParaAbrir(doGerente, ['cotador', 'margens'])).toEqual({ ferramenta: 'cotador', parte: 'margens' });
  // Aba que ele não tem (fretes é de Compras): abre a primeira dele
  expect(lugarParaAbrir(doGerente, ['cotador', 'fretes'])).toEqual({ ferramenta: 'cotador', parte: 'cotar' });
  // Lixo no endereço: a grade
  expect(lugarParaAbrir(doGerente, ['nada'])).toBeNull();
  expect(lugarParaAbrir(doGerente, [])).toBeNull();
  // A Bia, com o endereço das margens colado, não chega às margens
  expect(lugarParaAbrir(ferramentasDe(pessoa('Balcão', 1), tudoLigado), ['cotador', 'margens'])).toEqual({ ferramenta: 'cotador', parte: 'cotar' });
  expect(escreverLugar({ ferramenta: 'cotador', parte: 'fretes' })).toBe('cotador/fretes');
});
