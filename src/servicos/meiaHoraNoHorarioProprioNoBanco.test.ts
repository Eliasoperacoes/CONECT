/**
 * A MEIA HORA A MAIS NO HORÁRIO PRÓPRIO, NO BANCO
 * (meia-hora-a-mais-no-horario-proprio.sql, 15/12/2026).
 *
 * O SQL roda direto na produção, sobre a ficha de cada pessoa do turno P.
 * O que se prende: a saída vai 30 min depois desde 14/12; o horário de
 * antes fica valendo até 13/12, sem perder o histórico que já existia;
 * o estágio e quem já tem horário desde 14/12 não mudam; e rodar duas
 * vezes não soma uma hora.
 */
import { test, expect, beforeAll } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import { deLinhaHorarioProprio } from './linhasDoBanco';
import { turnoDe } from '../tipos';

let banco: BancoLocal;

const horario = (h: object) => `'${JSON.stringify(h)}'::jsonb`;

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    insert into public.colaboradores (id, nome, login, setor, cargo, loja, nivel, ativo, turno, horario_proprio) values
      ('ana', 'Ana', 'ana', 'Balcão', 'Balconista', 'Pirassununga', 1, true, 'P', ${horario({
        entrada: '08:00', intervalo_saida: '12:00', intervalo_retorno: '13:30', saida: '17:30', desde: '2026-12-01',
        anteriores: [{ entrada: '07:50', intervalo_saida: '12:00', intervalo_retorno: '13:30', saida: '17:30', ate: '2026-11-30' }],
      })}),
      ('bia', 'Bia', 'bia', 'Logística', 'Motoboy', 'Descalvado', 1, true, 'P', ${horario({ entrada: '06:00', saida: '14:00' })}),
      ('caio', 'Caio', 'caio', 'Estágio', 'Estagiário', 'Pirassununga', 1, true, 'P', ${horario({ entrada: '07:30', saida: '13:30' })}),
      ('davi', 'Davi', 'davi', 'Estoque', 'Estoquista', 'Palmeiras', 1, true, 'P', ${horario({
        entrada: '08:00', intervalo_saida: '12:00', intervalo_retorno: '13:00', saida: '18:00', desde: '2026-12-15',
      })});
  `);
  // Duas vezes: "pode rodar de novo"
  await banco.db.exec(lerSql('meia-hora-a-mais-no-horario-proprio.sql'));
  await banco.db.exec(lerSql('meia-hora-a-mais-no-horario-proprio.sql'));
}, 120_000);

const fichaDe = async (id: string) => {
  const r = await banco.db.query<{ turno: string; setor: string; cargo: string; horario_proprio: any }>(
    `select turno, setor, cargo, horario_proprio from public.colaboradores where id = '${id}'`
  );
  const l = r.rows[0];
  return { turno: l.turno, setor: l.setor, cargo: l.cargo, horarioProprio: deLinhaHorarioProprio(l.horario_proprio) };
};

test('o esquema montou sem erro', () => {
  expect(banco.errosDoEsquema).toEqual([]);
});

test('a saída vai 30 min depois desde 14/12, e 13/12 continua com a de antes — uma vez só', async () => {
  const ana = await fichaDe('ana');
  expect(turnoDe(ana, '2026-12-14').saida).toBe('18:00');
  expect(turnoDe(ana, '2026-12-13').saida).toBe('17:30');
  expect(turnoDe(ana).saida).toBe('18:00');
  // O intervalo não mudou
  expect(turnoDe(ana, '2026-12-14').intervalo).toMatchObject({ saida: '12:00', retorno: '13:30' });
  // E o histórico de antes de 01/12 continua lá
  expect(turnoDe(ana, '2026-11-30').entrada).toBe('07:50');

  const bia = await fichaDe('bia');
  expect(turnoDe(bia, '2026-12-14').saida).toBe('14:30');
  expect(turnoDe(bia, '2026-12-13').saida).toBe('14:00');
  expect(turnoDe(bia, '2026-12-14').intervalo).toBeUndefined();
});

test('o estágio não ganha a meia hora, nem quem já tem horário desde 14/12', async () => {
  expect(turnoDe(await fichaDe('caio'), '2026-12-14').saida).toBe('13:30');
  const davi = await fichaDe('davi');
  expect(turnoDe(davi, '2026-12-15').saida).toBe('18:00');
  expect(davi.horarioProprio?.anteriores).toBeUndefined();
});
