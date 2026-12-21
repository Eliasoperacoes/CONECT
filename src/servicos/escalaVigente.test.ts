/**
 * OS PERÍODOS DA ESCALA (Elias, 21/12/2026: a escala se edita "só de hoje
 * em diante"). Trocar horário, sair ou entrar cria um período a partir do
 * dia; o dia de antes continua lido pelo período em que caiu. Dados INVENTADOS.
 */
import { test, expect, describe, beforeEach } from 'bun:test';
import { registrarEscala, estaNaEscala, pessoaNaEscalaDe, jornadaDaEscalaDe, abonoDaSemanaDe, periodosNaEscalaDe } from './escalaVigente';
import { turnoDe } from '../tipos';
import { paraPessoaNaEscala } from './linhasDoBanco';

const ANTIGO = { entrada: '07:30', saida: '17:30', intervaloSaida: '12:36', intervaloRetorno: '14:12' };
const NOVO = { entrada: '08:00', saida: '18:00', intervaloSaida: '11:00', intervaloRetorno: '12:36' };

beforeEach(() => registrarEscala([], []));

describe('troca de horário a partir de um dia', () => {
  beforeEach(() =>
    registrarEscala(
      [
        // Fora de ordem de propósito: o registro ordena pelo início
        { colaboradorId: 'bia', fazRodizio: false, horario: NOVO, desde: '2027-01-11' },
        { colaboradorId: 'bia', fazRodizio: false, horario: ANTIGO },
      ],
      []
    )
  );

  test('o dia de antes segue o horário antigo; do dia da troca em diante, o novo', () => {
    expect(turnoDe({ id: 'bia', turno: 'A' }, '2027-01-08')).toMatchObject({ entrada: '07:30' });
    expect(turnoDe({ id: 'bia', turno: 'A' }, '2027-01-11')).toMatchObject({ entrada: '08:00' });
    expect(pessoaNaEscalaDe('bia', '2027-01-10')!.horario).toEqual(ANTIGO);
    expect(pessoaNaEscalaDe('bia', '2027-01-11')!.horario).toEqual(NOVO);
  });

  test('a tela que edita vê os dois períodos, do mais antigo ao mais novo', () => {
    expect(periodosNaEscalaDe('bia').map((p) => p.desde ?? 'importação')).toEqual(['importação', '2027-01-11']);
  });
});

describe('saída da escala', () => {
  beforeEach(() =>
    registrarEscala(
      [
        { colaboradorId: 'bia', fazRodizio: false, horario: ANTIGO },
        { colaboradorId: 'bia', fazRodizio: false, horario: ANTIGO, desde: '2027-01-11', fora: true },
      ],
      // Um dia que sobrou depois da saída não a põe de volta
      [{ colaboradorId: 'bia', dia: '2027-01-12', codigo: 'trabalha' }]
    )
  );

  test('até a véspera está na escala; dali em diante, volta ao turno da ficha', () => {
    expect(estaNaEscala('bia', '2027-01-08')).toBe(true);
    expect(estaNaEscala('bia', '2027-01-11')).toBe(false);
    expect(estaNaEscala('bia', '2027-01-12')).toBe(false);
    expect(pessoaNaEscalaDe('bia', '2027-01-12')).toBeNull();
    expect(jornadaDaEscalaDe('bia', '2027-01-12')).toBeNull();
    expect(turnoDe({ id: 'bia', turno: 'A' }, '2027-01-12').chave).toBe('A');
  });
});

describe('entrada no meio da semana', () => {
  beforeEach(() =>
    registrarEscala(
      [{ colaboradorId: 'caio', fazRodizio: true, horario: ANTIGO, desde: '2027-01-06' }],
      ['06', '07', '08'].map((d) => ({ colaboradorId: 'caio', dia: `2027-01-${d}`, codigo: 'trabalha' as const }))
    )
  );

  test('antes do primeiro dia não está na escala', () => {
    expect(estaNaEscala('caio', '2027-01-05')).toBe(false);
    expect(estaNaEscala('caio', '2027-01-06')).toBe(true);
  });

  test('a semana em que entrou tem abono pelo período novo', () => {
    // Três dias úteis de 8h24 contados, três trabalhados: nada a abonar
    expect(abonoDaSemanaDe('caio', '2027-01-04')).toBe(0);
    expect(abonoDaSemanaDe('caio', '2026-12-28')).toBeNull();
  });
});

test('do banco: o início e a saída chegam ao período', () => {
  const linha = { colaborador_id: 'bia', faz_rodizio: false, entrada: '08:00', saida: '18:00', intervalo_saida: null, intervalo_retorno: null };
  expect(paraPessoaNaEscala({ ...linha, desde: '2027-01-11T00:00:00', fora: true })).toMatchObject({ desde: '2027-01-11', fora: true });
  expect(paraPessoaNaEscala(linha)).not.toHaveProperty('desde');
  expect(paraPessoaNaEscala({ ...linha, fora: false })).not.toHaveProperty('fora');
});
