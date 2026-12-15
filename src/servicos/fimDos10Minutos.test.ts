/**
 * O FIM DOS 10 MINUTOS (Elias, 30/11/2026 — fim da escala 6x1).
 *
 * Até 30/11/2026 o turno integral fechava 8h10 no relógio, e os 10 minutos
 * juntavam a compensação que pagava a folga de um sábado. Desde 01/12: A
 * sai 17:00, B e D entram 08:30, C sai 17:30 — 8h no relógio —, ninguém
 * junta compensação e o saldo dela zera.
 *
 * O que se prende: as mesmas batidas valem uma coisa em 30/11 e outra em
 * 01/12; o dia de novembro continua contado como foi; e o saldo de
 * compensação não passa para dezembro.
 */
import { test, expect, beforeEach } from 'bun:test';
import {
  usarFonteDaApuracao,
  minutosEmBrasilia,
  jornadaDoDia,
  horariosEsperadosDoDia,
  cargaPrevistaEmMinutos,
} from './apuracaoDoDia';
import { saldoQueChegaAoMes } from './compensacaoDoSabado';
import { FIM_DOS_10_MINUTOS, turnoDe, compensacaoDoSabadoDe, minutosDeDiaUtilDe } from '../tipos';

const pessoa = (turno: string, extra: Record<string, unknown> = {}) =>
  ({
    id: 'ana', nome: 'Ana', login: 'ana', cargo: 'Balconista', setor: 'Balcão', loja: 'Pirassununga',
    nivel: 1, turno, ativo: true, foto: '', presenca: 'disponivel', vistoPorUltimo: '', criadoEm: '', ...extra,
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
    hoje: () => '2026-12-02',
    minutosDoHorario: minutosEmBrasilia,
    tolerancias: () => ({ porMarcacao: 5, diaria: 10 }),
  });
});

test('a data de corte é 01/12/2026', () => {
  expect(FIM_DOS_10_MINUTOS).toBe('2026-12-01');
});

test('30/11 (segunda): o A até 17:10 fecha em zero e junta os 10 minutos, como sempre', () => {
  dia('2026-11-30', ['07:30', '12:30', '14:00', '17:10']);
  const j = jornadaDoDia('ana', '2026-11-30');
  expect(j.minutosTrabalhados).toBe(490);
  expect(cargaPrevistaEmMinutos(ana, '2026-11-30')).toBe(480);
  expect(j.compensacaoMinutos).toBe(10);
  expect(j.saldoMinutos).toBe(0);
  expect(hora(horariosEsperadosDoDia(ana, '2026-11-30')!.saida)).toBe('17:10');
});

test('01/12 (terça): o A sai às 17:00 — quem sai às 17:00 fecha em zero, sem compensação', () => {
  dia('2026-12-01', ['07:30', '12:30', '14:00', '17:00']);
  const j = jornadaDoDia('ana', '2026-12-01');
  expect(j.minutosTrabalhados).toBe(480);
  expect(cargaPrevistaEmMinutos(ana, '2026-12-01')).toBe(480);
  expect(j.compensacaoMinutos).toBe(0);
  expect(j.saldoMinutos).toBe(0);
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-01')!.saida)).toBe('17:00');
});

test('01/12: os 10 minutos a mais deixam de ser compensação — e caem na tolerância do dia', () => {
  // Saindo às 17:10, como em novembro: não junta nada, e +10 no dia é a
  // tolerância da CLT (até 10 no dia não conta, nem para mais nem para menos)
  dia('2026-12-01', ['07:30', '12:30', '14:00', '17:10']);
  const j = jornadaDoDia('ana', '2026-12-01');
  expect(j.compensacaoMinutos).toBe(0);
  expect(j.saldoMinutos).toBe(0);
});

