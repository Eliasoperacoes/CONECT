/**
 * GERAR O MÊS DA ESCALA (Elias, 21/12/2026): a turma de cada sábado tem o
 * tamanho das últimas semanas; entra quem está há mais tempo sem sábado;
 * quem faz o sábado folga no dia em que costuma. Dados INVENTADOS.
 *
 * O histórico: fevereiro de 2027, seis pessoas do balcão, duas por sábado.
 *   06/02: a, b   13/02: c, d   20/02: e, f   27/02: a, b
 * Todos folgam na segunda da semana do sábado; a f, na quarta.
 */
import { test, expect, describe } from 'bun:test';
import { proporMes, type PessoaParaGerar } from './gerarEscala';
import type { CodigoDaEscala, DiaDaEscala } from './escala';

const pessoa = (id: string, setor = 'Balcão', fazRodizio = true): PessoaParaGerar => ({ colaboradorId: id, loja: 'Pirassununga', setor, fazRodizio });
const BALCAO = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => pessoa(id));

const somar = (dia: string, n: number) => {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Uma semana de segunda a sábado: quem faz o sábado e em que dia (0 = segunda) folga. */
const semana = (segunda: string, turma: Record<string, number>, ids = ['a', 'b', 'c', 'd', 'e', 'f']): DiaDaEscala[] =>
  ids.flatMap((id) =>
    [0, 1, 2, 3, 4, 5].map((i) => {
      const dia = somar(segunda, i);
      const naTurma = id in turma;
      const codigo: CodigoDaEscala = i === 5 ? (naTurma ? 'trabalha' : 'folga') : naTurma && turma[id] === i ? 'folga' : 'trabalha';
      return { colaboradorId: id, dia, codigo };
    })
  );

const FEVEREIRO = [
  ...semana('2027-02-01', { a: 0, b: 0 }),
  ...semana('2027-02-08', { c: 0, d: 0 }),
  ...semana('2027-02-15', { e: 0, f: 2 }),
  ...semana('2027-02-22', { a: 0, b: 0 }),
];

const gerar = (extra: Partial<Parameters<typeof proporMes>[0]> = {}) =>
  proporMes({ pessoas: BALCAO, existentes: FEVEREIRO, ano: 2027, mes: 2, aPartirDe: '2027-01-01', ...extra });

const codigoEm = (dias: DiaDaEscala[], id: string, dia: string) => dias.find((d) => d.colaboradorId === id && d.dia === dia)?.codigo;
const turmaDo = (dias: DiaDaEscala[], sabado: string) =>
  dias.filter((d) => d.dia === sabado && d.codigo === 'trabalha').map((d) => d.colaboradorId).sort();

describe('a turma do sábado', () => {
  test('tem o tamanho das últimas semanas e entra quem está há mais tempo sem sábado', () => {
    const marco = gerar();
    expect(turmaDo(marco, '2027-03-06')).toEqual(['c', 'd']); // último sábado: 13/02
    expect(turmaDo(marco, '2027-03-13')).toEqual(['e', 'f']); // 20/02
    expect(turmaDo(marco, '2027-03-20')).toEqual(['a', 'b']); // 27/02
    expect(turmaDo(marco, '2027-03-27')).toEqual(['c', 'd']);
  });

  test('o id com "|" não confunde a conta', () => {
    const comBarra = (id: string) => `loja|${id}`;
    const marco = proporMes({
      pessoas: BALCAO.map((p) => ({ ...p, colaboradorId: comBarra(p.colaboradorId) })),
      existentes: FEVEREIRO.map((d) => ({ ...d, colaboradorId: comBarra(d.colaboradorId) })),
      ano: 2027,
      mes: 2,
      aPartirDe: '2027-01-01',
    });
    expect(turmaDo(marco, '2027-03-06')).toEqual(['loja|c', 'loja|d']);
  });

  test('a semana que atravessa o fim do mês sai inteira', () => {
    const marco = gerar();
    expect(turmaDo(marco, '2027-04-03')).toEqual(['e', 'f']);
    expect(codigoEm(marco, 'a', '2027-04-01')).toBe('trabalha');
  });

  test('quem está de férias na semana não entra; a vez passa ao próximo', () => {
    const ferias: DiaDaEscala = { colaboradorId: 'a', dia: '2027-03-16', codigo: 'ferias' };
    const marco = gerar({ existentes: [...FEVEREIRO, ferias] });
    expect(turmaDo(marco, '2027-03-20')).toEqual(['b', 'c']);
    expect(codigoEm(marco, 'a', '2027-03-16')).toBeUndefined(); // o que existe não é tocado
    expect(codigoEm(marco, 'a', '2027-03-20')).toBe('folga');
  });

  test('sem histórico não inventa turma: todo sábado é folga', () => {
    const marco = gerar({ existentes: [] });
    expect(turmaDo(marco, '2027-03-06')).toEqual([]);
    expect(codigoEm(marco, 'a', '2027-03-06')).toBe('folga');
  });

  test('sábado de feriado não tem turma', () => {
    const marco = gerar({ ehFeriado: (dia) => dia === '2027-03-06' });
    expect(turmaDo(marco, '2027-03-06')).toEqual([]);
    // A vez não se perde: c e d entram no sábado seguinte
    expect(turmaDo(marco, '2027-03-13')).toEqual(['c', 'd']);
  });

  test('cada setor tem a sua turma', () => {
    const CAIXA = ['x', 'y'].map((id) => pessoa(id, 'Caixa'));
    const existentes = [...FEVEREIRO, ...['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22'].flatMap((s, i) => semana(s, i % 2 ? { y: 0 } : { x: 0 }, ['x', 'y']))];
    const marco = proporMes({ pessoas: [...BALCAO, ...CAIXA], existentes, ano: 2027, mes: 2, aPartirDe: '2027-01-01' });
    expect(turmaDo(marco, '2027-03-06')).toEqual(['c', 'd', 'x']);
  });
});

describe('a folga da semana com sábado', () => {
  test('quem faz o sábado folga um dia útil, no dia em que costuma; quem não faz trabalha a semana', () => {
    const marco = gerar();
    const semanaDe = (id: string, segunda: string) => [0, 1, 2, 3, 4, 5].map((i) => codigoEm(marco, id, somar(segunda, i)));
    expect(semanaDe('c', '2027-03-01')).toEqual(['folga', 'trabalha', 'trabalha', 'trabalha', 'trabalha', 'trabalha']);
    expect(semanaDe('f', '2027-03-08')).toEqual(['trabalha', 'trabalha', 'folga', 'trabalha', 'trabalha', 'trabalha']);
    expect(semanaDe('a', '2027-03-01')).toEqual(['trabalha', 'trabalha', 'trabalha', 'trabalha', 'trabalha', 'folga']);
  });

  test('a folga não cai em feriado: vai para o próximo dia útil livre', () => {
    const marco = gerar({ ehFeriado: (dia) => dia === '2027-03-01' });
    expect(codigoEm(marco, 'c', '2027-03-01')).toBe('trabalha');
    expect(codigoEm(marco, 'c', '2027-03-02')).toBe('folga');
  });
});

describe('o que não se gera', () => {
  test('mês que começa no domingo: a semana anterior é do mês passado', () => {
    // 01/08/2027 é domingo: a semana de 26 a 31/07 não é de agosto
    const agosto = gerar({ existentes: [], ano: 2027, mes: 7 });
    expect(agosto.length).toBeGreaterThan(0);
    expect(agosto.some((d) => d.dia < '2027-08-02')).toBe(false);
  });

  test('nada antes de hoje; nada de quem não faz rodízio; nada que já existe', () => {
    const existente: DiaDaEscala = { colaboradorId: 'c', dia: '2027-03-06', codigo: 'folga' };
    const marco = proporMes({
      pessoas: [...BALCAO, pessoa('z', 'Balcão', false)],
      existentes: [...FEVEREIRO, existente],
      ano: 2027,
      mes: 2,
      aPartirDe: '2027-03-03',
    });
    expect(marco.some((d) => d.dia < '2027-03-03')).toBe(false);
    expect(marco.some((d) => d.colaboradorId === 'z')).toBe(false);
    expect(codigoEm(marco, 'c', '2027-03-06')).toBeUndefined();
    // A c folga no sábado que já estava marcado: a turma fica com quem sobrou na fila
    expect(turmaDo(marco, '2027-03-06')).toEqual(['d', 'e']);
  });
});
