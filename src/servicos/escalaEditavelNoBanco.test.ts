/**
 * A ESCALA EDITADA NA TELA, NO BANCO (supabase/escala-editavel.sql). Banco
 * de verdade (PGlite). Quem grava é só a função, e ela confere a alçada, o
 * dia e o código; toda alteração fica registrada; o passado não muda.
 * Datas em 2099 são "o futuro"; 2020, "o passado". Dados INVENTADOS.
 */
import { test, expect, beforeAll, describe } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const ANA = '00000000-0000-0000-0000-0000000000a1'; // balconista de Pirassununga, responde ao Gil
const GIL = '00000000-0000-0000-0000-0000000000a2'; // gerente de Pirassununga, também na escala
const RH = '00000000-0000-0000-0000-0000000000c1';
const OTO = '00000000-0000-0000-0000-0000000000d1'; // gerente de Porto Ferreira: não responde pela Ana

beforeAll(async () => {
  banco = await montarBancoLocal();
  // O que o Supabase faz com tabela nova (montarBancoLocal imita): dá tudo a
  // todos. Os deltas, rodados de novo, têm de tirar — e rodar duas vezes
  await banco.db.exec(lerSql('escala-importada.sql'));
  await banco.db.exec(lerSql('escala-editavel.sql'));
  await banco.db.exec(lerSql('escala-editavel.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${ANA}'), ('${GIL}'), ('${RH}'), ('${OTO}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo, responsavel_id) values
      ('gil', '${GIL}', 'Gil', 'gil', 'Gerência', 'Pirassununga', 3, true, null),
      ('ana', '${ANA}', 'Ana', 'ana', 'Balcão', 'Pirassununga', 1, true, 'gil'),
      ('rh', '${RH}', 'Rita', 'rita', 'RH', 'Pirassununga', 1, true, null),
      ('oto', '${OTO}', 'Oto', 'oto', 'Gerência', 'Porto Ferreira', 3, true, null),
      ('ivo', null, 'Ivo', 'ivo', 'Balcão', 'Pirassununga', 1, false, 'gil');
    insert into public.escala_pessoas (colaborador_id, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno) values
      ('ana', true, '07:30', '17:30', '12:36', '14:12'),
      ('gil', false, '08:00', '18:00', '11:00', '12:36');
    insert into public.escala_dias (colaborador_id, dia, codigo) values
      ('ana', '2020-01-06', 'trabalha'), ('ana', '2099-01-05', 'trabalha'), ('ana', '2099-03-03', 'trabalha');
  `);
}, 180_000);

const comoQuem = async <T>(uid: string, sql: string): Promise<T> => {
  await banco.como(uid);
  try {
    return (await banco.db.query<{ r: T }>(sql)).rows[0]?.r as T;
  } finally {
    await banco.como(null);
  }
};
const salvarDias = (uid: string, dias: unknown[]) =>
  comoQuem<{ gravados: number; recusados: Array<{ dia: string; motivo: string }> }>(
    uid,
    `select public.salvar_dias_da_escala('${JSON.stringify(dias)}'::jsonb) as r`
  );
const codigo = async (quem: string, dia: string) =>
  (await banco.db.query<{ codigo: string }>(`select codigo from public.escala_dias where colaborador_id = '${quem}' and dia = '${dia}'`)).rows[0]?.codigo ?? null;

test('o esquema inteiro roda sem erro com o bloco novo', () => {
  expect(banco.errosDoEsquema).toEqual([]);
});

describe('os dias', () => {
  test('o gerente grava o dia de quem responde a ele, e a alteração fica registrada', async () => {
    const r = await salvarDias(GIL, [{ colaborador_id: 'ana', dia: '2099-01-05', codigo: 'folga' }]);
    expect(r).toEqual({ gravados: 1, recusados: [] });
    expect(await codigo('ana', '2099-01-05')).toBe('folga');
    const log = (await banco.db.query(`select autor_id, autor_nome, o_que, dia::text, antes, depois from public.escala_alteracoes where colaborador_id = 'ana' and dia = '2099-01-05'`)).rows;
    expect(log).toEqual([{ autor_id: 'gil', autor_nome: 'Gil', o_que: 'dia', dia: '2099-01-05', antes: 'trabalha', depois: 'folga' }]);
  });

  test('gravar o mesmo de novo não registra nada', async () => {
    const r = await salvarDias(GIL, [{ colaborador_id: 'ana', dia: '2099-01-05', codigo: 'folga' }]);
    expect(r.gravados).toBe(0);
  });

  test('código nulo devolve o dia ao padrão (apaga a linha)', async () => {
    await salvarDias(RH, [{ colaborador_id: 'ana', dia: '2099-01-06', codigo: 'ferias' }]);
    expect(await codigo('ana', '2099-01-06')).toBe('ferias');
    const r = await salvarDias(RH, [{ colaborador_id: 'ana', dia: '2099-01-06', codigo: null }]);
    expect(r.gravados).toBe(1);
    expect(await codigo('ana', '2099-01-06')).toBeNull();
  });

  test('recusa um a um, com o motivo, e grava o resto', async () => {
    const r = await salvarDias(GIL, [
      { colaborador_id: 'ana', dia: '2020-01-06', codigo: 'folga' },
      { colaborador_id: 'ana', dia: '2099-01-04', codigo: 'trabalha' },
      { colaborador_id: 'ana', dia: '2099-01-07', codigo: 'falta' },
      { colaborador_id: 'ana', dia: 'ontem', codigo: 'folga' },
      { colaborador_id: 'gil', dia: '2099-01-07', codigo: 'folga' },
      { colaborador_id: 'rh', dia: '2099-01-07', codigo: 'folga' },
      { colaborador_id: 'ana', dia: '2099-01-08', codigo: 'folga' },
    ]);
    expect(r.gravados).toBe(1);
    expect(r.recusados.map((x) => x.motivo)).toEqual([
      'Dia que já passou não se altera.',
      'Domingo não é dia de escala.',
      'Código não permitido.',
      'Dia inválido.',
      'Sem alçada sobre esta pessoa.', // o gerente não monta a própria folga
      // A Rita não tem responsável: o gerente responde pela loja inteira, mas ela não está na escala
      'A pessoa não está na escala neste dia.',
    ]);
    expect(await codigo('ana', '2020-01-06')).toBe('trabalha');
    expect(await codigo('ana', '2099-01-08')).toBe('folga');
  });

  test('o gerente de outra loja não grava; o RH grava, inclusive o do gerente', async () => {
    const r = await salvarDias(OTO, [{ colaborador_id: 'ana', dia: '2099-01-09', codigo: 'folga' }]);
    expect(r.recusados.map((x) => x.motivo)).toEqual(['Sem alçada sobre esta pessoa.']);
    expect(await codigo('ana', '2099-01-09')).toBeNull();

    const rh = await salvarDias(RH, [{ colaborador_id: 'gil', dia: '2099-01-09', codigo: 'folga' }]);
    expect(rh.gravados).toBe(1);
  });

  test('quem está na escala não monta a própria', async () => {
    const r = await salvarDias(ANA, [{ colaborador_id: 'ana', dia: '2099-01-12', codigo: 'folga' }]);
    expect(r.recusados.map((x) => x.motivo)).toEqual(['Sem alçada sobre esta pessoa.']);
  });
});

describe('horário e saída', () => {
  const horario = (uid: string, quem: string, desde: string, entrada = '08:00') =>
    comoQuem(uid, `select public.salvar_pessoa_na_escala('${quem}', '${desde}', true, '${entrada}', '18:00', '11:00', '12:36')::text as r`);

  test('trocar o horário cria um período a partir do dia, e o de antes continua', async () => {
    await horario(GIL, 'ana', '2099-02-02');
    const periodos = (await banco.db.query(`select desde::text, entrada, fora from public.escala_pessoas where colaborador_id = 'ana' order by desde`)).rows;
    expect(periodos).toEqual([
      { desde: '2026-12-14', entrada: '07:30', fora: false },
      { desde: '2099-02-02', entrada: '08:00', fora: false },
    ]);
    const log = (await banco.db.query(`select o_que, antes, depois from public.escala_alteracoes where colaborador_id = 'ana' and o_que = 'horario'`)).rows;
    expect(log).toEqual([
      { o_que: 'horario', antes: '07:30–17:30 · almoço 12:36–14:12 · rodízio de sábado', depois: '08:00–18:00 · almoço 11:00–12:36 · rodízio de sábado' },
    ]);
  });

  test('horário: passado, outra loja, inativo e horário torto são recusados', async () => {
    await expect(horario(GIL, 'ana', '2020-01-06')).rejects.toThrow(/hoje em diante/);
    await expect(horario(OTO, 'ana', '2099-02-09')).rejects.toThrow(/alçada/);
    await expect(horario(GIL, 'ivo', '2099-02-09')).rejects.toThrow(/inativo/);
    await expect(horario(GIL, 'ana', '2099-02-09', '19:00')).rejects.toThrow();
    await expect(horario(GIL, 'gil', '2099-02-09')).rejects.toThrow(/alçada/);
  });

  test('entrar na escala é registrado como entrada', async () => {
    await comoQuem(RH, `select public.salvar_pessoa_na_escala('rh', '2099-02-02', false, '08:00', '18:00', null, null)::text as r`);
    const log = (await banco.db.query(`select o_que, antes from public.escala_alteracoes where colaborador_id = 'rh' and o_que <> 'dia'`)).rows;
    expect(log).toEqual([{ o_que: 'entrada', antes: null }]);
  });

  test('sair da escala: período fora, os dias dali em diante apagados, os de antes ficam', async () => {
    await comoQuem(GIL, `select public.tirar_da_escala('ana', '2099-03-02')::text as r`);
    const ultimo = (await banco.db.query(`select desde::text, fora from public.escala_pessoas where colaborador_id = 'ana' order by desde desc limit 1`)).rows[0];
    expect(ultimo).toEqual({ desde: '2099-03-02', fora: true });
    expect(await codigo('ana', '2099-03-03')).toBeNull();
    expect(await codigo('ana', '2099-01-08')).toBe('folga');
    expect(await codigo('ana', '2020-01-06')).toBe('trabalha');

    const r = await salvarDias(GIL, [{ colaborador_id: 'ana', dia: '2099-03-04', codigo: 'folga' }]);
    expect(r.recusados.map((x) => x.motivo)).toEqual(['A pessoa não está na escala neste dia.']);
    await expect(comoQuem(GIL, `select public.tirar_da_escala('ana', '2099-03-09')::text as r`)).rejects.toThrow(/não está na escala/);
  });

  test('sair: passado e outra loja são recusados', async () => {
    await expect(comoQuem(GIL, `select public.tirar_da_escala('gil', '2099-02-02')::text as r`)).rejects.toThrow(/alçada/);
    await expect(comoQuem(OTO, `select public.tirar_da_escala('rh', '2099-02-09')::text as r`)).rejects.toThrow(/alçada/);
    await expect(comoQuem(RH, `select public.tirar_da_escala('rh', '2020-01-06')::text as r`)).rejects.toThrow(/hoje em diante/);
  });
});

describe('as travas', () => {
  test('ninguém grava direto nas tabelas — nem o RH; o registro não se apaga', async () => {
    for (const uid of [GIL, RH]) {
      await banco.como(uid);
      try {
        await expect(banco.db.query(`insert into public.escala_dias (colaborador_id, dia, codigo) values ('ana', '2099-01-13', 'folga')`)).rejects.toThrow(/permission denied/);
        await expect(banco.db.query(`update public.escala_pessoas set entrada = '06:00'`)).rejects.toThrow(/permission denied/);
        await expect(banco.db.query(`delete from public.escala_alteracoes`)).rejects.toThrow(/permission denied/);
        await expect(banco.db.query(`insert into public.escala_alteracoes (autor_id, autor_nome, colaborador_id, o_que) values ('x', 'x', 'ana', 'dia')`)).rejects.toThrow(/permission denied/);
        await expect(banco.db.query(`truncate public.escala_alteracoes`)).rejects.toThrow(/permission denied/);
      } finally {
        await banco.como(null);
      }
    }
  });

  test('o registro se lê como a escala: a própria pessoa, quem responde por ela e o RH', async () => {
    const lidos = async (uid: string) => {
      await banco.como(uid);
      try {
        return (await banco.db.query<{ c: string }>(`select distinct colaborador_id as c from public.escala_alteracoes order by 1`)).rows.map((r) => r.c);
      } finally {
        await banco.como(null);
      }
    };
    expect(await lidos(ANA)).toEqual(['ana']);
    expect(await lidos(OTO)).toEqual([]);
    expect(await lidos(RH)).toEqual(['ana', 'gil', 'rh']);
  });

  test('ninguém logado chama periodo_da_escala: ela passaria por cima da leitura da escala', async () => {
    // A Ana não lê o período do Gil pela tabela (não responde por ele)...
    await banco.como(ANA);
    try {
      expect((await banco.db.query(`select 1 from public.escala_pessoas where colaborador_id = 'gil'`)).rows).toEqual([]);
      // ...e não pode lê-lo pela função security definer
      await expect(banco.db.query(`select (public.periodo_da_escala('gil', '2099-12-31')).entrada`)).rejects.toThrow(/permission denied/);
    } finally {
      await banco.como(null);
    }
  });

  test('o anônimo não chama as funções', async () => {
    await banco.db.exec('set role anon;');
    try {
      await expect(banco.db.query(`select public.salvar_dias_da_escala('[]'::jsonb)`)).rejects.toThrow(/permission denied/);
      await expect(banco.db.query(`select public.tirar_da_escala('ana', '2099-03-02')`)).rejects.toThrow(/permission denied/);
    } finally {
      await banco.como(null);
    }
  });

  test('a conferência do delta dá tudo true', async () => {
    const sql = lerSql('escala-editavel.sql');
    const linha = (await banco.db.query<Record<string, boolean>>(sql.slice(sql.lastIndexOf('select\n')))).rows[0];
    expect(Object.keys(linha)).toContain('anonimo_nao_grava');
    expect(Object.entries(linha).filter(([, v]) => v !== true)).toEqual([]);
  });

  test('o esquema.sql traz o mesmo bloco do delta', () => {
    const bloco = (sql: string) => {
      const i = sql.indexOf('alter table public.escala_pessoas add column if not exists desde');
      const fim = 'grant execute on function public.tirar_da_escala(text, date) to authenticated;\n';
      return i < 0 ? '' : sql.slice(i, sql.indexOf(fim, i) + fim.length);
    };
    const doDelta = bloco(lerSql('escala-editavel.sql'));
    expect(doDelta).toContain('salvar_dias_da_escala');
    expect(bloco(lerSql('esquema.sql'))).toBe(doDelta);
  });
});
