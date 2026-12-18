/**
 * O CRUZAMENTO NO BANCO (cartoes-cruzamento.sql), no Postgres local com a
 * RLS valendo: as regras da seção 5 da especificação (pela autorização,
 * sem ela, "Confirmar par") e cada tipo de divergência da seção 6, que
 * abre sozinho quando a parcela ou o extrato chega e fecha sozinho quando
 * a causa some. Dados INVENTADOS — os nomes das maquininhas são os do
 * cadastro inicial (seção 4.1), que é configuração, não dado de venda.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import { paraExtratoDoBanco, paraLinhaDoBanco, type ExtratoLido, type LinhaDoExtrato } from './extratosCartao';
import type { LinhaParcelaRsys } from './parcelasDoRsys';

let banco: BancoLocal;
const UID = {
  pal: '00000000-0000-0000-0000-0000000000d1',
  fin: '00000000-0000-0000-0000-0000000000d2',
  ger: '00000000-0000-0000-0000-0000000000d3',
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
const maisDias = (iso: string, dias: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

// ─── O RSYS ──────────────────────────────────────────────────────────────

/**
 * Uma venda inteira do RSYS: `parcelas` parcelas, a primeira vencendo em
 * `vencimento` e as outras a cada 30 dias. O id da parcela é
 * empresa-(lançamento × 10 + número), como o NumMovimento do RSYS.
 */
