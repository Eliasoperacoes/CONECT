/**
 * A ESCALA DO MÊS que a aba "Escala de folgas" mostra (Elias, 21/12/2026).
 * O que cada dia é sai da mesma consulta da apuração; aqui se confere a
 * leitura que a tela faz dela. Dados INVENTADOS.
 */
import { test, expect, beforeEach, describe } from 'bun:test';
import { registrarEscala } from './escalaVigente';
import { montarEscalaDoMes, diasDaEscalaNoMes, aplicarNoRascunho, type MarcaDoDia, type FeriadoDaLoja } from './escalaDoMes';
import type { CodigoDaEscala, DiaDaEscala } from './escala';

const pessoa = (id: string, loja: string) =>
  ({ id, nome: id, login: id, cargo: 'Balconista', setor: 'Balcão', loja, nivel: 1, turno: 'A', ativo: true }) as any;

const ANA = pessoa('ana', 'Pirassununga'); // faz rodízio
const BIA = pessoa('bia', 'Pirassununga'); // não faz rodízio
const CAIO = pessoa('caio', 'Pirassununga'); // não faz rodízio, horário de 8h30
const DORA = pessoa('dora', 'Descalvado'); // 5x2: loja sem rodízio
const EVA = pessoa('eva', 'Pirassununga'); // fora da escala

const HORARIO = { entrada: '07:30', saida: '17:30', intervaloSaida: '12:36', intervaloRetorno: '14:12' }; // 8h24
const HORARIO_8H30 = { entrada: '08:00', saida: '18:00', intervaloSaida: '11:00', intervaloRetorno: '12:30' }; // 8h30

const semana = (quem: string, segunda: string, codigos: CodigoDaEscala[]): DiaDaEscala[] =>
  codigos.map((codigo, i) => {
    const [a, m, d] = segunda.split('-').map(Number);
    return { colaboradorId: quem, dia: new Date(Date.UTC(a, m - 1, d + i)).toISOString().slice(0, 10), codigo };
  });
const T = 'trabalha' as const, F = 'folga' as const, M = 'meio_periodo' as const;

let feriados: Record<string, number> = {};
const feriado: FeriadoDaLoja = (dia) =>
  dia in feriados ? ({ data: dia, nome: 'Feriado', minutosPrevistos: feriados[dia] } as any) : undefined;

const EQUIPE = [ANA, BIA, CAIO, DORA, EVA];
const janeiro = () => montarEscalaDoMes(EQUIPE, 2027, 0, feriado);
const marcas = (id: string, de: string, ate: string): MarcaDoDia[] =>
  janeiro().pessoas.find((p) => p.colaborador.id === id)!.dias.filter((d) => d.dia >= de && d.dia <= ate).map((d) => d.marca);

beforeEach(() => {
  feriados = {};
  registrarEscala(
    [
      { colaboradorId: 'ana', fazRodizio: true, horario: HORARIO },
      { colaboradorId: 'bia', fazRodizio: false, horario: HORARIO },
      { colaboradorId: 'caio', fazRodizio: false, horario: HORARIO_8H30 },
      { colaboradorId: 'dora', fazRodizio: false, horario: HORARIO },
    ],
    [
      // Ana: semana de 04/01 com sábado (folga na segunda); de 11/01 sem sábado
      ...semana('ana', '2027-01-04', [F, T, T, T, T, T]),
      ...semana('ana', '2027-01-11', [T, T, T, T, T, F]),
      // Bia: folga na quarta 06/01 e 8h às 12h na sexta 08/01; o resto é o padrão
      { colaboradorId: 'bia', dia: '2027-01-06', codigo: F },
      { colaboradorId: 'bia', dia: '2027-01-08', codigo: M },
    ]
  );
});

describe('o mês', () => {
  test('segunda a sábado: o domingo não é dia de escala', () => {
    const dias = diasDaEscalaNoMes(2027, 0);
    expect(dias.length).toBe(26); // 31 dias menos 5 domingos
    expect(dias).not.toContain('2027-01-03');
    expect(dias[0]).toBe('2027-01-01');
    expect(dias.at(-1)).toBe('2027-01-30');
  });
});

describe('quem faz rodízio', () => {
  test('semana com sábado: folga no dia útil, 9h nos outros e o sábado trabalhado', () => {
    expect(marcas('ana', '2027-01-04', '2027-01-09')).toEqual(['folga', 'trabalha_9h', 'trabalha_9h', 'trabalha_9h', 'trabalha_9h', 'sabado']);
  });

  test('semana sem sábado: dia útil normal e sábado de folga', () => {
    expect(marcas('ana', '2027-01-11', '2027-01-16')).toEqual(['trabalha', 'trabalha', 'trabalha', 'trabalha', 'trabalha', 'folga']);
  });

  test('dia sem planilha importada aparece como tal, e o mês avisa', () => {
    expect(marcas('ana', '2027-01-18', '2027-01-18')).toEqual(['sem_planilha']);
    expect(janeiro().faltaPlanilha).toBe(true);
  });

  test('conta os sábados trabalhados no mês', () => {
    expect(janeiro().pessoas.find((p) => p.colaborador.id === 'ana')!.sabadosTrabalhados).toBe(1);
  });
});

