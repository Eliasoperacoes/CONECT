/**
 * A CONFERÊNCIA É O EXTRATO (Elias, 17/12/2026), no Postgres local com a RLS
 * valendo: o cruzamento anota em cada divergência de que extrato ela é; a
 * conferência só se conclui com todas fechadas, guarda o relatório e as
 * divergências dela não voltam a contar. Dados INVENTADOS.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import { paraExtratoDoBanco, paraLinhaDoBanco, type ExtratoLido, type LinhaDoExtrato } from './extratosCartao';
import type { LinhaParcelaRsys } from './parcelasDoRsys';

let banco: BancoLocal;
const UID = {
  pal: '00000000-0000-0000-0000-0000000000e1',
  fin: '00000000-0000-0000-0000-0000000000e2',
};
type Quem = keyof typeof UID;

const consulta = async <T = Record<string, unknown>>(sql: string): Promise<T[]> => (await banco.db.query<T>(sql)).rows;
const como = async <T>(quem: Quem, fazer: () => Promise<T>): Promise<T> => {
  await banco.como(UID[quem]);
  try {
    return await fazer();
  } finally {
    await banco.como(null);
  }
};
const json = (v: unknown) => `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`;

const parcela = (lancamento: number, o: Partial<LinhaParcelaRsys> & { vencimento: string; valor: number }): LinhaParcelaRsys => {
  const { valor, ...resto } = o;
  return {
    id: `1-${lancamento * 10 + 1}`,
    loja: 'Pirassununga',
    empresa: 1,
    departamento: '01',
    maquininha_rsys: '793499785 PAG B PAVA',
    forma_pagamento: 'PAGBANK VISA CREDITO',
    bandeira: 'Visa',
    tipo: 'credito',
    autorizacao: null,
    data_venda: '2026-11-10',
    lancado_em: '2026-11-10T10:00:00',
    valor_venda: valor,
    parcelas: 1,
    parcela: 1,
    valor_parcela: valor,
    taxa: 0,
    lancamento_caixa: lancamento,
    duplicata: `${lancamento}/1`,
    nf: lancamento,
    serie: '3',
    pedido: lancamento + 5000,
    usuario_rsys: 21,
    aviso_rsys: null,
    ...resto,
  };
};
const receber = async (parcelas: LinhaParcelaRsys[]) => {
  await banco.db.exec('reset role; set role service_role;');
  try {
    await consulta(`select * from public.cartoes_receber_parcelas(${json(parcelas)}, array[]::text[])`);
  } finally {
    await banco.db.exec('reset role;');
  }
};

const linha = (mudar: Partial<LinhaDoExtrato>): LinhaDoExtrato => ({
  dataVenda: '2026-11-10',
  dataPagamento: null,
  estabelecimento: 'PAGSEGURO 793499785',
  terminal: null,
  bandeira: 'VISA',
  tipo: 'credito',
  nsu: null,
  autorizacao: null,
  parcela: 1,
  parcelas: 1,
  valorBruto: null,
  taxa: null,
  valorLiquido: null,
  evento: null,
  ...mudar,
});
const extrato = (linhas: LinhaDoExtrato[], inicio: string, fim: string): ExtratoLido => ({
  formato: 'concil',
  cobre: 'pagamentos',
  porVenda: false,
  adquirente: 'PAGSEGURO',
  inicio,
  fim,
  estabelecimentos: [...new Set(linhas.map((l) => l.estabelecimento))].sort(),
  linhas,
});
/** Grava e devolve o id do extrato. */
const gravar = async (e: ExtratoLido, arquivo: string): Promise<string> => {
  const [r] = await como('fin', () =>
    consulta<{ extrato: string }>(
      `select * from public.cartoes_gravar_extrato(${json(paraExtratoDoBanco('Pirassununga', arquivo, e))}, ${json(e.linhas.map(paraLinhaDoBanco))})`
    )
  );
  return r.extrato;
};

interface Linha {
  lanc: number | null;
  valor: string | null;
  tipo: string;
  extratos: string[];
  conferencia_id: number | null;
  fechada_como: string | null;
}
/** Cada divergência com o lançamento do RSYS (ou o valor do extrato) que a identifica. */
const divergencias = () =>
  consulta<Linha>(
    `select (d.rsys->0->>'lancamento_caixa')::int as lanc, d.extrato->0->>'valor_bruto' as valor, d.tipo,
            d.extratos::text[] as extratos, d.conferencia_id::int as conferencia_id, d.fechada_como
       from public.cartoes_divergencias d order by d.tipo, lanc, valor`
  );
const andamento = (quem: Quem) =>
  como(quem, () =>
    consulta<{ extrato_id: string; divergencias: number; abertas: number; cruzado: boolean; conferencia_id: number | null }>(
      `select extrato_id::text, divergencias, abertas, cruzado, conferencia_id::int from public.cartoes_andamento_dos_extratos() order by extrato_id`
    )
  );