const venda = (
  lancamento: number,
  o: { parcelas?: number; valor?: number; vencimento: string; primeira?: number } & Partial<LinhaParcelaRsys>
): LinhaParcelaRsys[] => {
  const { parcelas = 1, valor = 100, vencimento, primeira = 1, ...resto } = o;
  return Array.from({ length: parcelas - primeira + 1 }, (_, k) => {
    const n = primeira + k;
    return {
      id: `1-${lancamento * 10 + n}`,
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
      valor_venda: valor * parcelas,
      parcelas,
      parcela: n,
      valor_parcela: valor,
      vencimento: maisDias(vencimento, 30 * k),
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
  });
};

/** O que a função de servidor faz: grava com a chave de serviço. */
const receber = async (parcelas: LinhaParcelaRsys[], removidas: string[] = []) => {
  await banco.db.exec('reset role; set role service_role;');
  try {
    await consulta(
      `select * from public.cartoes_receber_parcelas(${json(parcelas)}, array[${removidas.map((id) => `'${id}'`).join(',')}]::text[])`
    );
  } finally {
    await banco.db.exec('reset role;');
  }
};

// ─── Os extratos ─────────────────────────────────────────────────────────

const PAGSEGURO = 'PAGSEGURO 793499785';
const linha = (mudar: Partial<LinhaDoExtrato>): LinhaDoExtrato => ({
  dataVenda: '2026-11-10',
  dataPagamento: null,
  estabelecimento: PAGSEGURO,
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
const extrato = (linhas: LinhaDoExtrato[], mudar: Partial<ExtratoLido> = {}): ExtratoLido => ({
  formato: 'concil',
  cobre: 'pagamentos',
  porVenda: false,
  adquirente: 'PAGSEGURO',
  inicio: '2026-12-01',
  fim: '2026-12-31',
  estabelecimentos: [...new Set(linhas.map((l) => l.estabelecimento))].sort(),
  linhas,
  ...mudar,
});
const gravar = (quem: Quem, loja: string, e: ExtratoLido) =>
  como(quem, () =>
    consulta(`select * from public.cartoes_gravar_extrato(${json(paraExtratoDoBanco(loja, 'teste.xlsx', e))}, ${json(e.linhas.map(paraLinhaDoBanco))})`)
  );

// ─── O que ficou apontado ────────────────────────────────────────────────

interface Divergencia {
  id: string;
  loja: string;
  tipo: string;
  chave: string;
  maquininha: string | null;
  rsys: Record<string, unknown>[];
  extrato: Record<string, unknown>[];
  candidatos: Record<string, unknown>[];
  fechada_como: string | null;
}
const divergencias = (onde = 'fechada_em is null') =>
  consulta<Divergencia>(
    `select id::text, loja, tipo, chave, maquininha, rsys, extrato, candidatos, fechada_como
       from public.cartoes_divergencias where ${onde} order by tipo, chave`
  );
/** As abertas, em "tipo · lançamentos do RSYS · valores do extrato" — fácil de ler no erro. */
const resumo = async () =>
  (await divergencias()).map((d) =>
    [
      d.tipo,
      [...new Set(d.rsys.map((p) => p.lancamento_caixa))].join('+') || '-',
      d.extrato.map((l) => `${l.parcela}/${l.parcelas}=${l.valor_bruto ?? l.valor_liquido}`).join(' ') || '-',
    ].join(' · ')
  );
const pares = () =>
  consulta<{ valor: string; parcela_id: string; como: string }>(
    `select coalesce(l.valor_bruto, l.valor_liquido)::text as valor, p.parcela_id, p.como
       from public.cartoes_pares p join public.cartoes_extrato_linhas l using (extrato_id, ordem)
      order by p.parcela_id`
  );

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
      ('fin', '${UID.fin}', 'Fabio Financeiro', 'fin', 'Tesouraria', 'Pirassununga', 1, true),
      ('ger', '${UID.ger}', 'Gil Gerente',      'ger', 'Gerência',   'Palmeiras',    3, true);
    insert into public.cartoes_responsaveis (colaborador_id, loja) values ('pal', 'Palmeiras'), ('fin', 'Todas as lojas');
  `);

  // O RSYS de Pirassununga
  await receber([
    // 1001: casa pela autorização sem os zeros à esquerda (0044476 = 44476)
    ...venda(1001, { parcelas: 3, valor: 100, vencimento: '2026-12-05', autorizacao: '44476' }),
    // 1002: a mesma venda, valor diferente no extrato
    ...venda(1002, { parcelas: 2, valor: 80, vencimento: '2026-12-12', autorizacao: '555001' }),
    // 1003: lançada na Cielo, passada no PagSeguro
    ...venda(1003, { valor: 143, vencimento: '2026-12-15', autorizacao: 'ETQ001', maquininha_rsys: 'CIELO 1006601942' }),
    // 1004: 6x no RSYS, 8 parcelas no extrato
    ...venda(1004, { parcelas: 6, valor: 105, vencimento: '2026-08-20', autorizacao: '555003', data_venda: '2026-07-20' }),
    // 1005: sem autorização; a venda 9 dias longe, o vencimento a 1 dia do pagamento
    ...venda(1005, { valor: 250, vencimento: '2026-12-18', data_venda: '2026-11-20' }),
    // 1006 e 1007: iguais — o extrato não diz qual das duas
    ...venda(1006, { valor: 60, vencimento: '2026-12-22', data_venda: '2026-11-25' }),
    ...venda(1007, { valor: 60, vencimento: '2026-12-23', data_venda: '2026-11-25' }),
    // 1008: vence no meio do período do extrato e não está nele — e o RSYS marcou um aviso
    ...venda(1008, { valor: 70, vencimento: '2026-12-14', autorizacao: '555009', aviso_rsys: 'Fora do departamento da loja' }),
    // 1009: vence perto do fim do período — pode ser paga depois dele
    ...venda(1009, { valor: 90, vencimento: '2026-12-29', autorizacao: '555010' }),
    // 1010: aviso do próprio RSYS, em duas parcelas, sem extrato que a cubra: não é divergência
    ...venda(1010, { parcelas: 2, valor: 50, vencimento: '2027-01-05', maquininha_rsys: 'CIELO 1006601942', aviso_rsys: 'Sem departamento' }),
    // 1011: Credmoura, a venda inteira numa linha
    ...venda(1011, { parcelas: 4, valor: 100, vencimento: '2027-01-03', autorizacao: 'CM0001', maquininha_rsys: 'PROPIG', data_venda: '2026-12-03' }),
    // 1012: Pronto, que só traz o líquido, e a autorização pelos últimos 6 (910670288 → 670288); no RSYS com dois espaços no nome
    ...venda(1012, { parcelas: 3, valor: 100, vencimento: '2026-12-10', autorizacao: '670288', maquininha_rsys: '8  PRONTO PAVAN' }),
  ]);

  // Os extratos
  await gravar(
    'fin',
    'Pirassununga',
    extrato([
      linha({ autorizacao: '0044476', parcela: 1, parcelas: 3, valorBruto: 100, dataPagamento: '2026-12-05' }),
      linha({ autorizacao: '555001', parcela: 1, parcelas: 2, valorBruto: 85, dataPagamento: '2026-12-12' }),
      linha({ autorizacao: 'ETQ001', valorBruto: 143, dataPagamento: '2026-12-15' }),
      linha({ autorizacao: '555003', dataVenda: '2026-07-20', parcela: 5, parcelas: 8, valorBruto: 78.75, dataPagamento: '2026-12-20' }),
      linha({ autorizacao: '555003', dataVenda: '2026-07-20', parcela: 6, parcelas: 8, valorBruto: 78.75, dataPagamento: '2027-01-19' }),
      linha({ dataVenda: '2026-11-29', valorBruto: 250, dataPagamento: '2026-12-19' }),
      linha({ dataVenda: '2026-11-25', valorBruto: 60, dataPagamento: '2026-12-22' }),
      linha({ dataVenda: '2026-12-04', valorBruto: 400, dataPagamento: '2026-12-05' }),
    ])
  );
  await gravar(
    'fin',
    'Pirassununga',
    extrato(
      // O "Valor" da Credmoura é o líquido: 4,89% abaixo do bruto de R$ 400 do RSYS (Dani, 16/12/2026)
      [linha({ estabelecimento: 'CREDMOURA 44006113', autorizacao: 'CM0001', dataVenda: '2026-12-03', parcela: null, parcelas: 4, valorLiquido: 380.44 })],
      { formato: 'credmoura', cobre: 'vendas', porVenda: true, adquirente: 'CREDMOURA' }
    )
  );
  await gravar(
    'fin',
    'Pirassununga',
    extrato(
      [linha({ estabelecimento: 'PRONTO 8 - MALACHIAS E PAVA', autorizacao: '910670288', parcela: 2, parcelas: 3, valorLiquido: 97.5, dataPagamento: '2027-01-09' })],
      { formato: 'pronto', cobre: 'a_receber', adquirente: 'PRONTO', inicio: '2027-01-09', fim: '2027-01-09' }
    )
  );
}, 120_000);

describe('o cruzamento, ao chegar o extrato', () => {
  test('aponta exatamente estas divergências', async () => {
    expect(await resumo()).toEqual([
      'confirmar_par · - · 1/1=60',
      'maquininha_trocada · 1003 · 1/1=143',
      'parcelas_diferentes · 1004 · 5/8=78.75 6/8=78.75',
      'so_extrato · - · 1/1=400',
      'so_rsys · 1008 · -',
      'valor_diferente · 1002 · 1/2=85',
    ]);
  });

  test('o aviso do RSYS vem dentro da divergência da mesma venda; sozinho, não é divergência', async () => {
    const [soRsys] = await divergencias(`tipo = 'so_rsys'`);
    expect(soRsys.rsys.map((p) => [p.lancamento_caixa, p.aviso_rsys])).toEqual([[1008, 'Fora do departamento da loja']]);
    // 1010 tem aviso e nenhum extrato que a cubra
    expect((await divergencias('true')).some((d) => d.rsys.some((p) => p.lancamento_caixa === 1010))).toBe(false);
  });

  test('casa pela autorização sem os zeros à esquerda, e sem ela pelo vencimento (a venda a 9 dias)', async () => {
    expect(await pares()).toEqual([
      { valor: '100.00', parcela_id: '1-10011', como: 'autorizacao' },
      { valor: '250.00', parcela_id: '1-10051', como: 'valor' },
      { valor: '380.44', parcela_id: '1-10111', como: 'autorizacao' },
      { valor: '380.44', parcela_id: '1-10112', como: 'autorizacao' },
      { valor: '380.44', parcela_id: '1-10113', como: 'autorizacao' },
      { valor: '380.44', parcela_id: '1-10114', como: 'autorizacao' },
      { valor: '97.50', parcela_id: '1-10122', como: 'autorizacao' },
    ]);
  });

  test('parcelas diferentes: uma divergência para a venda, as duas linhas e os números de registro do RSYS', async () => {
    const [d] = await divergencias(`tipo = 'parcelas_diferentes'`);
    expect(d.extrato).toHaveLength(2);
    expect(d.rsys).toHaveLength(6);
    expect(d.rsys[0]).toMatchObject({ lancamento_caixa: 1004, duplicata: '1004/1', nf: 1004, serie: '3', pedido: 6004, usuario_rsys: 21 });
    expect(d.maquininha).toBe('PagSeguro 793499785');
  });

  test('"Confirmar par" lista as duas vendas possíveis, e nenhuma delas vira "só no RSYS"', async () => {
    const [d] = await divergencias(`tipo = 'confirmar_par'`);
    expect(d.candidatos.map((p) => p.lancamento_caixa)).toEqual([1006, 1007]);
  });

  test('cruzar de novo não duplica nem reabre nada', async () => {
    const antes = await divergencias(`true`);
    await consulta(`select public.cartoes_cruzar('Pirassununga')`);
    expect(await divergencias(`true`)).toEqual(antes);
  });

  test('a mesma linha em dois extratos que se cruzam conta uma vez — não disputa a parcela consigo mesma', async () => {
    const antes = { resumo: await resumo(), pares: await pares() };
    await gravar(
      'fin',
      'Pirassununga',
      extrato(
        [
          linha({ autorizacao: '0044476', parcela: 1, parcelas: 3, valorBruto: 100, dataPagamento: '2026-12-05' }),
          linha({ dataVenda: '2026-12-04', valorBruto: 400, dataPagamento: '2026-12-05' }),
        ],
        { inicio: '2026-12-03', fim: '2027-01-02' }
      )
    );
    expect(await consulta(`select count(*)::int as n from public.cartoes_extratos`)).toEqual([{ n: 4 }]);
    expect({ resumo: await resumo(), pares: await pares() }).toEqual(antes);
  });
});

describe('fechar', () => {
  test('fecha sozinha: a loja corrige o valor no RSYS e a parcela chega atualizada', async () => {
    await receber(venda(1002, { parcelas: 2, valor: 85, vencimento: '2026-12-12', autorizacao: '555001' }));
    const [d] = await divergencias(`tipo = 'valor_diferente'`);
    expect(d.fechada_como).toBe('corrigida');
    expect((await pares()).some((p) => p.parcela_id === '1-10021')).toBe(true);
  });

  test('confirmar o par fecha a divergência; a venda que sobrou passa a ser "só no RSYS"', async () => {
    const [d] = await divergencias(`tipo = 'confirmar_par'`);
    await como('fin', () => consulta(`select public.cartoes_confirmar_par(${d.id}, '1-10061')`));
    expect((await divergencias(`id = ${d.id}`))[0].fechada_como).toBe('par_confirmado');
    expect((await pares()).find((p) => p.parcela_id === '1-10061')?.como).toBe('confirmado');
    expect(await resumo()).toContain('so_rsys · 1007 · -');
    expect((await resumo()).some((r) => r.startsWith('confirmar_par'))).toBe(false);
  });

  test('só um dos candidatos pode ser escolhido', async () => {
    await receber(venda(1013, { valor: 61, vencimento: '2026-12-22', data_venda: '2026-11-25' }));
    await receber(venda(1014, { valor: 61, vencimento: '2026-12-23', data_venda: '2026-11-25' }));
    await gravar('fin', 'Pirassununga', extrato([linha({ dataVenda: '2026-11-25', valorBruto: 61, dataPagamento: '2026-12-22' })], { inicio: '2026-12-22', fim: '2026-12-22' }));
    const [d] = await divergencias(`tipo = 'confirmar_par' and fechada_em is null`);
    await expect(como('fin', () => consulta(`select public.cartoes_confirmar_par(${d.id}, '1-10051')`))).rejects.toThrow(/não é um dos candidatos/);
  });

  test('a ciência fecha sem motivo (Elias, 17/12/2026); a observação, se vier, fica', async () => {
    // Uma divergência inventada, aberta, para não mexer nas do cruzamento
    const [{ id }] = await consulta<{ id: number }>(
      `insert into public.cartoes_divergencias (loja, tipo, chave) values ('Pirassununga', 'so_rsys', 'ciencia:sem-motivo') returning id`
    );
    await como('fin', () => consulta(`select public.cartoes_fechar_divergencia(${id}, null)`));
    expect(await consulta(`select fechada_como, fechada_por, justificativa from public.cartoes_divergencias where id = ${id}`)).toEqual([
      { fechada_como: 'a_mao', fechada_por: 'fin', justificativa: null },
    ]);
    // Já fechada: avisa, e não fecha de novo
    await expect(como('fin', () => consulta(`select public.cartoes_fechar_divergencia(${id}, '  ')`))).rejects.toThrow(/já fechada/);
    await consulta(`delete from public.cartoes_divergencias where chave like 'ciencia:%'`);
  });

  test('ciência em lote: só as abertas das lojas que a pessoa confere, e diz quantas', async () => {
    const ids = await consulta<{ id: number; chave: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, fechada_em, fechada_como) values
        ('Pirassununga', 'so_rsys', 'ciencia:a', null, null),
        ('Pirassununga', 'so_extrato', 'ciencia:b', null, null),
        ('Pirassununga', 'so_rsys', 'ciencia:ja-fechada', now(), 'corrigida'),
        ('Palmeiras', 'so_rsys', 'ciencia:palmeiras', null, null)
      returning id, chave`);
    const lista = `array[${ids.map((x) => x.id).join(',')}]::bigint[]`;
    // Quem confere só Palmeiras: só a de Palmeiras
    expect(await como('pal', () => consulta<{ n: number }>(`select public.cartoes_dar_ciencia(${lista}) as n`))).toEqual([{ n: 1 }]);
    // Quem confere todas: as duas abertas de Pirassununga; a já fechada não muda
    expect(await como('fin', () => consulta<{ n: number }>(`select public.cartoes_dar_ciencia(${lista}, ' Taxa da maquininha ') as n`))).toEqual([{ n: 2 }]);
    expect(await consulta(`select chave, fechada_como, fechada_por, justificativa from public.cartoes_divergencias where chave like 'ciencia:%' order by chave`)).toEqual([
      { chave: 'ciencia:a', fechada_como: 'a_mao', fechada_por: 'fin', justificativa: 'Taxa da maquininha' },
      { chave: 'ciencia:b', fechada_como: 'a_mao', fechada_por: 'fin', justificativa: 'Taxa da maquininha' },
      { chave: 'ciencia:ja-fechada', fechada_como: 'corrigida', fechada_por: null, justificativa: null },
      { chave: 'ciencia:palmeiras', fechada_como: 'a_mao', fechada_por: 'pal', justificativa: null },
    ]);
    // Quem não confere nada não fecha nada
    expect(await como('ger', () => consulta<{ n: number }>(`select public.cartoes_dar_ciencia(${lista}) as n`))).toEqual([{ n: 0 }]);
    await consulta(`delete from public.cartoes_divergencias where chave like 'ciencia:%'`);
  });

  test('à mão, com observação — e o cruzamento seguinte não reabre', async () => {
    const [d] = await divergencias(`tipo = 'so_extrato'`);
    await como('fin', () => consulta(`select public.cartoes_fechar_divergencia(${d.id}, 'Estorno do extrato, venda cancelada')`));
    await consulta(`select public.cartoes_cruzar('Pirassununga')`);
    expect((await resumo()).some((r) => r.startsWith('so_extrato'))).toBe(false);
    const [fechada] = await divergencias(`id = ${d.id}`);
    expect(fechada.fechada_como).toBe('a_mao');
    expect(await consulta(`select fechada_por, fechada_por_nome, justificativa from public.cartoes_divergencias where id = ${d.id}`)).toEqual([
      { fechada_por: 'fin', fechada_por_nome: 'Fabio Financeiro', justificativa: 'Estorno do extrato, venda cancelada' },
    ]);
  });

  test('quem não confere a loja não fecha nem confirma', async () => {
    const [d] = await divergencias(`tipo = 'so_rsys'`);
    await expect(como('pal', () => consulta(`select public.cartoes_fechar_divergencia(${d.id}, 'Não é da minha loja')`))).rejects.toThrow(/não confere/);
    await expect(como('ger', () => consulta(`select public.cartoes_fechar_divergencia(${d.id}, 'Não é da minha loja')`))).rejects.toThrow(/não confere/);
  });
});

