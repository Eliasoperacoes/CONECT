/**
 * AS PARCELAS DO RSYS NO BANCO (cartoes-parcelas.sql), no Postgres local
 * com a RLS valendo: gravar pelo id sem duplicar, apagar as removidas, o
 * lote inteiro ou nada; só o servidor grava; cada um lê só as lojas que
 * confere. Dados INVENTADOS.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import type { LinhaParcelaRsys } from './parcelasDoRsys';

let banco: BancoLocal;
const UID = {
  rh: '00000000-0000-0000-0000-0000000000b1',
  pal: '00000000-0000-0000-0000-0000000000b2',
  fin: '00000000-0000-0000-0000-0000000000b3',
  ger: '00000000-0000-0000-0000-0000000000b4',
};

const consulta = async <T = Record<string, unknown>>(sql: string): Promise<T[]> => (await banco.db.query<T>(sql)).rows;

const parcela = (mudar: Partial<LinhaParcelaRsys> = {}): LinhaParcelaRsys => ({
  id: '1-900001',
  loja: 'Pirassununga',
  empresa: 1,
  departamento: '01',
  maquininha_rsys: '000000001 MAQUININHA TESTE',
  forma_pagamento: 'TESTE MASTER CREDITO',
  bandeira: 'Master',
  tipo: 'credito',
  autorizacao: '123456',
  data_venda: '2026-11-20',
  lancado_em: '2026-11-20T10:15:00',
  valor_venda: 300,
  parcelas: 3,
  parcela: 1,
  valor_parcela: 100,
  vencimento: '2026-12-21',
  taxa: 2.5,
  lancamento_caixa: 111111,
  duplicata: '222222/1',
  nf: 222222,
  serie: '3',
  pedido: 333333,
  usuario_rsys: 7,
  aviso_rsys: null,
  ...mudar,
});

/** O que a função de servidor faz: chama a gravação com a chave de serviço. */
const receber = async (parcelas: LinhaParcelaRsys[], removidas: string[] = []) => {
  await banco.db.exec('reset role; set role service_role;');
  try {
    const [r] = await consulta<{ gravadas: number; removidas: number }>(
      `select * from public.cartoes_receber_parcelas('${JSON.stringify(parcelas).replace(/'/g, "''")}'::jsonb, array[${removidas
        .map((id) => `'${id}'`)
        .join(',')}]::text[])`
    );
    return r;
  } finally {
    await banco.db.exec('reset role;');
  }
};

const guardadas = () => consulta<{ id: string; valor_parcela: string }>('select id, valor_parcela from public.cartoes_parcelas order by id');

const idsQueVe = async (quem: keyof typeof UID) => {
  await banco.como(UID[quem]);
  try {
    return (await consulta<{ id: string }>('select id from public.cartoes_parcelas order by id')).map((r) => r.id);
  } finally {
    await banco.como(null);
  }
};

beforeAll(async () => {
  banco = await montarBancoLocal();
  // Como no Supabase: o logado e o servidor alcançam o que é criado; quem decide é a RLS e o grant
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
    grant usage on schema public to service_role;
  `);
  await banco.db.exec(lerSql('cartoes-responsaveis.sql'));
  await banco.db.exec(lerSql('cartoes-parcelas.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ${Object.values(UID).map((u) => `('${u}')`).join(', ')};
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('rh',  '${UID.rh}',  'Rita RH',          'rh',  'RH',         'Pirassununga', 2, true),
      ('pal', '${UID.pal}', 'Paula Palmeiras',  'pal', 'Caixas',     'Palmeiras',    1, true),
      ('fin', '${UID.fin}', 'Fabio Financeiro', 'fin', 'Tesouraria', 'Pirassununga', 1, true),
      ('ger', '${UID.ger}', 'Gil Gerente',      'ger', 'Gerência',   'Palmeiras',    3, true);
    insert into public.cartoes_responsaveis (colaborador_id, loja) values ('pal', 'Palmeiras'), ('fin', 'Todas as lojas');
  `);
}, 120_000); // montar o banco local passa do limite padrão com a máquina ocupada