test('01/12: quem sai às 17:20 fez 20 minutos de hora extra; em 30/11 não fazia nenhuma', () => {
  dia('2026-11-30', ['07:30', '12:30', '14:00', '17:20']);
  dia('2026-12-01', ['07:30', '12:30', '14:00', '17:20']);
  // Novembro: medido contra 17:10 — +10 cabe na tolerância, e os 10 da compensação não são extra
  expect(jornadaDoDia('ana', '2026-11-30').saldoMinutos).toBe(0);
  expect(jornadaDoDia('ana', '2026-11-30').compensacaoMinutos).toBe(10);
  // Dezembro: medido contra 17:00
  expect(jornadaDoDia('ana', '2026-12-01').saldoMinutos).toBe(20);
  expect(jornadaDoDia('ana', '2026-12-01').compensacaoMinutos).toBe(0);
});

test('o B e o D entram às 08:30 desde 01/12; o C sai às 17:30', () => {
  for (const chave of ['B', 'D']) {
    ana = pessoa(chave);
    expect(hora(horariosEsperadosDoDia(ana, '2026-11-30')!.entrada)).toBe('08:20');
    expect(hora(horariosEsperadosDoDia(ana, '2026-12-01')!.entrada)).toBe('08:30');
  }
  ana = pessoa('C');
  expect(hora(horariosEsperadosDoDia(ana, '2026-11-30')!.saida)).toBe('17:40');
  expect(hora(horariosEsperadosDoDia(ana, '2026-12-01')!.saida)).toBe('17:30');
});

test('a jornada contratada continua 8h dos dois lados da data — até a meia hora a mais, em 14/12', () => {
  for (const chave of ['A', 'B', 'C', 'D']) {
    expect(minutosDeDiaUtilDe(pessoa(chave), '2026-11-30')).toBe(480);
    expect(minutosDeDiaUtilDe(pessoa(chave), '2026-12-01')).toBe(480);
    expect(minutosDeDiaUtilDe(pessoa(chave), '2026-12-13')).toBe(480);
    // 14/12: saída meia hora depois, almoço ainda de 1h30 — 8h30
    expect(minutosDeDiaUtilDe(pessoa(chave), '2026-12-14')).toBe(510);
    // Desde 15/12, almoço de 1h36 — 8h24
    expect(minutosDeDiaUtilDe(pessoa(chave), '2026-12-15')).toBe(504);
    expect(minutosDeDiaUtilDe(pessoa(chave))).toBe(504);
  }
});

test('o horário próprio de 8h10 também deixa de juntar compensação em 01/12', () => {
  const proprio = pessoa('P', {
    horarioProprio: { entrada: '07:50', intervaloSaida: '12:00', intervaloRetorno: '13:30', saida: '17:30' },
  });
  expect(compensacaoDoSabadoDe(proprio, '2026-11-30')).toBe(10);
  expect(compensacaoDoSabadoDe(proprio, '2026-12-01')).toBe(0);
});

test('o estágio não muda', () => {
  const estagio = pessoa('E2', { setor: 'Estágio' });
  expect(turnoDe(estagio, '2026-11-30')).toEqual(turnoDe(estagio, '2026-12-01'));
});

test('o saldo de compensação de novembro NÃO chega a dezembro (zera); o de outubro chegava a novembro', () => {
  expect(saldoQueChegaAoMes('2026-11', 200)).toBe(200);
  expect(saldoQueChegaAoMes('2026-12', 200)).toBe(0);
  expect(saldoQueChegaAoMes('2027-01', 50)).toBe(0);
});

test('o espelho e a madrugada perguntam a MESMA regra do saldo que chega ao mês', async () => {
  const ponto = await Bun.file(new URL('./ponto.ts', import.meta.url)).text();
  const servidor = await Bun.file(new URL('../servidor/apurarPonto.ts', import.meta.url)).text();
  expect(ponto).toContain('saldoQueChegaAoMes(');
  expect(servidor).toContain('saldoQueChegaAoMes(');
});
