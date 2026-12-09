/**
 * AS MARGENS PELA PLANILHA, NO BANCO (supabase/cotador-margens-pela-planilha.sql).
 *
 * O banco montado de verdade (PGlite), cada pergunta no papel de uma pessoa:
 * Compras e o Gerente gravam a planilha inteira; o Balcão, não. Gravar é
 * tudo ou nada, cada fator guarda de onde veio, e cada atualização fica
 * registrada.
 */
import { test, expect, beforeAll } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import { normalizarMarca } from './tabelaDeMarkups';
import { atualizaPelaPlanilha } from './margens';

let banco: BancoLocal;
const BIA = '00000000-0000-0000-0000-0000000000b1'; // Balcão, nível 1
const GIL = '00000000-0000-0000-0000-0000000000b2'; // Gerência, nível 3
const CAIO = '00000000-0000-0000-0000-0000000000b3'; // Compras, nível 1
const CICA = '00000000-0000-0000-0000-0000000000b4'; // Callcenter, nível 1: vê custo, não atualiza

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  await banco.db.exec(lerSql('cotador-banco.sql'));
  await banco.db.exec(lerSql('cotador-precificacao.sql'));
  await banco.db.exec(lerSql('cotador-margens-pela-planilha.sql'));
  // Duas vezes, como o Elias pode rodar
  await banco.db.exec(lerSql('cotador-margens-pela-planilha.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${BIA}'), ('${GIL}'), ('${CAIO}'), ('${CICA}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('bia', '${BIA}', 'Bia', 'bia', 'Balcão', 'Pirassununga', 1, true),
      ('gil', '${GIL}', 'Gil', 'gil', 'Gerência', 'Pirassununga', 3, true),
      ('caio', '${CAIO}', 'Caio Compras', 'caio', 'Compras', 'Pirassununga', 1, true),
      ('cica', '${CICA}', 'Cica', 'cica', 'Callcenter', 'Pirassununga', 1, true);
    insert into public.margens_por_marca (marca, variante, fator) values
      ('BOSCH', '', 1.95), ('TECFIL', '', 1.83), ('LUBRAX', '', 1.60);
  `);
}, 120_000);

const como = async <T,>(uid: string, sql: string): Promise<T[] | string> => {
  await banco.como(uid);
  try {
    return (await banco.db.query<T>(sql)).rows;
  } catch (e) {
    return (e as Error).message;
  } finally {
    await banco.como(null);
  }
};

const gravar = (uid: string, fatores: unknown[], planilha = 'Tabela de Markups - Compras (09-12-2026).xlsx') =>
  como<{ gravados: number; mudaram: number; novos: number }>(
    uid,
    `select * from public.atualizar_margens_pela_planilha('${planilha}', '${JSON.stringify(fatores)}'::jsonb)`
  );

const fatores = async () =>
  (
    await banco.db.query<{ marca: string; fator: number; origem: string | null; por: string | null }>(
      `select marca, fator::float as fator, origem, atualizado_por as por from public.margens_por_marca where marca <> '(PADRÃO)' order by marca`
    )
  ).rows;

test('a carga antiga (SQL Editor, sem ninguém logado) fica sem origem', async () => {
  expect((await fatores()).map((f) => f.origem)).toEqual([null, null, null]);
});

test('o Balcão e o Callcenter não atualizam pela planilha; Compras não grava fator na mão', async () => {
  expect(await gravar(BIA, [{ marca: 'BOSCH', variante: '', fator: 1.5 }])).toContain('Só Compras e Gerente');
  expect(await gravar(CICA, [{ marca: 'BOSCH', variante: '', fator: 1.5 }])).toContain('Só Compras e Gerente');
  expect(await como(CAIO, "select public.salvar_fator('BOSCH', '', 1.10)")).toContain('Gerente');
  expect(await como(CAIO, "insert into public.atualizacoes_de_margens (planilha, gravados, mudaram, novos) values ('x', 0, 0, 0)")).toContain(
    'row-level security'
  );
  expect((await fatores()).find((f) => f.marca === 'BOSCH')?.fator).toBe(1.95);
});

test('a regra da tela é a do banco: Compras e Gerente para cima', async () => {
  const pessoas = [
    { setor: 'Balcão', nivel: 1 },
    { setor: 'Callcenter', nivel: 1 },
    { setor: 'Compras', nivel: 1 },
    { setor: 'Gerência', nivel: 3 },
  ];
  expect(pessoas.map(atualizaPelaPlanilha)).toEqual([false, false, true, true]);
  const doBanco = [];
  for (const uid of [BIA, CICA, CAIO, GIL]) doBanco.push(((await como<{ v: boolean }>(uid, 'select public.posso_atualizar_margens() as v')) as { v: boolean }[])[0].v);
  expect(doBanco).toEqual([false, false, true, true]);
});

test('Compras grava a planilha inteira: conta o que mudou e o que é novo, e registra quem fez', async () => {
  const r = await gravar(CAIO, [
    { marca: 'BOSCH', variante: '', fator: 1.9 },
    { marca: 'TECFIL', variante: '', fator: 1.83 },
    { marca: ' marca nova ', variante: '', fator: 2.104 },
  ]);
  expect(r).toEqual([{ gravados: 3, mudaram: 1, novos: 1 }]);
  expect(await fatores()).toEqual([
    { marca: 'BOSCH', fator: 1.9, origem: 'planilha', por: 'caio' },
    { marca: 'LUBRAX', fator: 1.6, origem: null, por: null }, // a planilha não tocou
    { marca: 'MARCA NOVA', fator: 2.1, origem: 'planilha', por: 'caio' }, // maiúsculas, sem espaço, 2 casas
    { marca: 'TECFIL', fator: 1.83, origem: 'planilha', por: 'caio' },
  ]);
  const hist = await como(CICA, 'select por, por_nome, planilha, gravados, mudaram, novos from public.atualizacoes_de_margens');
  expect(hist).toEqual([
    { por: 'caio', por_nome: 'Caio Compras', planilha: 'Tabela de Markups - Compras (09-12-2026).xlsx', gravados: 3, mudaram: 1, novos: 1 },
  ]);
  // Quem não vê custo não vê o histórico
  expect(await como(BIA, 'select * from public.atualizacoes_de_margens')).toEqual([]);
});

test('o ajuste na tela vira origem "tela"; a planilha seguinte vence', async () => {
  expect(await como(GIL, "select public.salvar_fator('BOSCH', '', 2.00)")).not.toBeTypeOf('string');
  expect((await fatores()).find((f) => f.marca === 'BOSCH')).toMatchObject({ fator: 2, origem: 'tela', por: 'gil' });

  expect(await gravar(GIL, [{ marca: 'BOSCH', variante: '', fator: 1.92 }], 'semana seguinte.xlsx')).toEqual([
    { gravados: 1, mudaram: 1, novos: 0 },
  ]);
  expect((await fatores()).find((f) => f.marca === 'BOSCH')).toMatchObject({ fator: 1.92, origem: 'planilha', por: 'gil' });
  // A marca da planilha não vaza para a gravação seguinte na tela
  expect(await como(GIL, "select public.salvar_fator('TECFIL', '', 1.85)")).not.toBeTypeOf('string');
  expect((await fatores()).find((f) => f.marca === 'TECFIL')?.origem).toBe('tela');
});

test('tudo ou nada: um fator fora de 1,00 a 5,00 recusa a planilha inteira', async () => {
  const antes = await fatores();
  const r = await gravar(CAIO, [
    { marca: 'BOSCH', variante: '', fator: 1.5 },
    { marca: 'TECFIL', variante: '', fator: 107 },
  ]);
  expect(r).toBeTypeOf('string');
  expect(await fatores()).toEqual(antes);
  expect(await gravar(CAIO, [])).toContain('nenhum fator');
  const n = await banco.db.query<{ n: number }>('select count(*)::int as n from public.atualizacoes_de_margens');
  expect(n.rows[0].n).toBe(2);
});

test('a marca normalizada da prévia é a do banco (normalizar_marca), letra por letra', async () => {
  const nomes = ['Mann-filter', 'MAHLE METAL LEVE', 'Sabó', 'Cofap Ânel', 'vbl/rm 2m', 'ÁÀÂÃÄ ÉÈÊË ÍÌÎÏ ÓÒÔÕÖ ÚÙÛÜ Ç', 'çãé', 'Ñandu', 'KS=PISTÃO C/ANEIS'];
  const r = await banco.db.query<{ n: string }>(
    `select public.normalizar_marca(n) as n from unnest($1::text[]) with ordinality t(n, i) order by i`,
    [nomes]
  );
  expect(nomes.map(normalizarMarca)).toEqual(r.rows.map((x) => x.n));
});
