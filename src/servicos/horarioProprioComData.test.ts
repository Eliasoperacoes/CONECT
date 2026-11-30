/**
 * O HORÁRIO PRÓPRIO COM DATA (30/11/2026).
 *
 * O horário próprio ficava na ficha sem data. No fim dos 10 minutos o RH
 * troca 07:50 por 08:00 — e, sem data, novembro inteiro seria recontado
 * com 08:00: +10 min por dia num espelho já fechado. Agora cada troca
 * guarda o horário de antes até a véspera do novo, e o dia pergunta o
 * horário que valia nele.
 */
import { test, expect } from 'bun:test';
import {
  trocarHorarioProprio,
  horarioProprioNaData,
  mesmoHorarioProprio,
  turnoDe,
  minutosDoTurno,
  type HorarioProprio,
} from '../tipos';
import { deLinhaHorarioProprio, paraLinhaHorarioProprio } from './linhasDoBanco';
import { montarBancoLocal } from '../../scripts/bancoLocal';

const SETE_E_CINQUENTA: HorarioProprio = { entrada: '07:50', intervaloSaida: '12:00', intervaloRetorno: '13:30', saida: '17:30' };
const OITO: HorarioProprio = { entrada: '08:00', intervaloSaida: '12:00', intervaloRetorno: '13:30', saida: '17:30' };

test('a troca guarda o horário de antes até a véspera do novo', () => {
  const novo = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  expect(novo.entrada).toBe('08:00');
  expect(novo.desde).toBe('2026-12-01');
  expect(novo.anteriores).toEqual([
    { entrada: '07:50', intervaloSaida: '12:00', intervaloRetorno: '13:30', saida: '17:30', ate: '2026-11-30' },
  ]);
});

test('cada dia pega o horário que valia nele', () => {
  const novo = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  expect(horarioProprioNaData(novo, '2026-11-30').entrada).toBe('07:50');
  expect(horarioProprioNaData(novo, '2026-12-01').entrada).toBe('08:00');
  expect(horarioProprioNaData(novo).entrada).toBe('08:00');

  const pessoa = { turno: 'P', setor: 'Balcão', horarioProprio: novo };
  expect(turnoDe(pessoa, '2026-11-30').entrada).toBe('07:50');
  expect(minutosDoTurno(turnoDe(pessoa, '2026-11-30'))).toBe(490);
  expect(turnoDe(pessoa, '2026-12-01').entrada).toBe('08:00');
  expect(minutosDoTurno(turnoDe(pessoa, '2026-12-01'))).toBe(480);
});

test('duas trocas: cada horário vale no seu período', () => {
  const um = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  const dois = trocarHorarioProprio(um, { entrada: '09:00', saida: '18:00' }, '2027-02-01');
  expect(horarioProprioNaData(dois, '2026-11-15').entrada).toBe('07:50');
  expect(horarioProprioNaData(dois, '2027-01-15').entrada).toBe('08:00');
  expect(horarioProprioNaData(dois, '2027-02-01').entrada).toBe('09:00');
});

test('CORREÇÃO no mesmo período não vira histórico: o horário digitado errado não vale dia nenhum', () => {
  const certo = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  // Digitou 08:10 por engano em 01/12 e corrige para 08:00 no mesmo dia
  const errado = trocarHorarioProprio(certo, { ...OITO, entrada: '08:10' }, '2026-12-01');
  const corrigido = trocarHorarioProprio(errado, OITO, '2026-12-01');
  expect(corrigido.anteriores).toEqual(certo.anteriores);
  expect(horarioProprioNaData(corrigido, '2026-11-30').entrada).toBe('07:50');
  expect(horarioProprioNaData(corrigido, '2026-12-01').entrada).toBe('08:00');
});

test('relógio igual não mexe em nada; primeiro horário próprio nasce com a data', () => {
  const com = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  expect(trocarHorarioProprio(com, { ...OITO }, '2026-12-05')).toBe(com);
  expect(mesmoHorarioProprio(com, OITO)).toBe(true);
  expect(trocarHorarioProprio(undefined, OITO, '2026-12-01')).toEqual({ ...OITO, desde: '2026-12-01' });
});

test('o histórico vai e volta do banco sem perder nada', () => {
  const novo = trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01');
  const linha = paraLinhaHorarioProprio(novo)!;
  expect(linha.desde).toBe('2026-12-01');
  expect(linha.anteriores).toEqual([
    { entrada: '07:50', saida: '17:30', intervalo_saida: '12:00', intervalo_retorno: '13:30', ate: '2026-11-30' },
  ]);
  expect(deLinhaHorarioProprio(linha)).toEqual(novo);
  // A ficha antiga, sem data nem histórico, continua lida como antes
  expect(deLinhaHorarioProprio({ entrada: '07:50', saida: '17:30', intervalo_saida: '12:00', intervalo_retorno: '13:30' })).toEqual(
    SETE_E_CINQUENTA
  );
});

test('a regra do banco aceita o horário próprio com o histórico dentro', async () => {
  const { db } = await montarBancoLocal();
  const linha = JSON.stringify(paraLinhaHorarioProprio(trocarHorarioProprio(SETE_E_CINQUENTA, OITO, '2026-12-01')));
  await db.exec(`
    insert into public.colaboradores (id, nome, login, setor, loja, ativo, turno, horario_proprio)
    values ('p1', 'Pê', 'pe', 'Balcão', 'Pirassununga', true, 'P', '${linha}'::jsonb);
  `);
  const lido = (await db.query<{ h: any }>(`select horario_proprio as h from public.colaboradores where id = 'p1'`)).rows[0].h;
  expect(lido.anteriores[0].ate).toBe('2026-11-30');
  expect(lido.entrada).toBe('08:00');
}, 120_000);

test('as DUAS telas que gravam o horário próprio usam a troca com data, e não gravam por cima', async () => {
  const ficha = await Bun.file(new URL('../componentes/ModalCadastroColaborador.tsx', import.meta.url)).text();
  const painel = await Bun.file(new URL('../componentes/PainelAdministrativo.tsx', import.meta.url)).text();
  expect(ficha).toContain('trocarHorarioProprio(horarioGravado, form.horarioProprio, horarioValeDesde)');
  expect(ficha).not.toContain('{ horarioProprio: form.horarioProprio }');
  expect(painel).toContain('trocarHorarioProprio(colabEditando ? horarioGravado : undefined, novoHorario, horarioValeDesde)');
  expect(painel).not.toContain('{ horarioProprio: formColab.horarioProprio }');
  // O campo "vale a partir de" mora no seletor que as duas usam, e as duas o ligam
  for (const tela of [ficha, painel]) expect(tela).toContain('aoMudarValeDesde={setHorarioValeDesde}');
  const seletor = await Bun.file(new URL('../componentes/HorarioDaFicha.tsx', import.meta.url)).text();
  expect(seletor).toContain('id={`${id}-desde`}');
});
