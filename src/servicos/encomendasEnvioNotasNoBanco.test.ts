/**
 * ENCOMENDAS → SISTEMA DAS NOTAS, PARTE 2: O ENVIO
 * (supabase/encomendas-envio-notas.sql). Banco de verdade (PGlite).
 *
 * O banco diz o que falta enviar: só com a integração ligada, só as
 * pedidas depois da data de corte, sem custo e sem o cliente. O que lá
 * aceitou não vai de novo; o que falhou espera e vai de novo. Os botões de
 * Compras não mudam: não há gatilho na tabela. Dados INVENTADOS.
 */
import { test, expect, beforeAll, beforeEach, describe } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const CAIO = '00000000-0000-0000-0000-0000000000f3'; // Compras
const BIA = '00000000-0000-0000-0000-0000000000f1'; // Balcão

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  await banco.db.exec(lerSql('cotador-banco.sql'));
  await banco.db.exec(lerSql('cotador-precificacao.sql'));
  await banco.db.exec(lerSql('cotador-encomendas.sql'));
  await banco.db.exec(lerSql('encomendas-sistema-notas.sql'));
  // Duas vezes: o delta pode rodar de novo
  await banco.db.exec(lerSql('encomendas-envio-notas.sql'));
  await banco.db.exec(lerSql('encomendas-envio-notas.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${BIA}'), ('${CAIO}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('bia', '${BIA}', 'Bia Balcão', 'bia', 'Balcão', 'Pirassununga', 1, true),
      ('caio', '${CAIO}', 'Caio', 'caio', 'Compras', 'Pirassununga', 1, true);
    update public.fornecedores_b2b set codigo_rsys = 'F123' where chave = 'dpk';
  `);
}, 120_000);

beforeEach(async () => {
  await banco.db.exec(`
    delete from public.encomendas_envio_notas;
    delete from public.encomendas;
    update public.config_compras set integracao_notas_ligada = true, integracao_notas_desde = now() - interval '1 day';
  `);
});

let numero = 0;
/** Uma encomenda direto na tabela (por padrão, pedida agora por Compras). */
const encomenda = async (mudar: Record<string, string> = {}): Promise<string> => {
  numero++;
  const campos: Record<string, string> = {
    codigo: `'OC${numero}'`, codigo_cotado: `'OC${numero}'`, origem: `'b2b'`, fornecedor_chave: `'dpk'`, fornecedor_nome: `'DPK'`,
    marca: `'MAHLE'`, descricao: `'FILTRO DE OLEO'`, quantidade: '2', observacao: `'Cliente Teste 99999-0000'`,
    vendedor_id: `'bia'`, loja: `'Descalvado'`, situacao: `'pedido_realizado'`, cancelavel_ate: 'now()',
    pedido_em: 'now()', pedido_por: `'caio'`, custo: '8.69', prazo: `'2 dias'`, previsao_chegada: `'2026-12-21'`, ...mudar,
  };
  const r = await banco.db.query<{ id: string }>(
    `insert into public.encomendas (${Object.keys(campos).join(', ')}) values (${Object.values(campos).join(', ')}) returning id`
  );
  return r.rows[0].id;
};

type Lote = { encomendas: Record<string, unknown>[]; canceladas: { conecta_id: string; destino: string | null }[] };

/** Como a chave de serviço (o papel service_role do banco). */
const comoServico = async <T,>(sql: string, args: unknown[] = []): Promise<T> => {
  await banco.db.exec('set role service_role');
  try {
    return (await banco.db.query<{ r: T }>(sql, args)).rows[0].r;
  } finally {
    await banco.db.exec('reset role');
  }
};
const lote = (limite = 200) => comoServico<Lote>(`select public.encomendas_envio_notas_lote($1) as r`, [limite]);
const ids = (l: Lote) => l.encomendas.map((e) => e.conecta_id).sort();
const resultado = (aceitas: string[], canceladas: string[], falhas: unknown[]) =>
  comoServico<{ aceitas: number; canceladas: number; falhas: number }>(
    `select public.encomendas_envio_notas_resultado($1::uuid[], $2::uuid[], $3::jsonb) as r`,
    [aceitas, canceladas, JSON.stringify(falhas)]
  );
const temPendente = async () =>
  (await banco.db.query<{ r: boolean }>(`select public.encomendas_envio_notas_tem_pendente() as r`)).rows[0].r;

describe('a porta', () => {
  test('desligada, ou ligada sem data de corte: nada sai', async () => {
    await encomenda();
    await banco.db.exec(`update public.config_compras set integracao_notas_ligada = false`);
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
    expect(await temPendente()).toBe(false);
    await banco.db.exec(`update public.config_compras set integracao_notas_ligada = true, integracao_notas_desde = null`);
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
    expect(await temPendente()).toBe(false);
  });

  test('só a chave de serviço lê o lote e grava o resultado; ninguém logado — nem Compras — nem lê a tabela', async () => {
    await encomenda();
    for (const uid of [BIA, CAIO]) {
      await banco.como(uid);
      try {
        for (const sql of [
          `select public.encomendas_envio_notas_lote(10)`,
          `select public.encomendas_envio_notas_resultado('{}'::uuid[], '{}'::uuid[], '[]'::jsonb)`,
          `select * from public.encomendas_envio_notas_pendentes(10)`,
          `select public.encomendas_envio_notas_tem_pendente()`,
          `select * from public.encomendas_envio_notas`,
          `select * from public.vendedores_no_sistema_das_notas`,
        ]) {
          await expect(banco.db.query(sql)).rejects.toThrow(/permission denied/);
        }
      } finally {
        await banco.como(null);
      }
    }
  });

  test('o código RSYS do fornecedor só aceita letras maiúsculas e números', async () => {
    for (const ruim of ["'f123'", "'F 123'", "''", "'F123456789012345678901'"]) {
      await expect(banco.db.query(`update public.fornecedores_b2b set codigo_rsys = ${ruim} where chave = 'roles'`)).rejects.toThrow(/check/);
    }
  });
});

describe('o que vai', () => {
  test('só as pedidas depois do corte; nem a ainda não pedida, nem a cancelada antes de ir', async () => {
    const nova = await encomenda();
    const jaChegou = await encomenda({ situacao: `'em_conferencia'`, conferencia_em: 'now()' });
    await encomenda({ pedido_em: `now() - interval '2 days'` });
    await encomenda({ situacao: `'encomendada'`, pedido_em: 'null', pedido_por: 'null' });
    await encomenda({ situacao: `'cancelada'`, cancelada_em: 'now()' });
    expect(ids(await lote())).toEqual([nova, jaChegou].sort());
    expect(await temPendente()).toBe(true);
  });

  test('o pacote do contrato: o que a tela de lá pede — com custo, observação e a sigla do fornecedor (Elias, 23/12/2026)', async () => {
    const id = await encomenda();
    const deFora = await encomenda({ fornecedor_chave: 'null', fornecedor_nome: `'Distribuidora de fora'` });
    const l = await lote();
    expect(l.encomendas.find((e) => e.conecta_id === id)).toEqual({
      conecta_id: id,
      codigo: expect.stringMatching(/^OC\d+$/),
      descricao: 'FILTRO DE OLEO',
      marca: 'MAHLE',
      fornecedor_codigo: 'F123',
      fornecedor_nome: 'DPK',
      fornecedor_sigla: 'DPK',
      quantidade: 2,
      custo: 8.69,
      loja: 'Descalvado',
      vendedor_nome: 'Bia Balcão',
      vendedor_nome_la: null,
      observacao: 'Cliente Teste 99999-0000',
      situacao: 'pedido_realizado',
      pedido_em: expect.any(String),
      prazo_texto: '2 dias',
      previsao_chegada: '2026-12-21',
    });
    // Fora do B2B: sem código RSYS, e a sigla é o nome, em maiúsculas
    expect(l.encomendas.find((e) => e.conecta_id === deFora)).toMatchObject({
      fornecedor_codigo: null, fornecedor_nome: 'Distribuidora de fora', fornecedor_sigla: 'DISTRIBUIDORA DE FORA',
    });
    // Com a ligação do apelido, o nome lá vai junto
    await banco.db.exec(`insert into public.vendedores_no_sistema_das_notas (colaborador_id, nome_la) values ('bia', 'Biazinha')`);
    try {
      expect((await lote()).encomendas.find((e) => e.conecta_id === id)).toMatchObject({ vendedor_nome: 'Bia Balcão', vendedor_nome_la: 'Biazinha' });
    } finally {
      await banco.db.exec(`delete from public.vendedores_no_sistema_das_notas`);
    }
    // O preço de venda e quem pediu não vão: lá não há onde pôr
    const texto = JSON.stringify(l);
    expect(texto).not.toContain('"venda"');
    expect(texto).not.toContain('caio');
  });

  test('o teto do lote: o resto vai no minuto seguinte', async () => {
    for (let i = 0; i < 5; i++) await encomenda();
    expect((await lote(3)).encomendas).toHaveLength(3);
    expect((await lote(1000)).encomendas).toHaveLength(5);
  });

  test('nem pedindo mais, o lote passa de 500', async () => {
    await banco.db.exec(`
      insert into public.encomendas (codigo, codigo_cotado, origem, fornecedor_chave, fornecedor_nome, quantidade, vendedor_id, loja,
                                     situacao, cancelavel_ate, pedido_em, pedido_por)
      select 'LT' || n, 'LT' || n, 'b2b', 'dpk', 'DPK', 1, 'bia', 'Descalvado', 'pedido_realizado', now(), now(), 'caio'
        from generate_series(1, 502) n`);
    expect((await lote(1000)).encomendas).toHaveLength(500);
  });

  test('o botão de Compras continua igual, e o pedido feito por ele entra no envio', async () => {
    const id = await encomenda({ situacao: `'encomendada'`, pedido_em: 'null', pedido_por: 'null' });
    await banco.como(CAIO);
    try {
      const r = await banco.db.query<{ id: string; situacao: string }>(`select id, situacao from public.marcar_pedido_realizado(array['${id}']::uuid[])`);
      expect(r.rows).toEqual([{ id, situacao: 'pedido_realizado' }]);
    } finally {
      await banco.como(null);
    }
    expect(ids(await lote())).toEqual([id]);
  });
});

describe('o que volta', () => {
  test('aceita lá não vai de novo; cancelada depois, vai o cancelamento, uma vez', async () => {
    const id = await encomenda();
    expect(await resultado([id], [], [])).toEqual({ aceitas: 1, canceladas: 0, falhas: 0 });
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
    expect(await temPendente()).toBe(false);

    await banco.db.exec(`update public.encomendas set situacao = 'cancelada', cancelada_em = now() where id = '${id}'`);
    // Só cancelada (sem desistência): sem destino
    expect(await lote()).toEqual({ encomendas: [], canceladas: [{ conecta_id: id, destino: null }] });
    expect(await resultado([], [id], [])).toEqual({ aceitas: 0, canceladas: 1, falhas: 0 });
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
  });

  test('o cancelamento de quem nunca foi aceito lá não é marcado como enviado', async () => {
    const id = await encomenda();
    expect(await resultado([], [id], [])).toEqual({ aceitas: 0, canceladas: 0, falhas: 0 });
    expect(ids(await lote())).toEqual([id]);
    // Nem depois de uma falha, quando ela já tem linha no envio
    await resultado([], [], [{ conecta_id: id, motivo: 'fora do ar' }]);
    expect(await resultado([], [id], [])).toEqual({ aceitas: 0, canceladas: 0, falhas: 0 });
    expect((await banco.db.query(`select cancelamento_enviado_em from public.encomendas_envio_notas`)).rows).toEqual([
      { cancelamento_enviado_em: null },
    ]);
  });

  test('falhou: espera 1 minuto por tentativa e vai de novo, com o motivo guardado', async () => {
    const id = await encomenda();
    expect(await resultado([], [], [{ conecta_id: id, motivo: 'o sistema das notas respondeu 500' }])).toEqual({ aceitas: 0, canceladas: 0, falhas: 1 });
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
    await banco.db.exec(`update public.encomendas_envio_notas set ultima_tentativa_em = now() - interval '61 seconds'`);
    expect(ids(await lote())).toEqual([id]);

    // Segunda falha: agora espera 2 minutos
    await resultado([], [], [{ conecta_id: id, motivo: 'sem conexão' }]);
    await banco.db.exec(`update public.encomendas_envio_notas set ultima_tentativa_em = now() - interval '61 seconds'`);
    expect(await lote()).toEqual({ encomendas: [], canceladas: [] });
    await banco.db.exec(`update public.encomendas_envio_notas set ultima_tentativa_em = now() - interval '121 seconds'`);
    expect(ids(await lote())).toEqual([id]);
    const linha = (await banco.db.query<{ tentativas: number; ultimo_erro: string }>(
      `select tentativas, ultimo_erro from public.encomendas_envio_notas where encomenda_id = '${id}'`
    )).rows[0];
    expect(linha).toEqual({ tentativas: 2, ultimo_erro: 'sem conexão' });

    // Aceita: zera as tentativas e apaga o erro
    await resultado([id], [], []);
    expect((await banco.db.query(`select tentativas, ultimo_erro from public.encomendas_envio_notas`)).rows).toEqual([{ tentativas: 0, ultimo_erro: null }]);
  });

  test('a espera tem teto de 30 minutos', async () => {
    const id = await encomenda();
    await resultado([], [], [{ conecta_id: id, motivo: 'fora do ar' }]);
    await banco.db.exec(`update public.encomendas_envio_notas set tentativas = 500, ultima_tentativa_em = now() - interval '31 minutes'`);
    expect(ids(await lote())).toEqual([id]);
  });

  test('o que volta torto não grava nada estranho', async () => {
    const id = await encomenda();
    expect(await resultado([], [], [{ conecta_id: 'nao-e-uuid', motivo: 'x' }, { motivo: 'sem id' }])).toEqual({ aceitas: 0, canceladas: 0, falhas: 0 });
    await expect(resultado([], [], { conecta_id: id } as unknown as unknown[])).rejects.toThrow(/lista/);
    expect(ids(await lote())).toEqual([id]);
  });
});

describe('o que Compras vê e ajusta', () => {
  type Situacao = { ligada: boolean; atrasadas: number; ultimo_erro: string | null; fornecedores: { chave: string; codigo_rsys: string | null }[] };
  const situacao = async (uid: string) => {
    await banco.como(uid);
    try {
      return (await banco.db.query<{ r: Situacao }>(`select public.integracao_notas_de_compras() as r`)).rows[0].r;
    } finally {
      await banco.como(null);
    }
  };
  const alterar = async (uid: string, fornecedor: string, codigo: string | null) => {
    await banco.como(uid);
    try {
      await banco.db.query(`select public.alterar_codigo_rsys($1, $2)`, [fornecedor, codigo]);
      return 'ok';
    } catch (e) {
      return (e as Error).message;
    } finally {
      await banco.como(null);
    }
  };

  test('atrasada é a que devia ter ido há mais de 15 minutos; o último erro vem junto', async () => {
    await encomenda();
    const atrasada = await encomenda({ pedido_em: `now() - interval '20 minutes'` });
    expect(await situacao(CAIO)).toMatchObject({ ligada: true, atrasadas: 1, ultimo_erro: null });
    await resultado([], [], [{ conecta_id: atrasada, motivo: 'o sistema das notas respondeu 500' }]);
    expect(await situacao(CAIO)).toMatchObject({ atrasadas: 1, ultimo_erro: 'o sistema das notas respondeu 500' });
    await resultado([atrasada], [], []);
    expect(await situacao(CAIO)).toMatchObject({ atrasadas: 0 });
    // Cancelada depois de ir, e o cancelamento parado há mais de 15 minutos
    await banco.db.exec(`update public.encomendas set situacao = 'cancelada', cancelada_em = now() - interval '16 minutes' where id = '${atrasada}'`);
    expect(await situacao(CAIO)).toMatchObject({ atrasadas: 1 });
    // Desligada, nada está atrasado
    await banco.db.exec(`update public.config_compras set integracao_notas_ligada = false`);
    expect(await situacao(CAIO)).toMatchObject({ ligada: false, atrasadas: 0 });
  });

  test('o código RSYS: Compras grava (em maiúsculas), apaga com vazio; o Balcão não', async () => {
    expect(await alterar(CAIO, 'roles', ' f9 ')).toBe('ok');
    expect((await situacao(CAIO)).fornecedores.find((f) => f.chave === 'roles')?.codigo_rsys).toBe('F9');
    expect(await alterar(CAIO, 'roles', 'F 9')).toContain('só letras e números');
    expect(await alterar(CAIO, 'nao-existe', 'F1')).toContain('não encontrado');
    expect(await alterar(BIA, 'roles', 'F1')).toContain('Só Compras ou TI');
    expect(await alterar(CAIO, 'roles', '')).toBe('ok');
    expect((await situacao(CAIO)).fornecedores.find((f) => f.chave === 'roles')?.codigo_rsys).toBeNull();
    await banco.como(BIA);
    try {
      await expect(banco.db.query(`select public.integracao_notas_de_compras()`)).rejects.toThrow(/Só Compras ou TI/);
    } finally {
      await banco.como(null);
    }
  });
});

describe('a busca do que aconteceu lá (CONECTA busca, 23/12/2026)', () => {
  const marcador = () => comoServico<number>(`select public.encomendas_notas_marcador() as r`);
  const salvar = (n: number) => comoServico<number>(`select public.encomendas_notas_marcador_salvar($1) as r`, [n]);

  test('o marcador só anda para a frente: a resposta velha, atrasada, não o volta', async () => {
    await banco.db.exec('update public.config_compras set integracao_notas_marcador = 0');
    expect(Number(await marcador())).toBe(0);
    expect(Number(await salvar(43))).toBe(43);
    expect(Number(await salvar(12))).toBe(43);
    expect(Number(await marcador())).toBe(43);
  });

  test('só a chave de serviço lê e grava o marcador; ninguém logado — nem Compras', async () => {
    for (const uid of [CAIO, BIA]) {
      await banco.como(uid);
      try {
        for (const sql of [
          'select public.encomendas_notas_marcador()',
          'select public.encomendas_notas_marcador_salvar(99)',
          'select public.encomendas_notas_ha_o_que_fazer(now())',
        ]) {
          await expect(banco.db.query(sql)).rejects.toThrow(/permission denied/);
        }
      } finally {
        await banco.como(null);
      }
    }
  });

  test('o agendamento: com encomenda a enviar, a qualquer hora; ligada, no horário das lojas; desligada e sem nada, parado', async () => {
    const ha = async (agora: string) =>
      (await banco.db.query<{ r: boolean }>(`select public.encomendas_notas_ha_o_que_fazer($1::timestamptz) as r`, [agora])).rows[0].r;
    const QUARTA_10H = '2026-12-23T10:00:00-03:00';
    const QUARTA_6H = '2026-12-23T06:59:00-03:00';
    const QUARTA_21H = '2026-12-23T21:00:00-03:00';
    const SABADO_20H = '2026-12-26T20:59:00-03:00';
    const DOMINGO_10H = '2026-12-27T10:00:00-03:00';

    // Ligada e sem nada a enviar: só no horário das lojas (a busca)
    await banco.db.exec('update public.config_compras set integracao_notas_ligada = true');
    expect(await temPendente()).toBe(false);
    expect(await Promise.all([QUARTA_10H, SABADO_20H, QUARTA_6H, QUARTA_21H, DOMINGO_10H].map(ha))).toEqual([true, true, false, false, false]);

    // Com encomenda a enviar: a qualquer hora, até de madrugada e no domingo
    await encomenda();
    expect(await temPendente()).toBe(true);
    expect(await Promise.all([QUARTA_6H, QUARTA_21H, DOMINGO_10H].map(ha))).toEqual([true, true, true]);

    // Desligada: nada sai, nem com encomenda pedida
    await banco.db.exec('update public.config_compras set integracao_notas_ligada = false');
    expect(await Promise.all([QUARTA_10H, DOMINGO_10H].map(ha))).toEqual([false, false]);
  });
});
