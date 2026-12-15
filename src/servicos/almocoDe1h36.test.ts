/**
 * O ALMOÇO DE 1H36 (Elias, 14/12/2026).
 *
 * Com o fim dos 10 minutos (01/12) o almoço ganhou 6 minutos: A e D voltam
 * às 14:06, B e C às 12:36. Entrada e saída não mudaram com ele; com a
 * meia hora a mais na saída (desde 14/12, `meiaHoraAMais.test.ts`) o dia
 * fecha 8h24. Vale desde 15/12/2026 — os dias de 01 a 14/12 continuam
 * contados com o almoço de 1h30, como foram vividos.
 *
 * O que se prende: a data de corte, o retorno esperado de cada lado dela,
 * e o sábado, que continua 4h.
 */
import { test, expect, beforeEach } from 'bun:test';
import {
  usarFonteDaApuracao,
  minutosEmBrasilia,
  jornadaDoDia,
  horariosEsperadosDoDia,
  cargaPrevistaEmMinutos,
} from './apuracaoDoDia';
import { ALMOCO_DE_1H36, turnoDe, minutosDoTurno } from '../tipos';

const pessoa = (turno: string) =>
  ({
    id: 'ana', nome: 'Ana', login: 'ana', cargo: 'Balconista', setor: 'Balcão', loja: 'Pirassununga',
    nivel: 1, turno, ativo: true, foto: '', presenca: 'disponivel', vistoPorUltimo: '', criadoEm: '',
  }) as any;

let ana = pessoa('A');
let batidas: any[] = [];

const dia = (data: string, horas: string[]) =>
  (['entrada', 'saida_almoco', 'retorno_almoco', 'saida'] as const).forEach((tipo, i) => {
    if (!horas[i]) return;
    const [h, m] = horas[i].split(':').map(Number);
    const utc = new Date(`${data}T00:00:00.000Z`);
    utc.setUTCHours(h + 3, m);
    batidas.push({ id: `${data}-${tipo}`, colaboradorId: 'ana', data, tipo, horario: utc.toISOString(), horaFormatada: horas[i] });
  });

const hora = (m: number | undefined) =>
  m === undefined ? undefined : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

beforeEach(() => {
  ana = pessoa('A');
  batidas = [];
  usarFonteDaApuracao({
    colaborador: (id) => (id === 'ana' ? ana : undefined),
    marcacoesDoDia: (id, data) => batidas.filter((b) => b.colaboradorId === id && b.data === data),
    situacaoDoDia: () => 'normal',
    feriadoEm: () => undefined,
    ajusteDoDia: () => null,
    batePonto: () => true,
    hoje: () => '2026-12-20',
    minutosDoHorario: minutosEmBrasilia,
    tolerancias: () => ({ porMarcacao: 5, diaria: 10 }),
  });
});

test('a data de corte é 15/12/2026', () => {
  expect(ALMOCO_DE_1H36).toBe('2026-12-15');
});

test('14/12 (segunda): almoço de 1h30, volta às 14:00 e o dia fecha 8h30', () => {
  dia('2026-12-14', ['07:30', '12:30', '14:00', '17:30']);
  const j = jornadaDoDia('ana', '2026-12-14');
  expect(j.minutosTrabalhados).toBe(510);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-14')).toBe(510);
  expect(j.saldoMinutos).toBe(0);
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-14')!.retorno_almoco)).toBe('14:00');
});

test('15/12 (terça): almoço de 1h36, volta às 14:06 e o dia fecha 8h24 em zero', () => {
  dia('2026-12-15', ['07:30', '12:30', '14:06', '17:30']);
  const j = jornadaDoDia('ana', '2026-12-15');
  expect(j.minutosTrabalhados).toBe(504);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-15')).toBe(504);
  expect(j.saldoMinutos).toBe(0);
  const esperado = horariosEsperadosDoDia(ana, '2026-12-15')!;
  expect(hora(esperado.retorno_almoco)).toBe('14:06');
  expect(hora(esperado.saida)).toBe('17:30');
});

test('15/12: quem ainda volta às 14:00 fez 6 minutos a mais — dentro da tolerância do dia', () => {
  dia('2026-12-15', ['07:30', '12:30', '14:00', '17:30']);
  const j = jornadaDoDia('ana', '2026-12-15');
  expect(j.minutosTrabalhados).toBe(510);
  expect(j.saldoMinutos).toBe(0);
});

test('os quatro turnos ganham os 6 minutos no almoço, e só nele', () => {
  const retorno = { A: ['14:00', '14:06'], B: ['12:30', '12:36'], C: ['12:30', '12:36'], D: ['14:00', '14:06'] };
  for (const [chave, [antes, depois]] of Object.entries(retorno)) {
    const t14 = turnoDe(pessoa(chave), '2026-12-14');
    const t15 = turnoDe(pessoa(chave), '2026-12-15');
    expect(t14.intervalo?.retorno).toBe(antes);
    expect(t15.intervalo?.retorno).toBe(depois);
    expect([t15.entrada, t15.intervalo?.saida, t15.saida]).toEqual([t14.entrada, t14.intervalo?.saida, t14.saida]);
    expect(minutosDoTurno(t14) - minutosDoTurno(t15)).toBe(6);
  }
});

test('o D que almoça às 11:00 volta às 12:36 desde 15/12 — o almoço livre também tem 1h36', () => {
  ana = pessoa('D');
  dia('2026-12-14', ['08:30', '11:00', '12:30', '18:30']);
  dia('2026-12-15', ['08:30', '11:00', '12:36', '18:30']);
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-14')!.retorno_almoco)).toBe('12:30');
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-15')!.retorno_almoco)).toBe('12:36');
  expect(jornadaDoDia('ana', '2026-12-15').minutosTrabalhados).toBe(504);
  expect(jornadaDoDia('ana', '2026-12-15').saldoMinutos).toBe(0);
});

test('O SÁBADO CONTINUA 4H dos dois lados da data', () => {
  // 12/12 é o último sábado do almoço de 1h30; 19/12, o primeiro do de 1h36.
  // O sábado do balcão é horário de loja, não a sobra da semana: se fosse
  // a sobra, a semana na regra nova e os dias úteis na velha dariam 3h30 em 12/12.
  expect(cargaPrevistaEmMinutos(ana, '2026-12-12')).toBe(240);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-19')).toBe(240);
});
