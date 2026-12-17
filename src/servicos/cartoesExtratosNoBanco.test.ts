/**
 * OS EXTRATOS NO BANCO (cartoes-extratos.sql), no Postgres local com a RLS
 * valendo: cada um grava, lê e apaga só os das lojas que confere; o mesmo
 * período da mesma maquininha substitui; ninguém grava direto na tabela; o
 * número do cartão não tem onde ficar. E a prévia da tela
 * (`extratosSubstituidos`) concorda com o banco. Dados INVENTADOS.
 */
import { beforeAll, describe, expect, test } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';
import {
  extratosSubstituidos,
  paraExtratoDoBanco,
  paraLinhaDoBanco,
  type ExtratoEnviado,
  type ExtratoLido,
  type LinhaDoExtrato,
} from './extratosCartao';

let banco: BancoLocal;
const UID = {
  pal: '00000000-0000-0000-0000-0000000000c1',
  fin: '00000000-0000-0000-0000-0000000000c2',
  ger: '00000000-0000-0000-0000-0000000000c3',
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

const linha = (mudar: Partial<LinhaDoExtrato> = {}): LinhaDoExtrato => ({
  dataVenda: '2026-11-03',
  dataPagamento: '2026-12-03',
  estabelecimento: 'PAGSEGURO 000000002',
  terminal: 'T1',
  bandeira: 'VISA',
  tipo: 'credito',
  nsu: '111',
  autorizacao: 'A1',
  parcela: 1,
  parcelas: 1,
  valorBruto: 50,
  taxa: 2.5,
  valorLiquido: 48.75,
  evento: 'PAGAMENTO',
  ...mudar,
});
const extrato = (mudar: Partial<ExtratoLido> = {}): ExtratoLido => ({
  formato: 'concil',
  cobre: 'pagamentos',
  porVenda: false,
  adquirente: 'PAGSEGURO',
  inicio: '2026-12-01',
  fim: '2026-12-09',
  estabelecimentos: ['PAGSEGURO 000000002'],
  linhas: [linha(), linha({ nsu: '222', valorBruto: 70 })],
  ...mudar,
});

const gravar = (quem: Quem, loja: string, e: ExtratoLido) =>
  como(quem, async () => {
    const [r] = await consulta<{ extrato: string; substituidos: number }>(
      `select * from public.cartoes_gravar_extrato(${json(paraExtratoDoBanco(loja, 'teste.xlsx', e))}, ${json(e.linhas.map(paraLinhaDoBanco))})`
    );
    return r;
  });

const enviados = () =>
  consulta<{ id: string; loja: string; formato: string; estabelecimentos: string; inicio: string; fim: string; linhas: number }>(
    `select id, loja, formato, estabelecimentos, inicio::text, fim::text, linhas from public.cartoes_extratos order by enviado_em, inicio`
  );

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  await banco.db.exec(lerSql('cartoes-responsaveis.sql'));
  await banco.db.exec(lerSql('cartoes-extratos.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ${Object.values(UID).map((u) => `('${u}')`).join(', ')};
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('pal', '${UID.pal}', 'Paula Palmeiras',  'pal', 'Caixas',     'Palmeiras',    1, true),
      ('fin', '${UID.fin}', 'Fabio Financeiro', 'fin', 'Tesouraria', 'Pirassununga', 1, true),
      ('ger', '${UID.ger}', 'Gil Gerente',      'ger', 'Gerência',   'Palmeiras',    3, true);
    insert into public.cartoes_responsaveis (colaborador_id, loja) values ('pal', 'Palmeiras'), ('fin', 'Todas as lojas');
  `);
}, 120_000); // montar o banco local passa do limite padrão com a máquina ocupada

describe('gravar', () => {
  test('quem confere a loja grava o extrato e as linhas, com quem enviou', async () => {
    const r = await gravar('pal', 'Palmeiras', extrato());
    expect(r.substituidos).toBe(0);
    const [e] = await consulta(`select loja, linhas, enviado_por, enviado_por_nome, estabelecimentos from public.cartoes_extratos`);
    expect(e).toEqual({ loja: 'Palmeiras', linhas: 2, enviado_por: 'pal', enviado_por_nome: 'Paula Palmeiras', estabelecimentos: 'PAGSEGURO 000000002' });
    const linhas = await consulta(`select ordem, loja, nsu, valor_bruto from public.cartoes_extrato_linhas order by ordem`);
    expect(linhas).toEqual([
      { ordem: 1, loja: 'Palmeiras', nsu: '111', valor_bruto: '50.00' },
      { ordem: 2, loja: 'Palmeiras', nsu: '222', valor_bruto: '70.00' },
    ]);
  });

  test('loja que não confere: recusado — nem o Gerente da loja, que não está na lista', async () => {
    await expect(gravar('pal', 'Pirassununga', extrato())).rejects.toThrow(/não confere os cartões de Pirassununga/);
    await expect(gravar('ger', 'Palmeiras', extrato())).rejects.toThrow(/não confere/);
    expect(await enviados()).toHaveLength(1);
  });

  test('ninguém grava direto na tabela', async () => {
    await como('fin', async () => {
      await expect(
        consulta(`insert into public.cartoes_extratos (loja, formato, cobre, adquirente, estabelecimentos, inicio, fim, arquivo, linhas)
                  values ('Palmeiras', 'concil', 'pagamentos', 'X', 'X', '2026-12-01', '2026-12-02', 'x', 0)`)
      ).rejects.toThrow(/row-level security/);
      await consulta(`delete from public.cartoes_extrato_linhas`);
    });
    expect(await consulta(`select count(*)::int as n from public.cartoes_extrato_linhas`)).toEqual([{ n: 2 }]);
  });

  test('não há coluna onde caiba o número do cartão', async () => {
    const cols = await consulta<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name in ('cartoes_extratos', 'cartoes_extrato_linhas')`
    );
    expect(cols.map((c) => c.column_name).filter((c) => /cartao|card|pan/.test(c))).toEqual([]);
  });
});

