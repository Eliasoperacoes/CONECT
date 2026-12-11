/**
 * CONFERÊNCIA DE CARTÕES NO BANCO — a lista de responsáveis é o acesso
 * (cartoes-responsaveis.sql), provada no Postgres local com a RLS valendo:
 * quem está numa loja confere só ela, "Todas as lojas" confere as cinco,
 * quem não está não confere nada; só Diretoria, TI e RH mexem na lista, e
 * toda mudança fica registrada.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import { LOJAS_DA_CONFERENCIA, SETORES_QUE_EDITAM } from './conferenciaCartoes';

let banco: BancoLocal;
const UID = {
  ti: '00000000-0000-0000-0000-0000000000a1',
  rh: '00000000-0000-0000-0000-0000000000a2',
  dir: '00000000-0000-0000-0000-0000000000a3',
  bia: '00000000-0000-0000-0000-0000000000a4',
  fin: '00000000-0000-0000-0000-0000000000a5',
  ger: '00000000-0000-0000-0000-0000000000a6',
  ina: '00000000-0000-0000-0000-0000000000a7',
};

const consulta = async <T = Record<string, unknown>>(sql: string): Promise<T[]> => (await banco.db.query<T>(sql)).rows;
const lojasDe = async (quem: keyof typeof UID) => {
  await banco.como(UID[quem]);
  const [r] = await consulta<{ lojas: string[] }>('select public.cartoes_lojas_que_confiro() as lojas');
  await banco.como(null);
  return r.lojas;
};
const comoFazer = async (quem: keyof typeof UID, sql: string) => {
  await banco.como(UID[quem]);
  try {
    return await consulta(sql);
  } finally {
    await banco.como(null);
  }
};

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  await banco.db.exec(lerSql('cartoes-responsaveis.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ${Object.values(UID).map((u) => `('${u}')`).join(', ')};
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('ti',  '${UID.ti}',  'Tiago TI',          'ti',  'TI',         'Pirassununga',   5, true),
      ('rh',  '${UID.rh}',  'Rita RH',           'rh',  'RH',         'Pirassununga',   2, true),
      ('dir', '${UID.dir}', 'Diana Diretoria',   'dir', 'Diretoria',  'Pirassununga',   4, true),
      ('bia', '${UID.bia}', 'Bia Balcão',        'bia', 'Balcão',     'Porto Ferreira', 1, true),
      ('fin', '${UID.fin}', 'Fabio Financeiro',  'fin', 'Tesouraria', 'Pirassununga',   1, true),
      ('ger', '${UID.ger}', 'Gil Gerente',       'ger', 'Gerência',   'Palmeiras',      3, true),
      ('ina', '${UID.ina}', 'Ivo Inativo',       'ina', 'Caixas',     'Descalvado',     1, true);
  `);
});

describe('a lista de responsáveis é o acesso', () => {
  test('quem não está em lista nenhuma não confere nada', async () => {
    expect(await lojasDe('bia')).toEqual([]);
    // Nem o Gerente, nem o TI: o acesso não vem do nível
    expect(await lojasDe('ger')).toEqual([]);
    expect(await lojasDe('ti')).toEqual([]);
  });

  test('o RH inclui; quem está numa loja confere só ela', async () => {
    await comoFazer('rh', `select public.cartoes_incluir_responsavel('bia', 'Porto Ferreira')`);
    expect(await lojasDe('bia')).toEqual(['Porto Ferreira']);
    await comoFazer('rh', `select public.cartoes_incluir_responsavel('bia', 'Santa Rita')`);
    expect(await lojasDe('bia')).toEqual(['Porto Ferreira', 'Santa Rita']);
  });

  test('"Todas as lojas" confere as cinco', async () => {
    await comoFazer('dir', `select public.cartoes_incluir_responsavel('fin', 'Todas as lojas')`);
    expect(await lojasDe('fin')).toEqual(['Pirassununga', 'Porto Ferreira', 'Palmeiras', 'Descalvado', 'Santa Rita']);
    await banco.como(UID.fin);
    const [acesso] = await consulta<{ lojas: string[]; todas: boolean; edita: boolean }>('select * from public.cartoes_meu_acesso()');
    await banco.como(null);
    expect(acesso.todas).toBe(true);
    expect(acesso.edita).toBe(false);
  });

  test('ficha inativa fica na lista, mas não confere nada', async () => {
    await comoFazer('ti', `select public.cartoes_incluir_responsavel('ina', 'Descalvado')`);
    expect(await lojasDe('ina')).toEqual(['Descalvado']);
    // As guardas do cadastro não deixam desativar por fora do fluxo do RH; aqui só importa o efeito
    await banco.db.exec(`
      alter table public.colaboradores disable trigger user;
      update public.colaboradores set ativo = false where id = 'ina';
      alter table public.colaboradores enable trigger user;
    `);
    expect(await lojasDe('ina')).toEqual([]);
    // E ninguém inclui uma ficha inativa
    await expect(comoFazer('ti', `select public.cartoes_incluir_responsavel('ina', 'Palmeiras')`)).rejects.toThrow(/inativo/);
  });
});

describe('quem mexe na lista', () => {
  test('Diretoria, TI e RH editam; Balcão, Gerente e Financeiro não', async () => {
    for (const quem of ['bia', 'ger', 'fin'] as const) {
      await expect(comoFazer(quem, `select public.cartoes_incluir_responsavel('${quem}', 'Palmeiras')`)).rejects.toThrow(
        /Diretoria, TI e RH/
      );
      await expect(comoFazer(quem, `select public.cartoes_retirar_responsavel('bia', 'Porto Ferreira')`)).rejects.toThrow(
        /Diretoria, TI e RH/
      );
    }
    expect(await lojasDe('bia')).toEqual(['Porto Ferreira', 'Santa Rita']);
  });

  test('ninguém grava na lista direto, nem quem edita: só pelas funções, que registram', async () => {
    await expect(comoFazer('bia', `insert into public.cartoes_responsaveis (colaborador_id, loja) values ('bia', 'Palmeiras')`)).rejects.toThrow(
      /row-level security|permission denied/
    );
    await expect(comoFazer('rh', `insert into public.cartoes_responsaveis (colaborador_id, loja) values ('ger', 'Palmeiras')`)).rejects.toThrow(
      /row-level security|permission denied/
    );
    await expect(
      comoFazer('rh', `insert into public.cartoes_responsaveis_historico (acao, colaborador_id, colaborador_nome, loja) values ('incluiu', 'x', 'X', 'Palmeiras')`)
    ).rejects.toThrow(/row-level security|permission denied/);
    // Apagar direto não apaga nada (sem regra de escrita, a RLS some com a linha)
    await comoFazer('rh', `delete from public.cartoes_responsaveis where colaborador_id = 'bia'`);
    expect(await lojasDe('bia')).toEqual(['Porto Ferreira', 'Santa Rita']);
  });

  test('loja que não existe é recusada', async () => {
    await expect(comoFazer('rh', `select public.cartoes_incluir_responsavel('ger', 'Rede')`)).rejects.toThrow(/Loja desconhecida/);
  });

  test('quem edita lê a lista inteira; os outros, só as próprias linhas', async () => {
    const tudo = await comoFazer('rh', 'select colaborador_id, loja from public.cartoes_responsaveis order by 1, 2');
    expect(tudo.length).toBeGreaterThanOrEqual(4);
    const daBia = await comoFazer('bia', 'select colaborador_id, loja from public.cartoes_responsaveis order by 2');
    expect(daBia).toEqual([
      { colaborador_id: 'bia', loja: 'Porto Ferreira' },
      { colaborador_id: 'bia', loja: 'Santa Rita' },
    ]);
  });
});

describe('o registro das mudanças', () => {
  test('inclusão e retirada ficam registradas com os nomes; incluir de novo não registra outra vez', async () => {
    await comoFazer('rh', `select public.cartoes_incluir_responsavel('ger', 'Palmeiras')`);
    await comoFazer('rh', `select public.cartoes_incluir_responsavel('ger', 'Palmeiras')`);
    await comoFazer('ti', `select public.cartoes_retirar_responsavel('ger', 'Palmeiras')`);
    // Retirar quem não está não registra
    await comoFazer('ti', `select public.cartoes_retirar_responsavel('ger', 'Palmeiras')`);
    const linhas = await comoFazer(
      'dir',
      `select por_nome, acao, colaborador_nome, loja from public.cartoes_responsaveis_historico
        where colaborador_id = 'ger' order by id`
    );
    expect(linhas).toEqual([
      { por_nome: 'Rita RH', acao: 'incluiu', colaborador_nome: 'Gil Gerente', loja: 'Palmeiras' },
      { por_nome: 'Tiago TI', acao: 'retirou', colaborador_nome: 'Gil Gerente', loja: 'Palmeiras' },
    ]);
    expect(await lojasDe('ger')).toEqual([]);
  });

  test('só quem edita lê o registro', async () => {
    expect(await comoFazer('bia', 'select * from public.cartoes_responsaveis_historico')).toEqual([]);
    expect((await comoFazer('fin', 'select * from public.cartoes_responsaveis_historico')).length).toBe(0);
  });
});

describe('a tela e o banco falam das mesmas lojas e dos mesmos setores', () => {
  const sql = lerSql('cartoes-responsaveis.sql');
  test('as cinco lojas', () => {
    const lista = sql.match(/select array\[([^\]]+)\];/)![1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(lista).toEqual(LOJAS_DA_CONFERENCIA);
  });
  test('os setores que editam', () => {
    const setores = sql.match(/meu_setor\(\) in \(([^)]+)\)/)![1].split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(setores).toEqual(SETORES_QUE_EDITAM);
  });
});