describe('quem vê', () => {
  test('cada um lê só as divergências das lojas que confere', async () => {
    // Palmeiras: a venda que o extrato do período não trouxe
    await receber(venda(2001, { loja: 'Palmeiras', empresa: 15, maquininha_rsys: '796358055 PAGBANK PA', vencimento: '2026-12-10' }));
    await gravar('pal', 'Palmeiras', extrato([linha({ estabelecimento: 'PAGSEGURO 796358055', valorBruto: 999, dataPagamento: '2026-12-20' })]));
    const lojas = (quem: Quem) => como(quem, () => consulta<{ loja: string }>(`select distinct loja from public.cartoes_divergencias order by 1`));
    expect(await lojas('pal')).toEqual([{ loja: 'Palmeiras' }]);
    expect(await lojas('fin')).toEqual([{ loja: 'Palmeiras' }, { loja: 'Pirassununga' }]);
    expect(await lojas('ger')).toEqual([]);
  });

  test('ninguém grava direto nas tabelas do cruzamento', async () => {
    await como('fin', async () => {
      await expect(consulta(`update public.cartoes_divergencias set fechada_em = now(), fechada_como = 'a_mao'`)).resolves.toEqual([]);
      await consulta(`delete from public.cartoes_pares`);
      await expect(consulta(`insert into public.cartoes_maquininhas (loja, nome) values ('Palmeiras', 'X')`)).rejects.toThrow(/row-level security/);
    });
    expect((await divergencias()).length).toBeGreaterThan(0);
    expect((await pares()).length).toBeGreaterThan(0);
  });

  test('o cruzamento não é chamado de fora', async () => {
    await expect(como('fin', () => consulta(`select public.cartoes_cruzar('Pirassununga')`))).rejects.toThrow(/permission denied/);
  });
});

describe('o pagamento casa pelo vencimento (a venda 30564 de Palmeiras, 12/12/2026)', () => {
  test('a parcela paga antes do que o RSYS mandou não vira "Confirmar par" com as outras parcelas da venda, nem "só no extrato"', async () => {
    // 6x vendida em 01/08; o RSYS só mandou da 4/6 em diante (vencem a partir de 29/11)
    await receber(
      venda(2002, { loja: 'Palmeiras', empresa: 15, parcelas: 6, valor: 44.83, data_venda: '2026-08-01', vencimento: '2026-08-31', maquininha_rsys: '796358055 PAGBANK PA' }).slice(3)
    );
    await gravar(
      'pal',
      'Palmeiras',
      extrato([linha({ estabelecimento: 'PAGSEGURO 796358055', dataVenda: '2026-08-01', parcela: 3, parcelas: 6, valorBruto: 44.83, dataPagamento: '2026-10-30' })], {
        inicio: '2026-10-30',
        fim: '2026-10-30',
      })
    );
    const palmeiras = await divergencias(`loja = 'Palmeiras' and fechada_em is null`);
    expect(palmeiras.filter((d) => d.tipo === 'confirmar_par')).toEqual([]);
    expect(palmeiras.some((d) => d.extrato.some((l) => l.valor_bruto === 44.83))).toBe(false);
    // O que o RSYS cobre continua conferido: a linha de R$ 999 paga em 20/12 segue "só no extrato"
    expect(palmeiras.map((d) => d.tipo).sort()).toEqual(['so_extrato', 'so_rsys']);
  });

  test('com o pagamento perto do vencimento, casa mesmo com a venda longe', async () => {
    await gravar(
      'pal',
      'Palmeiras',
      extrato([linha({ estabelecimento: 'PAGSEGURO 796358055', dataVenda: '2026-08-20', parcela: 4, parcelas: 6, valorBruto: 44.83, dataPagamento: '2026-12-01' })], {
        inicio: '2026-12-01',
        fim: '2026-12-01',
      })
    );
    expect((await pares()).filter((p) => p.parcela_id.startsWith('1-2002'))).toEqual([{ valor: '44.83', parcela_id: '1-20024', como: 'valor' }]);
  });

  test('o extrato de vendas, sem data de pagamento, casa pela venda a até 3 dias', async () => {
    await receber(venda(2003, { loja: 'Palmeiras', empresa: 15, valor: 77, data_venda: '2026-12-02', vencimento: '2027-01-01', maquininha_rsys: '796358055 PAGBANK PA' }));
    await gravar(
      'pal',
      'Palmeiras',
      extrato([linha({ estabelecimento: 'PAGSEGURO 796358055', dataVenda: '2026-12-04', valorBruto: 77 })], { cobre: 'vendas', inicio: '2026-12-04', fim: '2026-12-04' })
    );
    expect((await pares()).filter((p) => p.parcela_id.startsWith('1-2003'))).toEqual([{ valor: '77.00', parcela_id: '1-20031', como: 'valor' }]);
  });
});