describe('o recebimento', () => {
  test('grava pelo id; o mesmo lote de novo não duplica', async () => {
    const lote = [parcela(), parcela({ id: '1-900002', parcela: 2, vencimento: '2027-01-20' })];
    expect(await receber(lote)).toEqual({ gravadas: 2, removidas: 0 });
    expect(await receber(lote)).toEqual({ gravadas: 2, removidas: 0 });
    expect((await guardadas()).map((p) => p.id)).toEqual(['1-900001', '1-900002']);
  });

  test('a parcela corrigida no RSYS é atualizada, e só ela anda o "alterada_em"', async () => {
    await banco.db.exec(`update public.cartoes_parcelas set alterada_em = '2026-01-01T00:00:00Z'`);
    await receber([parcela({ valor_parcela: 110 }), parcela({ id: '1-900002', parcela: 2, vencimento: '2027-01-20' })]);
    const linhas = await consulta<{ id: string; valor_parcela: string; mudou: boolean }>(
      `select id, valor_parcela, alterada_em > '2026-01-02' as mudou from public.cartoes_parcelas order by id`
    );
    expect(linhas).toEqual([
      { id: '1-900001', valor_parcela: '110.00', mudou: true },
      { id: '1-900002', valor_parcela: '100.00', mudou: false },
    ]);
  });

  test('"removidas" apaga pelo id; id que não existe não é erro', async () => {
    expect(await receber([], ['1-900002', '1-123'])).toEqual({ gravadas: 0, removidas: 1 });
    expect((await guardadas()).map((p) => p.id)).toEqual(['1-900001']);
  });

  test('o lote é um só: uma linha que o banco recusa não deixa gravar nenhuma', async () => {
    // A função de servidor já barra isso antes; aqui é a última trava
    await expect(receber([parcela({ id: '1-900003' }), parcela({ id: '1-900004', loja: 'Leme' })])).rejects.toThrow();
    expect((await guardadas()).map((p) => p.id)).toEqual(['1-900001']);
  });
});

describe('quem grava e quem lê', () => {
  test('ninguém logado chama a gravação — nem o RH', async () => {
    await banco.como(UID.rh);
    try {
      await expect(consulta(`select public.cartoes_receber_parcelas('[]'::jsonb, '{}')`)).rejects.toThrow(/permission denied/);
    } finally {
      await banco.como(null);
    }
  });

  test('ninguém logado grava, muda ou apaga parcela direto na tabela', async () => {
    await banco.como(UID.fin);
    try {
      await expect(
        consulta(
          `insert into public.cartoes_parcelas (id, loja, empresa, maquininha_rsys, data_venda, parcela, valor_parcela, vencimento)
           values ('1-1', 'Pirassununga', 1, 'X', '2026-11-01', 1, 1, '2026-12-01')`
        )
      ).rejects.toThrow(/row-level security/);
      await consulta(`update public.cartoes_parcelas set valor_parcela = 1`);
      await consulta(`delete from public.cartoes_parcelas`);
    } finally {
      await banco.como(null);
    }
    // Sem regra de mudança, o update e o delete não alcançam linha nenhuma
    expect(await guardadas()).toEqual([{ id: '1-900001', valor_parcela: '110.00' }]);
  });

  test('cada um lê só as lojas que confere', async () => {
    await receber([
      parcela({ id: '15-700001', loja: 'Palmeiras', empresa: 15, autorizacao: null }),
      parcela({ id: '19-700002', loja: 'Santa Rita', empresa: 19 }),
    ]);
    expect(await idsQueVe('pal')).toEqual(['15-700001']);
    expect(await idsQueVe('fin')).toEqual(['1-900001', '15-700001', '19-700002']);
    // Fora da lista não vê nada — nem o Gerente da loja, nem o RH que edita a lista
    expect(await idsQueVe('ger')).toEqual([]);
    expect(await idsQueVe('rh')).toEqual([]);
  });
});