const concluir = (quem: Quem, extratoId: string) =>
  como(quem, () => consulta<{ id: number }>(`select public.cartoes_concluir_conferencia('${extratoId}')::int as id`));
const darCienciaATodas = (onde = 'true') =>
  como('fin', () =>
    consulta(
      `select public.cartoes_dar_ciencia(array(select id from public.cartoes_divergencias where fechada_em is null and ${onde}), 'conferido')`
    )
  );

let dezembro = '';
let janeiro = '';

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
    grant usage on schema public to service_role;
  `);
  for (const f of ['cartoes-responsaveis.sql', 'cartoes-parcelas.sql', 'cartoes-extratos.sql', 'cartoes-cruzamento.sql']) {
    await banco.db.exec(lerSql(f));
  }
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ${Object.values(UID).map((u) => `('${u}')`).join(', ')};
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('pal', '${UID.pal}', 'Paula Palmeiras',  'pal', 'Caixas',     'Palmeiras',    1, true),
      ('fin', '${UID.fin}', 'Fabio Financeiro', 'fin', 'Tesouraria', 'Pirassununga', 1, true);
    insert into public.cartoes_responsaveis (colaborador_id, loja) values ('pal', 'Palmeiras'), ('fin', 'Todas as lojas');
  `);

  await receber([
    parcela(2001, { valor: 100, vencimento: '2026-12-05', autorizacao: 'A2001' }), // casa
    parcela(2002, { valor: 80, vencimento: '2026-12-12', autorizacao: 'A2002' }), // valor diferente
    parcela(2003, { valor: 70, vencimento: '2026-12-14', autorizacao: 'A2003' }), // só no RSYS, no período de dezembro
    parcela(2004, { valor: 90, vencimento: '2027-01-15', autorizacao: 'A2004' }), // só no RSYS, no período de janeiro
  ]);
  dezembro = await gravar(
    extrato(
      [
        linha({ autorizacao: 'A2001', valorBruto: 100, dataPagamento: '2026-12-05' }),
        linha({ autorizacao: 'A2002', valorBruto: 85, dataPagamento: '2026-12-12' }),
        linha({ autorizacao: 'X9999', valorBruto: 400, dataPagamento: '2026-12-20', dataVenda: '2026-12-01' }), // só no extrato
      ],
      '2026-12-01',
      '2026-12-31'
    ),
    'dezembro.xlsx'
  );
  janeiro = await gravar(
    extrato([linha({ autorizacao: 'A7777', valorBruto: 33, dataPagamento: '2027-01-10', dataVenda: '2026-12-10' })], '2027-01-01', '2027-01-31'),
    'janeiro.xlsx'
  );
}, 120_000);

describe('de que extrato é cada divergência', () => {
  test('a das linhas, pelo extrato delas; a "só no RSYS", pelo extrato que cobre o vencimento', async () => {
    const d = await divergencias();
    const de = (tipo: string, chave: number | string) =>
      d.find((x) => x.tipo === tipo && (x.lanc === chave || x.valor === chave))?.extratos;
    expect(de('valor_diferente', 2002)).toEqual([dezembro]);
    expect(de('so_extrato', '400.00')).toEqual([dezembro]);
    expect(de('so_extrato', '33.00')).toEqual([janeiro]);
    expect(de('so_rsys', 2003)).toEqual([dezembro]);
    expect(de('so_rsys', 2004)).toEqual([janeiro]);
    expect(d).toHaveLength(5);
  });

  test('o andamento: quantas são de cada extrato e quantas estão abertas; só a loja que a pessoa confere', async () => {
    const porId = Object.fromEntries((await andamento('fin')).map((a) => [a.extrato_id, a]));
    expect(porId[dezembro]).toMatchObject({ divergencias: 3, abertas: 3, cruzado: true, conferencia_id: null });
    expect(porId[janeiro]).toMatchObject({ divergencias: 2, abertas: 2, cruzado: true, conferencia_id: null });
    expect(await andamento('pal')).toEqual([]);
  });
});