describe('as maquininhas', () => {
  test('o cadastro inicial é o da seção 4.1', async () => {
    expect(await consulta(`select loja, nome from public.cartoes_maquininhas order by loja, nome`)).toEqual([
      { loja: 'Palmeiras', nome: 'PagSeguro 796358055' },
      { loja: 'Pirassununga', nome: 'Credmoura' },
      { loja: 'Pirassununga', nome: 'PagSeguro 793499785' },
      { loja: 'Pirassununga', nome: 'Pronto 8' },
    ]);
  });

  test('"Todas as lojas" é a mesma pergunta em cartoes_confiro_todas e em cartoes_meu_acesso', async () => {
    for (const quem of ['pal', 'fin', 'ger'] as Quem[]) {
      const [r] = await como(quem, () =>
        consulta<{ a: boolean; b: boolean }>(`select public.cartoes_confiro_todas() as a, (select todas from public.cartoes_meu_acesso()) as b`)
      );
      expect(r.a).toBe(r.b);
    }
  });

  test('só quem confere todas as lojas mantém; o nome repetido na loja é recusado', async () => {
    const salvar = (quem: Quem, nome: string, extrato: string[], rsys: string[]) =>
      como(quem, () => consulta(`select public.cartoes_salvar_maquininha(null, 'Pirassununga', '${nome}', array[${extrato.map((n) => `'${n}'`)}]::text[], array[${rsys.map((n) => `'${n}'`)}]::text[])`));
    await expect(salvar('pal', 'Cielo', ['CIELO 1'], ['CIELO 1006601942'])).rejects.toThrow(/todas as lojas/);
    await expect(salvar('fin', 'Outra', ['pagseguro  793499785'], ['X'])).rejects.toThrow(/PagSeguro 793499785/);
  });

  test('o nome que falta aparece na lista; cadastrado, a linha entra no cruzamento', async () => {
    await gravar('fin', 'Pirassununga', extrato([linha({ estabelecimento: 'PAGSEGURO 111', dataVenda: '2026-12-08', valorBruto: 33, dataPagamento: '2026-12-09' })], { inicio: '2026-12-09', fim: '2026-12-09' }));
    expect((await resumo()).some((r) => r.includes('33.00'))).toBe(false);
    const faltam = await como('fin', () => consulta<{ lado: string; nome: string }>(`select lado, nome from public.cartoes_nomes_sem_maquininha() where loja = 'Pirassununga'`));
    expect(faltam).toContainEqual({ lado: 'extrato', nome: 'PAGSEGURO 111' });
    expect(await como('pal', () => consulta(`select * from public.cartoes_nomes_sem_maquininha()`))).toEqual([]);

    const [m] = await consulta<{ id: string }>(`select id::text from public.cartoes_maquininhas where nome = 'PagSeguro 793499785'`);
    await como('fin', () =>
      consulta(`select public.cartoes_salvar_maquininha(${m.id}, 'Pirassununga', 'PagSeguro 793499785',
                  array['PAGSEGURO 793499785', 'PAGSEGURO 111'], array['793499785 PAG B PAVA', 'PAGBANK'])`)
    );
    expect(await resumo()).toContain('so_extrato · - · 1/1=33');
  });
});

test('duas linhas com a mesma autorização disputando uma parcela: não escolhe — as duas vão para "Confirmar par"', async () => {
  await receber(venda(1015, { valor: 20, vencimento: '2026-12-16', autorizacao: '555011' }));
  await gravar(
    'fin',
    'Pirassununga',
    extrato(
      [
        linha({ autorizacao: '555011', nsu: '1', valorBruto: 20, dataPagamento: '2026-12-16' }),
        linha({ autorizacao: '555011', nsu: '2', valorBruto: 20, dataPagamento: '2026-12-16' }),
      ],
      { inicio: '2026-12-16', fim: '2026-12-16' }
    )
  );
  expect((await resumo()).filter((r) => r.endsWith('=20'))).toEqual(['confirmar_par · - · 1/1=20', 'confirmar_par · - · 1/1=20']);
  expect((await pares()).some((p) => p.parcela_id === '1-10151')).toBe(false);
});