describe('quem não faz rodízio, numa loja do rodízio', () => {
  test('sem linha na planilha vale o padrão: segunda a sexta, sábado de folga', () => {
    expect(marcas('bia', '2027-01-11', '2027-01-16')).toEqual(['trabalha', 'trabalha', 'trabalha', 'trabalha', 'trabalha', 'folga']);
  });

  test('folga em dia útil desconta do banco; 8h às 12h em dia útil é meio período', () => {
    expect(marcas('bia', '2027-01-06', '2027-01-06')).toEqual(['folga_banco']);
    expect(marcas('bia', '2027-01-08', '2027-01-08')).toEqual(['meio_periodo']);
  });

  test('horário de 8h30 o ano inteiro não vira "dia de 9h"', () => {
    expect(marcas('caio', '2027-01-04', '2027-01-08')).toEqual(['trabalha', 'trabalha', 'trabalha', 'trabalha', 'trabalha']);
  });

  test('o 14/12/2026 (almoço ainda de 1h30, 8h30) não vira "dia de 9h"', () => {
    const dezembro = montarEscalaDoMes(EQUIPE, 2026, 11, feriado);
    const dias = dezembro.pessoas.find((p) => p.colaborador.id === 'bia')!.dias.filter((d) => d.dia === '2026-12-14' || d.dia === '2026-12-15');
    expect(dias.map((d) => [d.marca, d.previstoMinutos])).toEqual([['trabalha', 510], ['trabalha', 504]]);
  });
});

describe('o feriado', () => {
  test('loja fechada vence a escala; meio expediente não', () => {
    feriados = { '2027-01-05': 0, '2027-01-12': 240 };
    expect(marcas('ana', '2027-01-05', '2027-01-05')).toEqual(['feriado']);
    expect(marcas('ana', '2027-01-12', '2027-01-12')).toEqual(['trabalha']);
  });
});

describe('quem aparece', () => {
  test('só quem está na escala de uma loja do rodízio', () => {
    const ids = janeiro().pessoas.map((p) => p.colaborador.id);
    expect(ids).toContain('ana');
    expect(ids).toContain('bia');
    expect(ids).not.toContain('dora'); // Descalvado: 5x2, sem sábado
    expect(ids).not.toContain('eva'); // fora da escala
    expect(janeiro().lojas).toEqual(['Pirassununga']);
  });

  test('quem faz rodízio vem antes, mesmo depois no alfabeto', () => {
    const ZECA = pessoa('zeca', 'Pirassununga');
    registrarEscala(
      [
        { colaboradorId: 'bia', fazRodizio: false, horario: HORARIO },
        { colaboradorId: 'zeca', fazRodizio: true, horario: HORARIO },
      ],
      semana('zeca', '2027-01-04', [F, T, T, T, T, T])
    );
    const ids = montarEscalaDoMes([BIA, ZECA], 2027, 0, feriado).pessoas.map((p) => p.colaborador.id);
    expect(ids).toEqual(['zeca', 'bia']);
  });

  test('equipe sem ninguém do rodízio não mostra escala nenhuma', () => {
    expect(montarEscalaDoMes([BIA, DORA], 2027, 0, feriado).pessoas).toEqual([]);
  });

  test('quantos trabalham em cada dia', () => {
    const m = janeiro();
    // Sábado 09/01: só a Ana (Bia e Caio folgam pelo padrão)
    expect(m.trabalhamNoDia['2027-01-09']).toBe(1);
    // Segunda 04/01: a Ana folga; Bia e Caio trabalham
    expect(m.trabalhamNoDia['2027-01-04']).toBe(2);
    // Quarta 06/01: Bia folga; Ana (9h) e Caio trabalham
    expect(m.trabalhamNoDia['2027-01-06']).toBe(2);
  });
});

describe('o rascunho da tela', () => {
  test('marcar o sábado da Ana já mostra a semana de 9h, antes de salvar', () => {
    const rascunho = new Map([
      ['ana|2027-01-16', 'trabalha' as const],
      ['ana|2027-01-11', 'folga' as const],
    ]);
    const m = montarEscalaDoMes(EQUIPE, 2027, 0, feriado, rascunho);
    const semana = m.pessoas.find((p) => p.colaborador.id === 'ana')!.dias.filter((d) => d.dia >= '2027-01-11' && d.dia <= '2027-01-16');
    expect(semana.map((d) => d.marca)).toEqual(['folga', 'trabalha_9h', 'trabalha_9h', 'trabalha_9h', 'trabalha_9h', 'sabado']);
    expect(semana.map((d) => !!d.alterado)).toEqual([true, false, false, false, false, true]);
    // O banco não mudou: sem o rascunho, a semana é a de antes
    expect(marcas('ana', '2027-01-16', '2027-01-16')).toEqual(['folga']);
  });

  test('nulo devolve o dia ao padrão', () => {
    const m = montarEscalaDoMes(EQUIPE, 2027, 0, feriado, new Map([['bia|2027-01-06', null]]));
    expect(m.pessoas.find((p) => p.colaborador.id === 'bia')!.dias.find((d) => d.dia === '2027-01-06')!.marca).toBe('trabalha');
  });
});

describe('vários dias de uma vez', () => {
  test('aplica o mesmo código a todos, por cima do que já estava no rascunho', () => {
    const antes = new Map([['ana|2027-01-12', 'trabalha' as const]]);
    const r = aplicarNoRascunho(antes, ['ana|2027-01-12', 'ana|2027-01-13', 'bia|2027-01-13'], 'folga', () => false);
    expect([...r.rascunho]).toEqual([
      ['ana|2027-01-12', 'folga'],
      ['ana|2027-01-13', 'folga'],
      ['bia|2027-01-13', 'folga'],
    ]);
    expect([r.aplicados, r.pulados]).toEqual([3, 0]);
    expect(antes.get('ana|2027-01-12')).toBe('trabalha'); // o rascunho de antes não muda por baixo
  });

  test('"padrão" pula quem faz rodízio', () => {
    const r = aplicarNoRascunho(new Map(), ['ana|2027-01-13', 'bia|2027-01-13'], null, (id) => id === 'ana');
    expect([...r.rascunho]).toEqual([['bia|2027-01-13', null]]);
    expect([r.aplicados, r.pulados]).toEqual([1, 1]);
  });
});