describe('concluir a conferência', () => {
  test('com divergência aberta, não conclui — e diz quantas faltam', async () => {
    await expect(concluir('fin', dezembro)).rejects.toThrow(/Faltam 3 divergências sem ciência/);
  });

  test('quem não confere a loja não conclui', async () => {
    await darCienciaATodas(`'${dezembro}' = any (extratos)`);
    await expect(concluir('pal', dezembro)).rejects.toThrow(/não confere/);
  });

  test('sem o cruzamento com o extrato (deu erro), não conclui', async () => {
    await consulta(`update public.cartoes_cruzamentos set erro = 'quebrou' where loja = 'Pirassununga'`);
    try {
      await expect(concluir('fin', dezembro)).rejects.toThrow(/ainda não rodou/);
    } finally {
      await consulta(`update public.cartoes_cruzamentos set erro = null where loja = 'Pirassununga'`);
    }
  });

  test('todas com ciência: conclui, guarda o relatório e marca as divergências', async () => {
    const [{ id }] = await concluir('fin', dezembro);
    const [c] = await consulta<{ extrato_id: string; arquivo: string; concluida_por_nome: string; relatorio: { casadas: number; divergencias: Record<string, unknown>[] } }>(
      `select extrato_id::text, arquivo, concluida_por_nome, relatorio from public.cartoes_conferencias where id = ${id}`
    );
    expect(c).toMatchObject({ extrato_id: dezembro, arquivo: 'dezembro.xlsx', concluida_por_nome: 'Fabio Financeiro' });
    expect(c.relatorio.casadas).toBe(1);
    expect(c.relatorio.divergencias.map((d) => [d.tipo, d.fechada_como, d.fechada_por_nome, d.justificativa].join(' · ')).sort()).toEqual([
      'so_extrato · a_mao · Fabio Financeiro · conferido',
      'so_rsys · a_mao · Fabio Financeiro · conferido',
      'valor_diferente · a_mao · Fabio Financeiro · conferido',
    ]);
    const marcadas = (await divergencias()).filter((d) => d.conferencia_id === id).map((d) => d.tipo).sort();
    expect(marcadas).toEqual(['so_extrato', 'so_rsys', 'valor_diferente']);
    // O de janeiro segue intocado
    expect((await divergencias()).filter((d) => d.extratos.includes(janeiro)).every((d) => d.conferencia_id === null && d.fechada_como === null)).toBe(true);
  });

  test('o andamento mostra a concluída, e as divergências dela não contam mais', async () => {
    const [a] = (await andamento('fin')).filter((x) => x.extrato_id === dezembro);
    expect(a).toMatchObject({ divergencias: 0, abertas: 0 });
    expect(a.conferencia_id).not.toBeNull();
  });

  test('concluída uma vez, não conclui de novo', async () => {
    await expect(concluir('fin', dezembro)).rejects.toThrow(/já foi concluída/);
  });

  test('cruzar de novo não tira a divergência da conferência', async () => {
    const antes = await divergencias();
    await consulta(`select public.cartoes_cruzar('Pirassununga')`);
    expect(await divergencias()).toEqual(antes);
  });

  test('ninguém grava direto na conferência: só a função', async () => {
    await expect(
      como('fin', () => consulta(`update public.cartoes_conferencias set relatorio = '{}'::jsonb returning id`))
    ).resolves.toEqual([]);
    await expect(
      como('fin', () => consulta(`insert into public.cartoes_conferencias (loja, formato, adquirente, estabelecimentos, inicio, fim, arquivo, linhas, enviado_em, relatorio)
        values ('Pirassununga', 'concil', 'X', 'X', '2026-12-01', '2026-12-31', 'x', 1, now(), '{}')`))
    ).rejects.toThrow(/row-level security/);
    expect(await como('pal', () => consulta(`select id from public.cartoes_conferencias`))).toEqual([]);
    expect(await como('fin', () => consulta(`select id from public.cartoes_conferencias`))).toHaveLength(1);
  });
});

describe('a ciência acompanha o extrato até a conclusão', () => {
  test('subir de novo o mesmo período: a divergência com ciência passa para o extrato novo', async () => {
    await darCienciaATodas(`'${janeiro}' = any (extratos) and tipo = 'so_rsys'`);
    const novo = await gravar(
      extrato([linha({ autorizacao: 'A7777', valorBruto: 33, dataPagamento: '2027-01-10', dataVenda: '2026-12-10' })], '2027-01-01', '2027-01-31'),
      'janeiro-de-novo.xlsx'
    );
    const d = await divergencias();
    expect(d.find((x) => x.tipo === 'so_rsys' && x.lanc === 2004)).toMatchObject({ fechada_como: 'a_mao', extratos: [novo] });
    // A aberta é do extrato novo (a substituição apaga as linhas antes de gravar: a do antigo fechou como "corrigida")
    const de33 = d.filter((x) => x.tipo === 'so_extrato' && x.valor === '33.00');
    expect(de33.map((x) => `${x.fechada_como ?? 'aberta'} · ${x.extratos[0] === novo ? 'do novo' : 'do antigo'}`).sort()).toEqual([
      'aberta · do novo',
      'corrigida · do antigo',
    ]);
    janeiro = novo;
  });

  test('apagar o extrato não apaga a conferência concluída', async () => {
    await como('fin', () => consulta(`select public.cartoes_apagar_extrato('${dezembro}')`));
    expect(await consulta(`select extrato_id, arquivo from public.cartoes_conferencias`)).toEqual([
      { extrato_id: null, arquivo: 'dezembro.xlsx' },
    ]);
  });
});