describe('a venda cancelada na maquininha (Elias, 16/12/2026)', () => {
  const cancelamentos = (linhas: LinhaDoExtrato[], inicio: string, fim: string) =>
    extrato(
      linhas.map((l) => ({ ...l, evento: 'CANCELAMENTO' })),
      { formato: 'concil_cancelamentos', cobre: 'cancelamentos', inicio, fim }
    );
  /** As abertas que mostram a venda */
  const daVenda = async (lancamento: number, onde?: string) =>
    (await divergencias(onde)).filter((d) => d.rsys.some((p) => p.lancamento_caixa === lancamento));

  test('o RSYS ainda tem a venda: "Cancelada na maquininha", com as parcelas — e elas não viram "só no RSYS"', async () => {
    // Vence dentro do extrato de pagamentos de dezembro: sem o cancelamento, seria "só no RSYS"
    await receber(venda(3101, { parcelas: 2, valor: 216, vencimento: '2026-12-10', autorizacao: '4V5ECX' }));
    await gravar(
      'fin',
      'Pirassununga',
      cancelamentos(
        [
          linha({ autorizacao: '4V5ECX', parcela: 1, parcelas: 2, valorBruto: 216, valorLiquido: 211.14, dataPagamento: '2026-11-10' }),
          linha({ autorizacao: '4V5ECX', parcela: 2, parcelas: 2, valorBruto: 216, valorLiquido: 211.14, dataPagamento: '2026-11-10' }),
        ],
        '2026-11-01',
        '2026-11-30'
      )
    );
    const ds = await daVenda(3101);
    expect(ds.map((d) => [d.tipo, d.rsys.length, d.extrato.map((l) => `${l.parcela}/${l.parcelas}=${l.valor_bruto}`).join(' ')])).toEqual([
      ['cancelada_na_maquininha', 2, '1/2=216 2/2=216'],
    ]);
    // O "só no RSYS" que abriu quando as parcelas chegaram fechou sozinho
    // — como "cancelada": ninguém corrigiu o RSYS (Elias, 17/12/2026)
    expect((await daVenda(3101, 'fechada_em is not null')).map((d) => [d.tipo, d.fechada_como])).toEqual([['so_rsys', 'cancelada']]);
  });

  test('cancelada também no RSYS: a divergência fecha sozinha', async () => {
    await receber([], ['1-31011', '1-31012']);
    const [d] = await divergencias(`tipo = 'cancelada_na_maquininha'`);
    expect(d.fechada_como).toBe('corrigida'); // aqui sim: o RSYS foi corrigido
  });

  test('o RSYS sem a venda: nada — nem "só no extrato"', async () => {
    await gravar('fin', 'Pirassununga', cancelamentos([linha({ autorizacao: 'ZZZ999', valorBruto: 31, dataPagamento: '2026-12-10' })], '2026-12-10', '2026-12-10'));
    expect((await divergencias()).some((d) => d.extrato.some((l) => l.autorizacao === 'ZZZ999'))).toBe(false);
  });

  test('sem autorização não procura a venda pelo valor: um débito qualquer apontaria a venda errada', async () => {
    await receber(venda(3102, { valor: 64.9, vencimento: '2026-12-11', data_venda: '2026-12-11' }));
    await gravar('fin', 'Pirassununga', cancelamentos([linha({ dataVenda: '2026-12-11', valorBruto: 64.9, dataPagamento: '2026-12-11' })], '2026-12-11', '2026-12-11'));
    const ds = await divergencias();
    expect(ds.some((d) => d.tipo === 'cancelada_na_maquininha')).toBe(false);
    expect(ds.some((d) => d.extrato.some((l) => l.valor_bruto === 64.9))).toBe(false);
  });

  test('na dúvida não aponta: a autorização em duas vendas, ou a venda de outra maquininha, não é "Cancelada na maquininha"', async () => {
    await receber([
      ...venda(3106, { valor: 70, vencimento: '2026-12-12', autorizacao: 'DUP001' }),
      ...venda(3107, { valor: 70, vencimento: '2026-12-13', autorizacao: 'DUP001' }),
      ...venda(3108, { valor: 80, vencimento: '2026-12-14', autorizacao: 'OUT001', maquininha_rsys: 'CIELO 1006601942' }),
    ]);
    await gravar(
      'fin',
      'Pirassununga',
      cancelamentos([linha({ autorizacao: 'DUP001', valorBruto: 70 }), linha({ autorizacao: 'OUT001', valorBruto: 80 })], '2026-10-01', '2026-10-31')
    );
    expect((await divergencias()).filter((d) => d.tipo === 'cancelada_na_maquininha')).toEqual([]);
  });

  test('o pagamento sem venda no RSYS ("só no extrato") que o cancelamento anula fecha como "cancelada", não "corrigida" (a 4V5ECU, 17/12/2026)', async () => {
    const l = { autorizacao: 'CXP003', dataVenda: '2026-12-02', parcela: 1, parcelas: 2, valorBruto: 33.3, dataPagamento: '2026-12-02' };
    await gravar('fin', 'Pirassununga', extrato([linha(l), linha({ ...l, parcela: 2 })], { inicio: '2026-12-02', fim: '2026-12-02' }));
    const abertas = await divergencias(`tipo = 'so_extrato' and fechada_em is null and extrato->0->>'autorizacao' = 'CXP003'`);
    expect(abertas).toHaveLength(2);
    await gravar('fin', 'Pirassununga', cancelamentos([linha(l), linha({ ...l, parcela: 2 })], '2026-08-01', '2026-08-31'));
    const fechadas = await divergencias(`id in (${abertas.map((d) => d.id).join(',')})`);
    expect(fechadas.map((d) => d.fechada_como)).toEqual(['cancelada', 'cancelada']);
  });

  test('o delta do "cancelada" passa a "cancelada" a "só no extrato" que fechou antes como "corrigida" — e só ela', async () => {
    const l = { autorizacao: 'CXP003', dataVenda: '2026-12-02', parcela: 1, parcelas: 2, valorBruto: 33.3, dataPagamento: '2026-12-02' };
    // Como a produção ficou: fechadas como "corrigida" pelo cruzamento de antes
    await banco.db.exec(`update public.cartoes_divergencias set fechada_como = 'corrigida' where fechada_como = 'cancelada'`);
    // E uma que fechou corrigida de verdade: o pagamento sem cancelamento nenhum
    const [outra] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, extrato, fechada_em, fechada_como)
      values ('Pirassununga', 'so_extrato', 'so_extrato:outra', ${json([{ estabelecimento: PAGSEGURO, autorizacao: 'NADA01', data_venda: l.dataVenda, parcela: 1, parcelas: 2, valor_bruto: 33.3 }])}, now(), 'corrigida')
      returning id::text`);
    await banco.db.exec(lerSql('cartoes-fechada-cancelada.sql'));
    expect((await divergencias(`extrato->0->>'autorizacao' = '${l.autorizacao}'`)).map((d) => d.fechada_como)).toEqual(['cancelada', 'cancelada']);
    expect((await divergencias(`id = ${outra.id}`))[0].fechada_como).toBe('corrigida');
  });

  test('o cancelamento num arquivo e o mesmo pagamento em outro, subido depois: não é "a mesma linha em dois extratos"', async () => {
    await receber(venda(3109, { valor: 216, vencimento: '2026-12-18', autorizacao: 'CXP001' }));
    const l = { autorizacao: 'CXP001', valorBruto: 216, dataPagamento: '2026-12-18' };
    await gravar('fin', 'Pirassununga', cancelamentos([linha(l)], '2026-09-01', '2026-09-30'));
    await gravar('fin', 'Pirassununga', extrato([linha(l)], { inicio: '2026-12-18', fim: '2026-12-18' }));
    expect((await daVenda(3109)).map((d) => d.tipo)).toEqual(['cancelada_na_maquininha']);
    expect((await pares()).some((p) => p.parcela_id === '1-31091')).toBe(false);
  });

  test('o crédito e o débito da mesma parcela no mesmo extrato (Sipag) se anulam: a parcela do RSYS é a cancelada', async () => {
    await receber(venda(3103, { parcelas: 10, primeira: 8, valor: 165.14, data_venda: '2026-03-21', vencimento: '2026-12-16', autorizacao: '946861' }));
    const parcela = { dataVenda: '2026-03-21', autorizacao: '946861', parcela: 8, parcelas: 10, valorBruto: 165.14, dataPagamento: '2026-12-16' };
    await gravar('fin', 'Pirassununga', extrato([linha(parcela), linha({ ...parcela, evento: 'CANCELAMENTO' })], { inicio: '2026-12-16', fim: '2026-12-16' }));
    const ds = await daVenda(3103);
    expect(ds.map((d) => [d.tipo, d.rsys.map((p) => p.parcela), d.extrato.length])).toEqual([['cancelada_na_maquininha', [8], 1]]);
    expect((await pares()).some((p) => p.parcela_id.startsWith('1-3103'))).toBe(false);
    expect((await divergencias()).some((d) => d.tipo === 'so_extrato' && d.extrato.some((l) => l.valor_bruto === 165.14))).toBe(false);
  });

  test('o pagamento recusado (Pronto) não casa: a parcela fica "só no RSYS", e a linha não é "só no extrato"', async () => {
    await receber(venda(3104, { valor: 47.5, vencimento: '2026-12-17', autorizacao: 'RC0001' }));
    await gravar(
      'fin',
      'Pirassununga',
      extrato([linha({ autorizacao: 'RC0001', valorBruto: 47.5, dataPagamento: '2026-12-17', evento: 'RECUSADO' })], { inicio: '2026-12-17', fim: '2026-12-17' })
    );
    expect((await pares()).some((p) => p.parcela_id === '1-31041')).toBe(false);
    expect((await daVenda(3104)).map((d) => [d.tipo, d.fechada_como])).toEqual([['so_rsys', null]]);
    expect((await divergencias()).some((d) => d.tipo === 'so_extrato' && d.extrato.some((l) => l.valor_bruto === 47.5))).toBe(false);
  });

  test('o delta: aceita os formatos novos, cadastra o nome do Pronto e a Sipag com os nomes do RSYS que têm "SIPAG"', async () => {
    await receber(venda(3105, { valor: 12, vencimento: '2026-12-20', maquininha_rsys: '1-SIPAG TESTE' }));
    await banco.db.exec(lerSql('cartoes-cancelamentos-pronto-sipag.sql'));
    await banco.db.exec(lerSql('cartoes-cancelamentos-pronto-sipag.sql')); // de novo: não duplica
    expect(
      await consulta(`select nome, no_extrato, no_rsys from public.cartoes_maquininhas where loja = 'Pirassununga' and nome in ('Pronto 8', 'Sipag') order by nome`)
    ).toEqual([
      { nome: 'Pronto 8', no_extrato: ['PRONTO 8 - MALACHIAS E PAVA', 'PRONTO 8 - MALACHIAS E PAVAN LTDA EPP'], no_rsys: ['8 PRONTO PAVAN', 'PRONTO'] },
      { nome: 'Sipag', no_extrato: ['SIPAG CB-114903170001'], no_rsys: ['1-SIPAG TESTE'] },
    ]);
    // O extrato da Sipag entra e casa com a parcela da maquininha nova
    await gravar(
      'fin',
      'Pirassununga',
      extrato([linha({ estabelecimento: 'SIPAG CB-114903170001', valorBruto: 12, dataPagamento: '2026-12-20' })], {
        formato: 'sipag',
        adquirente: 'SIPAG',
        inicio: '2026-12-20',
        fim: '2026-12-20',
      })
    );
    expect((await pares()).filter((p) => p.parcela_id === '1-31051')).toEqual([{ valor: '12.00', parcela_id: '1-31051', como: 'valor' }]);
  });
});

describe('a autorização digitada errada no RSYS (Elias, 17/12/2026)', () => {
  /** As divergências abertas em que a venda (lançamento) ou a linha (valor) aparece. */
  const tocam = async (lancamento: number, valor: number) =>
    (await divergencias()).filter(
      (d) => d.rsys.some((p) => p.lancamento_caixa === lancamento) || d.extrato.some((l) => (l.valor_bruto ?? l.valor_liquido) === valor)
    );
  const pagamento = (autorizacao: string | null, valorBruto: number, dataPagamento: string) =>
    linha({ autorizacao, valorBruto, dataPagamento, dataVenda: '2026-11-10' });

  test('mesma maquininha, parcela, valor e vencimento, outra autorização: uma "Autorização divergente" com as duas — não "só no extrato" e "só no RSYS"', async () => {
    await receber(venda(4001, { valor: 61.37, vencimento: '2026-12-10', autorizacao: '731905' }));
    await gravar('fin', 'Pirassununga', extrato([pagamento('731906', 61.37, '2026-12-11')], { inicio: '2026-12-11', fim: '2026-12-11' }));
    const ds = await tocam(4001, 61.37);
    expect(ds.map((d) => [d.tipo, d.extrato.map((l) => l.autorizacao), d.rsys.map((p) => p.autorizacao)])).toEqual([
      ['autorizacao_divergente', ['731906'], ['731905']],
    ]);
    expect((await pares()).some((p) => p.parcela_id === '1-40011')).toBe(false);
  });

  test('a loja corrige a autorização no RSYS: casa pela autorização e a divergência fecha como "corrigida"', async () => {
    const [aberta] = await tocam(4001, 61.37);
    await receber(venda(4001, { valor: 61.37, vencimento: '2026-12-10', autorizacao: '731906' }));
    expect(await tocam(4001, 61.37)).toEqual([]);
    expect((await pares()).filter((p) => p.parcela_id === '1-40011')).toEqual([{ valor: '61.37', parcela_id: '1-40011', como: 'autorizacao' }]);
    expect((await divergencias(`id = ${aberta.id}`))[0].fechada_como).toBe('corrigida');
  });

  test('só pega a sobra: não tira o par de quem casa pelo valor sem autorização', async () => {
    // A linha sem autorização casa com a 4002 pelo valor; a de autorização
    // desconhecida, com o mesmo valor, sobra — e "só no extrato" como antes
    await receber(venda(4002, { valor: 52.1, vencimento: '2026-12-12', autorizacao: 'P40020' }));
    await gravar(
      'fin',
      'Pirassununga',
      extrato([pagamento(null, 52.1, '2026-12-12'), pagamento('XX9999', 52.1, '2026-12-12')], { inicio: '2026-12-12', fim: '2026-12-12' })
    );
    expect((await pares()).filter((p) => p.parcela_id === '1-40021')).toEqual([{ valor: '52.10', parcela_id: '1-40021', como: 'valor' }]);
    expect((await tocam(4002, 52.1)).map((d) => [d.tipo, d.extrato.map((l) => l.autorizacao)])).toEqual([['so_extrato', ['XX9999']]]);
  });

  test('na dúvida não aponta: duas vendas do RSYS servem — "só no extrato" e "só no RSYS", como antes', async () => {
    await receber([
      ...venda(4003, { valor: 47.77, vencimento: '2026-12-14', autorizacao: 'AA0001' }),
      ...venda(4004, { valor: 47.77, vencimento: '2026-12-14', autorizacao: 'BB0002' }),
    ]);
    await gravar('fin', 'Pirassununga', extrato([pagamento('CC0003', 47.77, '2026-12-14')], { inicio: '2026-12-14', fim: '2026-12-14' }));
    const tipos = [...(await tocam(4003, 47.77)), ...(await tocam(4004, 0))].map((d) => d.tipo).sort();
    expect(tipos).toEqual(['so_extrato', 'so_rsys', 'so_rsys']);
  });

  test('o delta apaga a "só no extrato" que virou "Autorização divergente" — e só ela', async () => {
    await receber(venda(4005, { valor: 38.9, vencimento: '2026-12-16', autorizacao: '482070' }));
    await gravar('fin', 'Pirassununga', extrato([pagamento('482170', 38.9, '2026-12-16')], { inicio: '2026-12-16', fim: '2026-12-16' }));
    const [nova] = await tocam(4005, 38.9);
    expect(nova.tipo).toBe('autorizacao_divergente');
    // Como a produção está: a mesma linha aberta como "só no extrato"; e outra, de controle
    const [velha] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, extrato)
      select loja, 'so_extrato', 'so_extrato:velha', extrato from public.cartoes_divergencias where id = ${nova.id}
      returning id::text`);
    const [controle] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, extrato)
      values ('Pirassununga', 'so_extrato', 'so_extrato:controle', ${json([{ estabelecimento: PAGSEGURO, autorizacao: 'NADA02', valor_bruto: 38.9 }])})
      returning id::text`);
    await banco.db.exec(lerSql('cartoes-autorizacao-divergente.sql'));
    expect(await divergencias(`id = ${velha.id}`)).toEqual([]);
    expect((await divergencias(`id = ${controle.id}`))[0].fechada_como).toBe('corrigida');
    expect((await divergencias(`id = ${nova.id}`))[0].fechada_como).toBeNull();
  });

  test('a distância entre autorizações: trocado, a mais ou a menos conta 1', async () => {
    const pares: [string, string, number][] = [
      ['731906', '731905', 1],
      ['K7O2PX', 'K702PXX', 2],
      ['KITTEN', 'SITTING', 3],
      ['ABC', '', 3],
      ['', 'AB', 2],
      ['908172', 'ZZ1111', 5], // o 1 da 4ª posição é o mesmo
    ];
    for (const [a, b, n] of pares) {
      const [r] = await consulta<{ n: number }>(`select public.cartoes_distancia('${a}', '${b}') as n`);
      expect([a, b, r.n]).toEqual([a, b, n]);
    }
  });

  test('autorizações nada parecidas: não afirma — pergunta "É a mesma venda?", com a venda sugerida', async () => {
    await receber(venda(4006, { valor: 87.13, vencimento: '2026-12-18', autorizacao: '640118' }));
    await gravar('fin', 'Pirassununga', extrato([pagamento('Q7XK2M', 87.13, '2026-12-18')], { inicio: '2026-12-18', fim: '2026-12-18' }));
    const ds = await tocam(4006, 87.13);
    expect(ds.map((d) => [d.tipo, d.extrato.map((l) => l.autorizacao), d.candidatos.map((p) => p.id)])).toEqual([
      ['mesma_venda', ['Q7XK2M'], ['1-40061']],
    ]);
    // A venda sugerida não fica também "só no RSYS"
    expect((await divergencias()).some((d) => d.tipo === 'so_rsys' && d.rsys.some((p) => p.lancamento_caixa === 4006))).toBe(false);
  });

  test('"Sim, é a mesma venda": vira "Autorização divergente"; corrigido o RSYS, casa e fecha como "corrigida"', async () => {
    const [pergunta] = await tocam(4006, 87.13);
    await como('fin', () => consulta(`select public.cartoes_confirmar_par(${pergunta.id}, '1-40061')`));
    expect((await divergencias(`id = ${pergunta.id}`))[0].fechada_como).toBe('par_confirmado');
    const [aberta] = await tocam(4006, 87.13);
    expect([aberta.tipo, aberta.extrato[0].autorizacao, aberta.rsys[0].autorizacao]).toEqual(['autorizacao_divergente', 'Q7XK2M', '640118']);
    expect((await pares()).some((p) => p.parcela_id === '1-40061')).toBe(false);

    await receber(venda(4006, { valor: 87.13, vencimento: '2026-12-18', autorizacao: 'Q7XK2M' }));
    expect(await tocam(4006, 87.13)).toEqual([]);
    expect((await pares()).filter((p) => p.parcela_id === '1-40061')).toEqual([{ valor: '87.13', parcela_id: '1-40061', como: 'confirmado' }]);
    expect((await divergencias(`id = ${aberta.id}`))[0].fechada_como).toBe('corrigida');
  });

  test('"Não é": a linha volta a "só no extrato", a venda a "só no RSYS" — e não é sugerida de novo', async () => {
    await receber(venda(4007, { valor: 93.41, vencimento: '2026-12-19', autorizacao: '557210' }));
    await gravar('fin', 'Pirassununga', extrato([pagamento('W3HN8B', 93.41, '2026-12-19')], { inicio: '2026-12-19', fim: '2026-12-19' }));
    const [pergunta] = await tocam(4007, 93.41);
    expect(pergunta.tipo).toBe('mesma_venda');
    await como('fin', () => consulta(`select public.cartoes_recusar_par(${pergunta.id}, '1-40071')`));
    expect((await divergencias(`id = ${pergunta.id}`))[0].fechada_como).toBe('a_mao');
    const depois = async () => (await tocam(4007, 93.41)).map((d) => d.tipo).sort();
    expect(await depois()).toEqual(['so_extrato', 'so_rsys']);
    // Outro cruzamento qualquer não traz a pergunta de volta
    await receber(venda(4007, { valor: 93.41, vencimento: '2026-12-19', autorizacao: '557210', usuario_rsys: 22 }));
    expect(await depois()).toEqual(['so_extrato', 'so_rsys']);
  });

  test('"Não é" só responde à pergunta: na escolha entre candidatos, recusa', async () => {
    const [escolha] = await divergencias(`tipo = 'confirmar_par' and fechada_em is null`);
    expect(escolha).toBeTruthy();
    const candidato = String(escolha.candidatos[0].id);
    await expect(como('fin', () => consulta(`select public.cartoes_recusar_par(${escolha.id}, '${candidato}')`))).rejects.toThrow(/não encontrada/);
    await expect(como('pal', () => consulta(`select public.cartoes_recusar_par(${escolha.id}, '${candidato}')`))).rejects.toThrow(/não encontrada/);
  });

  test('o delta da pergunta apaga a "Autorização divergente" que virou "É a mesma venda?" — e só ela', async () => {
    await receber(venda(4008, { valor: 71.29, vencimento: '2026-12-20', autorizacao: 'ZZ1111' }));
    await gravar('fin', 'Pirassununga', extrato([pagamento('908172', 71.29, '2026-12-20')], { inicio: '2026-12-20', fim: '2026-12-20' }));
    const [pergunta] = await tocam(4008, 71.29);
    expect(pergunta.tipo).toBe('mesma_venda');
    // Como a produção está: a mesma linha aberta como "Autorização divergente"; e outra, de controle
    const [velha] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, extrato)
      select loja, 'autorizacao_divergente', 'autorizacao_divergente:velha', extrato from public.cartoes_divergencias where id = ${pergunta.id}
      returning id::text`);
    const [controle] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, extrato)
      values ('Pirassununga', 'autorizacao_divergente', 'autorizacao_divergente:controle', ${json([{ estabelecimento: PAGSEGURO, autorizacao: 'NADA03', valor_bruto: 71.29 }])})
      returning id::text`);
    await banco.db.exec(lerSql('cartoes-mesma-venda.sql'));
    expect(await divergencias(`id = ${velha.id}`)).toEqual([]);
    expect((await divergencias(`id = ${controle.id}`))[0].fechada_como).toBe('corrigida');
    expect((await divergencias(`id = ${pergunta.id}`))[0].fechada_como).toBeNull();
  });
});

describe('Pirassununga são duas empresas (Elias, 17/12/2026)', () => {
  /* Empresa 1 e empresa 7, CNPJs diferentes, numa loja do CONECTA. As duas
     lançaram o PagSeguro como "PAGBANK"; cada uma tem a sua conta. */
  const maquininhas = () =>
    consulta<{ nome: string; empresa: number | null; no_rsys: string[] }>(
      `select nome, empresa, no_rsys from public.cartoes_maquininhas where loja = 'Pirassununga' and nome like 'PagSeguro%' order by nome`
    );
  const salvar = (nome: string, extrato: string, rsys: string[], empresa: number | null, id: string | null = null) =>
    como('fin', () =>
      consulta(`select public.cartoes_salvar_maquininha(${id ?? 'null'}, 'Pirassununga', '${nome}', array['${extrato}'],
                  array[${rsys.map((n) => `'${n}'`)}]::text[], ${empresa ?? 'null'})`)
    );

  test('o delta dá a empresa 1 à PagSeguro 793499785 e cadastra a 793499823 da empresa 7; rodar de novo não muda', async () => {
    await banco.db.exec(lerSql('cartoes-empresa-da-maquininha.sql'));
    await banco.db.exec(lerSql('cartoes-empresa-da-maquininha.sql'));
    expect(await maquininhas()).toEqual([
      { nome: 'PagSeguro 793499785', empresa: 1, no_rsys: ['793499785 PAG B PAVA', 'PAGBANK'] },
      { nome: 'PagSeguro 793499823', empresa: 7, no_rsys: ['793499823 PAG B RT', 'PAGBANK'] },
    ]);
  });

  test('o mesmo nome do RSYS em duas maquininhas só quando cada uma tem a sua empresa', async () => {
    const [m] = await consulta<{ id: string }>(`select id::text from public.cartoes_maquininhas where nome = 'PagSeguro 793499823'`);
    const rsys = ['793499823 PAG B RT', 'PAGBANK'];
    const ext = 'PAGSEGURO 793499823';
    await expect(salvar('PagSeguro 793499823', ext, rsys, 1, m.id)).rejects.toThrow(/PagSeguro 793499785/);
    await expect(salvar('PagSeguro 793499823', ext, rsys, null, m.id)).rejects.toThrow(/PagSeguro 793499785/);
    await expect(salvar('Outra da loja 7', 'OUTRA 7', ['PAGBANK'], 7)).rejects.toThrow(/PagSeguro 793499823/);
    await expect(salvar('PagSeguro 793499823', ext, rsys, 0, m.id)).rejects.toThrow(/Empresa inválida/);
    await salvar('PagSeguro 793499823', ext, rsys, 7, m.id);
    expect((await maquininhas()).map((x) => x.empresa)).toEqual([1, 7]);
  });

  test('"PAGBANK" da empresa 7 vai para a PagSeguro da loja 7; o da empresa 1 segue na da loja 1', async () => {
    await receber([
      // empresa 1: casa com o extrato da 793499785
      ...venda(5001, { valor: 51.13, vencimento: '2027-02-10', autorizacao: 'AB5001', maquininha_rsys: 'PAGBANK' }),
      // empresa 7: é da 793499823, que não tem extrato — não é procurada no da loja 1
      ...venda(5002, { valor: 52.13, vencimento: '2027-02-12', autorizacao: 'AB5002', maquininha_rsys: 'PAGBANK', empresa: 7, departamento: '04' }),
      // empresa 1, fora do extrato: "só no RSYS" (o controle)
      ...venda(5003, { valor: 53.13, vencimento: '2027-02-14', autorizacao: 'AB5003', maquininha_rsys: 'PAGBANK' }),
      // empresa 7 com o nome que só a 793499785 tem: o RSYS disse que foi nela
      ...venda(5004, { valor: 54.13, vencimento: '2027-02-16', autorizacao: 'AB5004', maquininha_rsys: '793499785 PAG B PAVA', empresa: 7, departamento: '04' }),
    ]);
    await gravar('fin', 'Pirassununga', extrato([linha({ autorizacao: 'AB5001', valorBruto: 51.13, dataPagamento: '2027-02-10' })], { inicio: '2027-02-01', fim: '2027-02-28' }));
    const minhas = (await divergencias()).filter((d) => d.rsys.some((p) => Number(p.lancamento_caixa) >= 5001 && Number(p.lancamento_caixa) <= 5004));
    expect(minhas.map((d) => `${d.tipo} · ${d.rsys.map((p) => p.lancamento_caixa).join('+')}`).sort()).toEqual(['so_rsys · 5003', 'so_rsys · 5004']);
    expect((await pares()).filter((p) => p.parcela_id === '1-50011')).toHaveLength(1);
  });
});

describe('apagar as fechadas (Elias, 17/12/2026)', () => {
  /* Para não acumularem na aba Fechadas. A fechada à mão fica: é a linha
     dela que impede o cruzamento de abri-la de novo. */
  const criar = async (chave: string, como: string | null) => {
    const [d] = await consulta<{ id: string }>(`
      insert into public.cartoes_divergencias (loja, tipo, chave, fechada_em, fechada_como)
      values ('Pirassununga', 'so_rsys', '${chave}', ${como ? 'now()' : 'null'}, ${como ? `'${como}'` : 'null'})
      returning id::text`);
    return d.id;
  };

  test('só as fechadas como corrigida, cancelada ou par confirmado saem; a à mão e a aberta ficam', async () => {
    const ids = {
      corrigida: await criar('apagar:corrigida', 'corrigida'),
      cancelada: await criar('apagar:cancelada', 'cancelada'),
      par: await criar('apagar:par', 'par_confirmado'),
      mao: await criar('apagar:mao', 'a_mao'),
      aberta: await criar('apagar:aberta', null),
    };
    const lista = `array[${Object.values(ids).join(',')}]::bigint[]`;
    await expect(como('pal', () => consulta(`select public.cartoes_apagar_fechadas(${lista})`))).rejects.toThrow(/todas as lojas/);
    const [r] = await como('fin', () => consulta<{ n: number }>(`select public.cartoes_apagar_fechadas(${lista}) as n`));
    expect(r.n).toBe(3);
    expect((await consulta<{ chave: string }>(`select chave from public.cartoes_divergencias where chave like 'apagar:%' order by chave`)).map((x) => x.chave)).toEqual([
      'apagar:aberta',
      'apagar:mao',
    ]);
    await consulta(`delete from public.cartoes_divergencias where chave like 'apagar:%'`); // não sobra para os testes seguintes
  });

  test('a lista da tela (FECHADAS_QUE_SE_APAGAM) é a mesma da função do banco', async () => {
    const { FECHADAS_QUE_SE_APAGAM } = await import('./divergenciasCartao');
    const sql = lerSql('cartoes-cruzamento.sql');
    const i = sql.indexOf('create or replace function public.cartoes_apagar_fechadas(');
    const corpo = sql.slice(i, sql.indexOf('\n$$;', i));
    const doBanco = [...(corpo.match(/fechada_como in \(([^)]*)\)/)?.[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
    expect(doBanco).toEqual([...FECHADAS_QUE_SE_APAGAM].sort());
  });
});

test('o delta mais novo traz o mesmo cruzamento do cartoes-cruzamento.sql; os já rodados não trazem cruzamento nenhum', () => {
  /* A função mora nos dois arquivos: o delta é o que se roda, a origem é a
     que monta o banco do zero. Texto diferente e vence o último rodado. */
  const trecho = (sql: string, nome = 'cartoes_cruzar') => {
    const i = sql.indexOf(`create or replace function public.${nome}(`);
    return i < 0 ? '' : sql.slice(i, sql.indexOf('\n$$;', i) + 4);
  };
  const origem = trecho(lerSql('cartoes-cruzamento.sql'));
  expect(origem.length).toBeGreaterThan(5000);
  expect(origem).not.toContain("'aviso_rsys'");
  expect(origem).toContain("'cancelada_na_maquininha'");
  expect(origem).toContain("then 'cancelada' else 'corrigida'");
  expect(origem).toContain("'autorizacao_divergente'");
  expect(origem).toContain("'mesma_venda'");
  expect(origem).toContain('k.empresa is not distinct from x.empresa');
  expect(origem).toContain('array[l.extrato_id]');
  // O cruzamento que anota os extratos, e as funções da conclusão (cartoes-conferencias.sql)
  for (const nome of ['cartoes_cruzar', 'cartoes_andamento_dos_extratos', 'cartoes_concluir_conferencia']) {
    const daOrigem = trecho(lerSql('cartoes-cruzamento.sql'), nome);
    expect(daOrigem.length).toBeGreaterThan(300);
    expect([nome, trecho(lerSql('cartoes-conferencias.sql'), nome)]).toEqual([nome, daOrigem]);
  }
  const delta = lerSql('cartoes-empresa-da-maquininha.sql');
  for (const nome of ['cartoes_distancia', 'cartoes_confirmar_par', 'cartoes_recusar_par', 'cartoes_salvar_maquininha']) {
    const daOrigem = trecho(lerSql('cartoes-cruzamento.sql'), nome);
    expect(daOrigem.length).toBeGreaterThan(300);
    expect([nome, trecho(delta, nome)]).toEqual([nome, daOrigem]);
  }
  const apagar = trecho(lerSql('cartoes-cruzamento.sql'), 'cartoes_apagar_fechadas');
  expect(apagar.length).toBeGreaterThan(300);
  expect(trecho(lerSql('cartoes-apagar-fechadas.sql'), 'cartoes_apagar_fechadas')).toBe(apagar);
  // A ciência: a origem e o delta que a criou
  for (const nome of ['cartoes_dar_ciencia', 'cartoes_fechar_divergencia']) {
    const daOrigem = trecho(lerSql('cartoes-cruzamento.sql'), nome);
    expect(daOrigem.length).toBeGreaterThan(200);
    expect([nome, trecho(lerSql('cartoes-ciencia.sql'), nome)]).toEqual([nome, daOrigem]);
  }
  expect(trecho(lerSql('cartoes-cruzamento.sql'), 'cartoes_fechar_divergencia')).not.toContain('Escreva o motivo');
  // Rodar um delta já rodado de novo não pode voltar a regra velha
  for (const f of [
    'cartoes-avisos-so-na-divergencia.sql',
    'cartoes-pagamento-pelo-vencimento.sql',
    'cartoes-cancelamentos-pronto-sipag.sql',
    'cartoes-fechada-cancelada.sql',
    'cartoes-autorizacao-divergente.sql',
    'cartoes-mesma-venda.sql',
    'cartoes-empresa-da-maquininha.sql',
  ]) {
    expect(lerSql(f)).not.toContain('create or replace function public.cartoes_cruzar');
  }
});

test('o delta dos avisos apaga as divergências "aviso do RSYS" de antes e tira o tipo da lista', async () => {

  // O banco como a produção estava: a lista aceitava o tipo, com avisos abertos e fechados
  await banco.db.exec(`
    alter table public.cartoes_divergencias drop constraint cartoes_divergencias_tipo_check;
    insert into public.cartoes_divergencias (loja, tipo, chave) values ('Palmeiras', 'aviso_rsys', 'aviso_rsys:15-1:Sem departamento');
    insert into public.cartoes_divergencias (loja, tipo, chave, fechada_em, fechada_como)
      values ('Pirassununga', 'aviso_rsys', 'aviso_rsys:1-1:Sem departamento', now(), 'a_mao');
  `);
  const antes = (await resumo()).filter((r) => !r.startsWith('aviso_rsys'));
  await banco.db.exec(lerSql('cartoes-avisos-so-na-divergencia.sql'));
  expect(await consulta(`select count(*)::int as n from public.cartoes_divergencias where tipo = 'aviso_rsys'`)).toEqual([{ n: 0 }]);
  expect(await resumo()).toEqual(antes);
  await expect(
    banco.db.exec(`insert into public.cartoes_divergencias (loja, tipo, chave) values ('Palmeiras', 'aviso_rsys', 'x')`)
  ).rejects.toThrow(/check/);
});

test('um erro no cruzamento não derruba o recebimento: fica anotado', async () => {
  await banco.db.exec(`create or replace function public.cartoes_cruzar(p_loja text) returns void language plpgsql as $$
    begin raise exception 'quebrado de propósito'; end $$`);
  await receber(venda(3001, { valor: 10, vencimento: '2026-12-10' }));
  expect(await consulta(`select count(*)::int as n from public.cartoes_parcelas where lancamento_caixa = 3001`)).toEqual([{ n: 1 }]);
  expect(await consulta(`select erro from public.cartoes_cruzamentos where loja = 'Pirassununga'`)).toEqual([{ erro: 'quebrado de propósito' }]);
});