describe('o mesmo período substitui', () => {
  /** O que a prévia da tela diz, com a lista do banco agora. */
  const previa = async (loja: string, e: ExtratoLido) =>
    extratosSubstituidos(
      loja,
      e,
      (await enviados()).map((r) => ({ ...r, formato: r.formato as ExtratoEnviado['formato'] }) as unknown as ExtratoEnviado)
    ).length;

  test('subir de novo o mesmo arquivo: substitui, sem duplicar linha', async () => {
    const novo = extrato({ linhas: [linha({ nsu: '333' })] });
    expect(await previa('Palmeiras', novo)).toBe(1);
    expect((await gravar('pal', 'Palmeiras', novo)).substituidos).toBe(1);
    expect((await enviados()).map((e) => e.linhas)).toEqual([1]);
    expect(await consulta(`select nsu from public.cartoes_extrato_linhas`)).toEqual([{ nsu: '333' }]);
  });

  test('um período maior que contém o antigo substitui; um que só se cruza, não', async () => {
    const mes = extrato({ inicio: '2026-12-01', fim: '2026-12-31' });
    expect(await previa('Palmeiras', mes)).toBe(1);
    expect((await gravar('pal', 'Palmeiras', mes)).substituidos).toBe(1);

    const cruzado = extrato({ inicio: '2026-12-20', fim: '2027-01-10' });
    expect(await previa('Palmeiras', cruzado)).toBe(0);
    expect((await gravar('pal', 'Palmeiras', cruzado)).substituidos).toBe(0);
    expect((await enviados()).map((e) => `${e.inicio}..${e.fim}`)).toEqual(['2026-12-01..2026-12-31', '2026-12-20..2027-01-10']);
  });

  test('outra maquininha, outro formato ou outra loja, no mesmo período: não substitui', async () => {
    const casos: [string, ExtratoLido][] = [
      ['Palmeiras', extrato({ inicio: '2026-12-01', fim: '2026-12-31', estabelecimentos: ['PAGSEGURO 000000003'] })],
      ['Palmeiras', extrato({ inicio: '2026-12-01', fim: '2026-12-31', formato: 'pronto', cobre: 'a_receber' })],
      ['Santa Rita', extrato({ inicio: '2026-12-01', fim: '2026-12-31' })],
    ];
    for (const [loja, e] of casos) {
      expect(await previa(loja, e)).toBe(0);
      expect((await gravar('fin', loja, e)).substituidos).toBe(0);
    }
    expect(await enviados()).toHaveLength(5);
  });
});

describe('ler e apagar', () => {
  test('cada um lê só as lojas que confere', async () => {
    const lojasVistas = (quem: Quem) =>
      como(quem, async () => [...new Set((await consulta<{ loja: string }>(`select loja from public.cartoes_extrato_linhas`)).map((r) => r.loja))].sort());
    expect(await lojasVistas('pal')).toEqual(['Palmeiras']);
    expect(await lojasVistas('fin')).toEqual(['Palmeiras', 'Santa Rita']);
    expect(await lojasVistas('ger')).toEqual([]);
  });

  test('apagar: só o de loja que confere, e as linhas vão junto', async () => {
    const [santaRita] = await consulta<{ id: string }>(`select id from public.cartoes_extratos where loja = 'Santa Rita'`);
    await como('pal', async () => {
      await expect(consulta(`select public.cartoes_apagar_extrato('${santaRita.id}')`)).rejects.toThrow(/não confere/);
    });
    await como('fin', () => consulta(`select public.cartoes_apagar_extrato('${santaRita.id}')`));
    expect(await consulta(`select count(*)::int as n from public.cartoes_extrato_linhas where loja = 'Santa Rita'`)).toEqual([{ n: 0 }]);
    expect(await enviados()).toHaveLength(4);
  });
});
