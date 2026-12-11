/**
 * CONFERÊNCIA DE CARTÕES — o que a tela Responsáveis arruma: os grupos por
 * loja, quem dá para incluir e a frase do registro.
 */
import { describe, expect, test } from 'bun:test';
import {
  agruparPorLoja,
  candidatosPara,
  editaResponsaveisDosCartoes,
  fraseDaMudanca,
  GRUPOS_DA_LISTA,
  LOJAS_DA_CONFERENCIA,
  TODAS_AS_LOJAS,
  type Responsavel,
} from './conferenciaCartoes';

const ficha = (id: string, nome: string, setor = 'Balcão', loja = 'Pirassununga', ativo = true) =>
  ({ id, nome, setor, loja, ativo }) as never;
const fichas = [
  ficha('z', 'Zeca Souza'),
  ficha('a', 'Ana Gonçalves', 'Caixas', 'Palmeiras'),
  ficha('m', 'Márcio Prado', 'Gerência', 'Palmeiras'),
  ficha('i', 'Ivo Inativo', 'Caixas', 'Descalvado', false),
];
const r = (colaboradorId: string, loja: string): Responsavel => ({ colaboradorId, loja: loja as never, incluidoEm: '2026-12-11T12:00:00Z' });

describe('as lojas da conferência', () => {
  test('as cinco com caixa, na ordem do cadastro, e "Todas as lojas" no fim', () => {
    expect(LOJAS_DA_CONFERENCIA).toEqual(['Pirassununga', 'Porto Ferreira', 'Palmeiras', 'Descalvado', 'Santa Rita']);
    expect(GRUPOS_DA_LISTA.at(-1)).toBe(TODAS_AS_LOJAS);
  });
});

describe('quem edita a lista', () => {
  test('Diretoria, TI e RH, pelo setor — o nível não conta', () => {
    expect(editaResponsaveisDosCartoes({ setor: 'RH' })).toBe(true);
    expect(editaResponsaveisDosCartoes({ setor: 'TI' })).toBe(true);
    expect(editaResponsaveisDosCartoes({ setor: 'Diretoria' })).toBe(true);
    expect(editaResponsaveisDosCartoes({ setor: 'Gerência' })).toBe(false);
    expect(editaResponsaveisDosCartoes({ setor: 'Tesouraria' })).toBe(false);
  });
});

describe('os grupos da tela', () => {
  test('um grupo por loja, as pessoas por nome, e quem não está em lista nenhuma fica de fora', () => {
    const grupos = agruparPorLoja([r('z', 'Palmeiras'), r('a', 'Palmeiras'), r('m', TODAS_AS_LOJAS)], fichas);
    expect(grupos.map((g) => g.loja)).toEqual(GRUPOS_DA_LISTA);
    expect(grupos.find((g) => g.loja === 'Palmeiras')!.pessoas.map((p) => p.nome)).toEqual(['Ana Gonçalves', 'Zeca Souza']);
    expect(grupos.find((g) => g.loja === TODAS_AS_LOJAS)!.pessoas.map((p) => p.id)).toEqual(['m']);
    expect(grupos.find((g) => g.loja === 'Pirassununga')!.pessoas).toEqual([]);
  });

  test('a ficha inativa aparece marcada, e a que sumiu do cadastro aparece pelo id', () => {
    const grupos = agruparPorLoja([r('i', 'Descalvado'), r('sumiu', 'Descalvado')], fichas);
    const pessoas = grupos.find((g) => g.loja === 'Descalvado')!.pessoas;
    expect(pessoas.find((p) => p.id === 'i')!.ativo).toBe(false);
    expect(pessoas.find((p) => p.id === 'sumiu')).toMatchObject({ nome: 'sumiu', ativo: false });
  });
});

describe('quem dá para incluir', () => {
  test('as fichas ativas que ainda não estão no grupo', () => {
    expect(candidatosPara('Palmeiras', '', [r('a', 'Palmeiras')], fichas).map((c) => c.id)).toEqual(['m', 'z']);
  });
  test('a busca acha pelo nome sem acento, pelo setor e pela loja', () => {
    expect(candidatosPara('Palmeiras', 'goncalves', [], fichas).map((c) => c.id)).toEqual(['a']);
    expect(candidatosPara('Palmeiras', 'gerência', [], fichas).map((c) => c.id)).toEqual(['m']);
    expect(candidatosPara('Palmeiras', 'pirassununga', [], fichas).map((c) => c.id)).toEqual(['z']);
  });
  test('estar em outra loja não impede incluir nesta', () => {
    expect(candidatosPara('Santa Rita', 'zeca', [r('z', 'Palmeiras')], fichas).map((c) => c.id)).toEqual(['z']);
  });
});

describe('a frase do registro', () => {
  test('quem fez, o quê, com quem e onde', () => {
    expect(
      fraseDaMudanca({ quando: '', porNome: 'Rita RH', acao: 'incluiu', colaboradorNome: 'Ana Gonçalves', loja: 'Palmeiras' })
    ).toBe('Rita RH incluiu Ana Gonçalves em Palmeiras');
    expect(
      fraseDaMudanca({ quando: '', porNome: 'Rita RH', acao: 'retirou', colaboradorNome: 'Ana Gonçalves', loja: TODAS_AS_LOJAS })
    ).toBe('Rita RH retirou Ana Gonçalves de Todas as lojas');
  });
});
