/**
 * A MEIA HORA A MAIS NA CARGA DIÁRIA (Elias, 15/12/2026).
 *
 * Desde 14/12/2026 A, B, C e D saem 30 minutos mais tarde, com a mesma
 * entrada. O sistema ainda media 14/12 contra a saída antiga, e quem saiu
 * no horário novo apareceu com +30 a +37 de hora extra.
 *
 * O que se prende: a data de corte; o mesmo dia batido no horário novo
 * fechando zero em 14/12 e virando hora extra em 13/12; a saída de cada
 * turno; e o sábado, que não muda.
 */
import { test, expect, beforeEach } from 'bun:test';
import {
  usarFonteDaApuracao,
  minutosEmBrasilia,
  jornadaDoDia,
  horariosEsperadosDoDia,
  cargaPrevistaEmMinutos,
} from './apuracaoDoDia';
import { MEIA_HORA_A_MAIS, turnoDe } from '../tipos';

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

test('a data de corte é 14/12/2026', () => {
  expect(MEIA_HORA_A_MAIS).toBe('2026-12-14');
});

test('14/12: o A que saiu às 17:34 fecha em zero — não é hora extra', () => {
  dia('2026-12-14', ['07:30', '12:30', '14:00', '17:34']);
  const j = jornadaDoDia('ana', '2026-12-14');
  expect(j.minutosTrabalhados).toBe(514);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-14')).toBe(510);
  expect(j.saldoMinutos).toBe(0);
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-14')!.saida)).toBe('17:30');
});

test('13/12 e antes: a saída continua a de antes, e as mesmas batidas são hora extra', () => {
  // 11/12 é sexta
  dia('2026-12-11', ['07:30', '12:30', '14:00', '17:34']);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-11')).toBe(480);
  expect(jornadaDoDia('ana', '2026-12-11').saldoMinutos).toBe(34);
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-11')!.saida)).toBe('17:00');
});

test('cada turno sai meia hora mais tarde desde 14/12, com a mesma entrada', () => {
  const saidas = { A: ['17:00', '17:30'], B: ['18:00', '18:30'], C: ['17:30', '18:00'], D: ['18:00', '18:30'] };
  for (const [chave, [antes, depois]] of Object.entries(saidas)) {
    const t13 = turnoDe(pessoa(chave), '2026-12-13');
    const t14 = turnoDe(pessoa(chave), '2026-12-14');
    expect({ chave, saida: t13.saida }).toEqual({ chave, saida: antes });
    expect({ chave, saida: t14.saida }).toEqual({ chave, saida: depois });
    expect(t14.entrada).toBe(t13.entrada);
    expect(turnoDe(pessoa(chave)).saida).toBe(depois);
  }
});

test('o sábado continua 4h', () => {
  // 12/12 é o último sábado antes da meia hora; 19/12, o primeiro depois
  expect(cargaPrevistaEmMinutos(ana, '2026-12-12')).toBe(240);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-19')).toBe(240);
});
