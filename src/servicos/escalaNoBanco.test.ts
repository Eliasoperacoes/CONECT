/**
 * A ESCALA IMPORTADA NO BANCO (supabase/escala-importada.sql). Banco de
 * verdade (PGlite): lê quem lê as batidas; ninguém grava pela API; o
 * esquema.sql traz o mesmo bloco. Dados INVENTADOS.
 */
import { test, expect, beforeAll } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const ANA = '00000000-0000-0000-0000-0000000000a1';
const BIA = '00000000-0000-0000-0000-0000000000b1';
const RH = '00000000-0000-0000-0000-0000000000c1';

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(lerSql('escala-importada.sql'));
  // O que o Supabase faz com toda tabela nova: dá tudo a todos. O delta,
  // rodado de novo, tem de tirar
  await banco.db.exec('grant all on table public.escala_pessoas, public.escala_dias to anon, authenticated;');
  await banco.db.exec(lerSql('escala-importada.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${ANA}'), ('${BIA}'), ('${RH}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('ana', '${ANA}', 'Ana', 'ana', 'Balcão', 'Pirassununga', 1, true),
      ('bia', '${BIA}', 'Bia', 'bia', 'Balcão', 'Descalvado', 1, true),
      ('rh', '${RH}', 'Rita', 'rita', 'RH', 'Pirassununga', 1, true);
    insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno) values
      ('ana', true, '07:30', '17:30', '12:36', '14:12'),
      ('bia', false, '08:00', '17:54', '11:00', '12:30');
    insert into public.escala_dias (colaborador_id, dia, codigo) values
      ('ana', '2027-01-04', 'folga'), ('ana', '2027-01-09', 'trabalha'), ('bia', '2027-01-04', 'trabalha');
  `);
}, 120_000);

const lidosPor = async (uid: string) => {
  await banco.como(uid);
  try {
    const p = (await banco.db.query<{ colaborador_id: string }>(`select colaborador_id from public.escala_pessoas order by 1`)).rows.map((r) => r.colaborador_id);
    const d = (await banco.db.query<{ colaborador_id: string }>(`select distinct colaborador_id from public.escala_dias order by 1`)).rows.map((r) => r.colaborador_id);
    return { pessoas: p, dias: d };
  } finally {
    await banco.como(null);
  }
};

test('cada um lê a própria escala; o RH lê todas (a mesma regra das batidas)', async () => {
  expect(await lidosPor(ANA)).toEqual({ pessoas: ['ana'], dias: ['ana'] });
  expect(await lidosPor(BIA)).toEqual({ pessoas: ['bia'], dias: ['bia'] });
  expect(await lidosPor(RH)).toEqual({ pessoas: ['ana', 'bia'], dias: ['ana', 'bia'] });
});

test('ninguém grava pela API — nem o RH; só o SQL de importação', async () => {
  for (const uid of [ANA, RH]) {
    await banco.como(uid);
    try {
      await expect(banco.db.query(`insert into public.escala_dias (colaborador_id, dia, codigo) values ('ana', '2027-01-05', 'folga')`)).rejects.toThrow(/permission denied/);
      await expect(banco.db.query(`update public.escala_pessoas set faz_rodizio = false`)).rejects.toThrow(/permission denied/);
      await expect(banco.db.query(`delete from public.escala_dias`)).rejects.toThrow(/permission denied/);
      // TRUNCATE passa por cima do RLS: só a falta do privilégio o segura
      await expect(banco.db.query(`truncate public.escala_dias`)).rejects.toThrow(/permission denied/);
    } finally {
      await banco.como(null);
    }
  }
});

test('o anônimo não lê nem apaga a escala', async () => {
  await banco.db.exec('set role anon;');
  try {
    await expect(banco.db.query(`select 1 from public.escala_dias`)).rejects.toThrow(/permission denied/);
    await expect(banco.db.query(`select 1 from public.escala_pessoas`)).rejects.toThrow(/permission denied/);
    await expect(banco.db.query(`truncate public.escala_dias`)).rejects.toThrow(/permission denied/);
  } finally {
    await banco.como(null);
  }
});

test('a conferência do delta dá tudo true', async () => {
  const sql = lerSql('escala-importada.sql');
  const conferencia = sql.slice(sql.lastIndexOf('select\n'));
  const linha = (await banco.db.query<Record<string, boolean>>(conferencia)).rows[0];
  expect(Object.keys(linha)).toContain('anonimo_nao_le');
  expect(Object.values(linha).every((v) => v === true)).toBe(true);
});

test('o banco recusa escala torta: código, horário e almoço pela metade', async () => {
  for (const sql of [
    `insert into public.escala_dias (colaborador_id, dia, codigo) values ('ana', '2027-01-06', 'plantao')`,
    `insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida) values ('rh', true, '7:30', '17:30')`,
    `insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida) values ('rh', true, '17:30', '07:30')`,
    `insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida, intervalo_saida) values ('rh', true, '07:30', '17:30', '12:00')`,
    `insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno) values ('rh', true, '07:30', '17:30', '14:00', '12:00')`,
    // Desde escala-editavel.sql o dia aponta para o colaborador (a escala tem períodos);
    // quem confere se a pessoa está na escala no dia é a função que grava
    `insert into public.escala_dias (colaborador_id, dia, codigo) values ('ninguem', '2027-01-06', 'folga')`,
  ]) {
    await expect(banco.db.query(sql)).rejects.toThrow();
  }
});

test('o esquema.sql traz o mesmo bloco do delta', () => {
  const bloco = (sql: string) => {
    const i = sql.indexOf('create table if not exists public.escala_pessoas');
    const fim = 'grant select on table public.escala_pessoas, public.escala_dias to authenticated;\n';
    return i < 0 ? '' : sql.slice(i, sql.indexOf(fim, i) + fim.length);
  };
  const doDelta = bloco(lerSql('escala-importada.sql'));
  expect(doDelta).toContain('escala_dias_leitura');
  expect(bloco(lerSql('esquema.sql'))).toBe(doDelta);
});
