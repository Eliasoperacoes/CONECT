/**
 * O CONTRATO TEM DATA, NO BANCO (supabase/contrato-com-data.sql). Banco de
 * verdade (PGlite). O histórico só o RH muda; a leitura vai a quem vê a
 * jornada da pessoa, e não pela tabela. Dados INVENTADOS.
 */
import { test, expect, beforeAll, describe } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const ANA = '00000000-0000-0000-0000-0000000000a1'; // estoquista de Pirassununga, responde ao Gil
const GIL = '00000000-0000-0000-0000-0000000000a2'; // gerente de Pirassununga
const RH = '00000000-0000-0000-0000-0000000000c1';
const OTO = '00000000-0000-0000-0000-0000000000d1'; // gerente de Porto Ferreira: não responde pela Ana

const ESTAGIO = `[{"ate": "2026-12-15", "cargo": "Estagiário(a)", "setor": "Estágio", "turno": "E3"}]`;

beforeAll(async () => {
  banco = await montarBancoLocal();
  // O delta roda de novo por cima do esquema — e duas vezes
  await banco.db.exec(lerSql('contrato-com-data.sql').replace(/notify pgrst, 'reload schema';/g, ''));
  await banco.db.exec(lerSql('contrato-com-data.sql').replace(/notify pgrst, 'reload schema';/g, ''));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${ANA}'), ('${GIL}'), ('${RH}'), ('${OTO}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo, responsavel_id) values
      ('gil', '${GIL}', 'Gil', 'gil', 'Gerência', 'Pirassununga', 3, true, null),
      ('ana', '${ANA}', 'Ana', 'ana', 'Estoque', 'Pirassununga', 1, true, 'gil'),
      ('rh', '${RH}', 'Rita', 'rita', 'RH', 'Pirassununga', 1, true, null),
      ('oto', '${OTO}', 'Oto', 'oto', 'Gerência', 'Porto Ferreira', 3, true, null);
  `);
}, 180_000);

const comoQuem = async <T>(uid: string, sql: string): Promise<{ linhas: T[]; erro: string | null }> => {
  await banco.como(uid);
  try {
    return { linhas: (await banco.db.query<T>(sql)).rows, erro: null };
  } catch (e) {
    return { linhas: [], erro: (e as Error).message };
  } finally {
    await banco.como(null);
  }
};
const historicoDa = async (id: string) =>
  (await banco.db.query<{ h: unknown }>(`select contratos_anteriores as h from public.colaboradores where id = '${id}'`)).rows[0]?.h ?? null;

test('o esquema inteiro roda sem erro com o bloco novo', () => {
  expect(banco.errosDoEsquema).toEqual([]);
});

describe('quem grava o histórico', () => {
  test('o RH grava o contrato de antes de outra pessoa', async () => {
    const r = await comoQuem(RH, `update public.colaboradores set contratos_anteriores = '${ESTAGIO}'::jsonb where id = 'ana'`);
    expect(r.erro).toBeNull();
    expect(await historicoDa('ana')).toEqual(JSON.parse(ESTAGIO));
  });

  test('a própria pessoa não muda o dela: o banco devolve o de antes', async () => {
    const r = await comoQuem(ANA, `update public.colaboradores set contratos_anteriores = null, telefone = '19 1234' where id = 'ana'`);
    expect(r.erro).toBeNull();
    expect(await historicoDa('ana')).toEqual(JSON.parse(ESTAGIO));
    // O resto da linha grava
    expect((await banco.db.query<{ t: string }>(`select telefone as t from public.colaboradores where id = 'ana'`)).rows[0].t).toBe('19 1234');
  });

  test('só aceita lista', async () => {
    await expect(banco.db.exec(`update public.colaboradores set contratos_anteriores = '{"ate": "x"}'::jsonb where id = 'gil'`)).rejects.toThrow();
  });
});

describe('quem lê o histórico', () => {
  test('não pela tabela: a coluna fica fora da leitura direta', async () => {
    const r = await comoQuem(GIL, `select contratos_anteriores from public.colaboradores where id = 'ana'`);
    expect(r.erro).toMatch(/permission denied/);
  });

  test('pela função: a própria pessoa, a alçada e o RH; o gerente de outra loja, não', async () => {
    const ler = (uid: string) => comoQuem<{ id: string }>(uid, `select id from public.contratos_anteriores() order by id`);
    expect((await ler(ANA)).linhas.map((l) => l.id)).toEqual(['ana']);
    expect((await ler(GIL)).linhas.map((l) => l.id)).toEqual(['ana']);
    expect((await ler(RH)).linhas.map((l) => l.id)).toEqual(['ana']);
    expect((await ler(OTO)).linhas).toEqual([]);
  });
});

describe('o script', () => {
  test('a conferência dá tudo true', async () => {
    const sql = lerSql('contrato-com-data.sql');
    const linha = (await banco.db.query<Record<string, boolean>>(sql.slice(sql.lastIndexOf('select\n')))).rows[0];
    expect(Object.keys(linha)).toEqual(['coluna', 'fora_da_leitura_direta', 'so_o_rh_muda', 'leitura_pela_funcao']);
    expect(Object.entries(linha).filter(([, v]) => v !== true)).toEqual([]);
  });

  test('o esquema.sql traz o mesmo bloco do delta', () => {
    const bloco = (sql: string) => {
      const i = sql.indexOf('alter table public.colaboradores\n  add column if not exists contratos_anteriores jsonb;');
      const fim = 'grant execute on function public.contratos_anteriores() to authenticated;\n';
      return i < 0 ? '' : sql.slice(i, sql.indexOf(fim, i) + fim.length);
    };
    const doDelta = bloco(lerSql('contrato-com-data.sql'));
    expect(doDelta).toContain('contrato_anterior_so_do_rh');
    expect(bloco(lerSql('esquema.sql'))).toBe(doDelta);
  });
});
