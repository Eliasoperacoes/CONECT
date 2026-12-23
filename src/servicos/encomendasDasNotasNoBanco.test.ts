/**
 * ENCOMENDAS ↔ SISTEMA DAS NOTAS, PARTE 1: O RECEBIMENTO
 * (supabase/encomendas-sistema-notas.sql). Banco de verdade (PGlite).
 *
 * O sistema das notas conta o que aconteceu com a peça; o CONECTA muda a
 * encomenda pela MESMA regra dos botões de Compras, nunca para trás, e só
 * com a integração ligada. Dados INVENTADOS.
 */
import { test, expect, beforeAll, describe } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const BIA = '00000000-0000-0000-0000-0000000000f1'; // Balcão, Pirassununga
const DUDA = '00000000-0000-0000-0000-0000000000f2'; // Balcão, Descalvado
const CAIO = '00000000-0000-0000-0000-0000000000f3'; // Compras

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  await banco.db.exec(lerSql('cotador-banco.sql'));
  await banco.db.exec(lerSql('cotador-precificacao.sql'));
  await banco.db.exec(lerSql('cotador-encomendas.sql'));
  // Duas vezes: o delta pode rodar de novo
  await banco.db.exec(lerSql('encomendas-sistema-notas.sql'));
  await banco.db.exec(lerSql('encomendas-sistema-notas.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${BIA}'), ('${DUDA}'), ('${CAIO}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('bia', '${BIA}', 'Bia', 'bia', 'Balcão', 'Pirassununga', 1, true),
      ('duda', '${DUDA}', 'Duda', 'duda', 'Balcão', 'Descalvado', 1, true),
      ('caio', '${CAIO}', 'Caio', 'caio', 'Compras', 'Pirassununga', 1, true),
      -- O TI também atende a fila (fecha pedido), sem ser de Compras
      ('tito', null, 'Tito', 'tito', 'TI', 'Pirassununga', 5, true);
  `);
}, 120_000);

let numero = 0;
/** Uma encomenda já pedida por Compras (o Caio), direto na tabela. */
const pedida = async (vendedor: 'bia' | 'duda', mudar: Record<string, string> = {}): Promise<string> => {
  numero++;
  const loja = vendedor === 'bia' ? 'Pirassununga' : 'Descalvado';
  const campos: Record<string, string> = {
    codigo: `'OC${numero}'`, codigo_cotado: `'OC${numero}'`, origem: `'b2b'`, fornecedor_chave: `'dpk'`, fornecedor_nome: `'DPK'`,
    marca: `'MAHLE'`, quantidade: '2', observacao: `'Cliente Teste 99999-0000'`, vendedor_id: `'${vendedor}'`, loja: `'${loja}'`,
    situacao: `'pedido_realizado'`, cancelavel_ate: 'now()', pedido_em: 'now()', pedido_por: `'caio'`, custo: '8.69', ...mudar,
  };
  const r = await banco.db.query<{ id: string }>(
    `insert into public.encomendas (${Object.keys(campos).join(', ')}) values (${Object.values(campos).join(', ')}) returning id`
  );
  return r.rows[0].id;
};

type Resultado = { aplicadas: number; repetidas: number; recusadas: { evento_id: string | null; motivo: string }[]; recados: string[] };

/** Chama como a chave de serviço (o papel service_role do banco). */
const receber = async (eventos: unknown[] | unknown): Promise<Resultado | string> => {
  await banco.db.exec('set role service_role');
  try {
    const r = await banco.db.query<{ r: Resultado }>(`select public.encomendas_receber_das_notas($1::jsonb) as r`, [JSON.stringify(eventos)]);
    return r.rows[0].r;
  } catch (e) {
    return (e as Error).message;
  } finally {
    await banco.db.exec('reset role');
  }
};

const ligar = (sim: boolean) => banco.db.exec(`update public.config_compras set integracao_notas_ligada = ${sim}`);

const nota = { numero_nf: '123456', controle: '987', loja: 'LOJA 01', fornecedor_codigo: '4321', lancada_em: '2026-12-18T09:00:00-03:00' };
let ultimoEvento = 0;
const evento = (conecta_id: string, situacao: string, mudar: Record<string, unknown> = {}) => ({
  evento_id: `ev-${++ultimoEvento}`,
  conecta_id,
  situacao,
  quantidade_recebida: null,
  problema: null,
  problema_detalhe: null,
  ocorrido_em: '2026-12-18T10:00:00-03:00',
  nota,
  ...mudar,
});

const encomenda = async (id: string) =>
  (
    await banco.db.query<Record<string, unknown>>(
      `select situacao, conferencia_por, transferencia_por, nota_numero, nota_controle, nota_fornecedor_codigo,
              to_char(nota_lancada_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as lancada,
              to_char(nota_conferencia_iniciada_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as iniciada,
              to_char(nota_conferencia_concluida_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as concluida,
              quantidade_recebida, problema, problema_detalhe, problema_por, recebida_em
         from public.encomendas where id = '${id}'`
    )
  ).rows[0];

type Recado = { remetente_id: string; aviso_encomenda: string; texto: string; pecas: number };
const recados = async (vendedor: string) =>
  (
    await banco.db.query<Recado>(
      `select remetente_id, aviso_encomenda, texto, coalesce(array_length(encomenda_ids, 1), 0) as pecas
         from public.mensagens where conversa_id = 'compras-${vendedor}' order by criado_em, id`
    )
  ).rows;
const limpar = () => banco.db.exec(`delete from public.mensagens where conversa_id like 'compras-%'`);

describe('a porta', () => {
  test('desligada (como nasce): recusa tudo e nada muda', async () => {
    const id = await pedida('bia');
    expect(await receber([evento(id, 'em_conferencia')])).toContain('desligada');
    expect((await encomenda(id)).situacao).toBe('pedido_realizado');
    expect((await banco.db.query(`select 1 from public.encomendas_eventos_notas`)).rows).toEqual([]);
  });

  test('só a chave de serviço chama; ninguém logado — nem Compras — chama ou lê os eventos', async () => {
    await ligar(true);
    for (const uid of [BIA, CAIO]) {
      await banco.como(uid);
      try {
        await expect(banco.db.query(`select public.encomendas_receber_das_notas('[]'::jsonb)`)).rejects.toThrow(/permission denied/);
        await expect(banco.db.query(`select * from public.encomendas_eventos_notas`)).rejects.toThrow(/permission denied/);
      } finally {
        await banco.como(null);
      }
    }
    expect(await receber([])).toEqual({ aplicadas: 0, repetidas: 0, recusadas: [], recados: [] });
    expect(await receber({ atualizacoes: [] })).toContain('até 500');
    expect(await receber(Array.from({ length: 501 }, () => ({})))).toContain('até 500');
  });
});

describe('a chegada pela nota: a regra do botão de Compras', () => {
  test('em conferência: Pirassununga em conferência, a filial em transferência — recado de quem fez o pedido', async () => {
    await ligar(true);
    await limpar();
    const pira1 = await pedida('bia');
    const pira2 = await pedida('bia');
    const filial = await pedida('duda');
    const r = (await receber([evento(pira1, 'em_conferencia'), evento(pira2, 'em_conferencia'), evento(filial, 'em_conferencia')])) as Resultado;
    expect([r.aplicadas, r.repetidas, r.recusadas, r.recados.length]).toEqual([3, 0, [], 2]);

    expect(await encomenda(pira1)).toMatchObject({
      situacao: 'em_conferencia', conferencia_por: null, nota_numero: '123456', nota_controle: '987',
      nota_fornecedor_codigo: '4321', lancada: '18/12 09:00', iniciada: '18/12 10:00', concluida: null, quantidade_recebida: null,
    });
    expect((await encomenda(filial)).situacao).toBe('em_transferencia');

    // Um recado por vendedor, com as peças dele, assinado pelo Caio (quem fez o pedido)
    const daBia = await recados('bia');
    expect(daBia.map((m) => [m.remetente_id, m.aviso_encomenda, m.pecas])).toEqual([['caio', 'em_conferencia', 2]]);
    expect(daBia[0].texto).toStartWith('Sua peça chegou e está em conferência no estoque:');
    expect(daBia[0].texto).toEndWith('Confirme quando receber.');
    expect((await recados('duda')).map((m) => [m.remetente_id, m.aviso_encomenda])).toEqual([['caio', 'em_transferencia']]);
    // O Caio participa da conversa (lê o recado que assinou)
    const participantes = (
      await banco.db.query<{ c: string }>(`select colaborador_id as c from public.participantes where conversa_id = 'compras-bia'`)
    ).rows.map((p) => p.c);
    expect(participantes).toEqual(expect.arrayContaining(['bia', 'caio']));

  });

  test('a assinatura emprestada não sobra: na mesma transação, logo depois, ninguém assina', async () => {
    const id = await pedida('bia');
    await banco.db.exec('begin');
    try {
      expect(((await receber([evento(id, 'em_conferencia')])) as Resultado).recados.length).toBe(1);
      expect((await banco.db.query<{ a: string | null }>(`select public.autor_do_recado() as a`)).rows[0].a).toBeNull();
    } finally {
      await banco.db.exec('commit');
    }
  });

  test('o botão de Compras continua o mesmo: quem marcou fica gravado e assina', async () => {
    await limpar();
    const id = await pedida('bia');
    await banco.como(CAIO);
    try {
      await banco.db.query(`select * from public.marcar_em_conferencia(array['${id}'::uuid])`);
    } finally {
      await banco.como(null);
    }
    expect((await encomenda(id)).conferencia_por).toBe('caio');
    await banco.como(BIA);
    try {
      await banco.db.query(`select public.marcar_problema('${id}', 'avariada', 'caixa amassada')`);
    } finally {
      await banco.como(null);
    }
    expect(await encomenda(id)).toMatchObject({ problema: 'avariada', problema_detalhe: 'caixa amassada', problema_por: 'bia' });
    expect((await recados('bia')).map((m) => [m.remetente_id, m.aviso_encomenda])).toEqual([['caio', 'em_conferencia'], ['bia', 'problema']]);
  });

  test('pedido feito pelo TI: ele assina e entra na conversa (lê o recado que assinou)', async () => {
    await limpar();
    const id = await pedida('duda', { pedido_por: `'tito'` });
    await receber([evento(id, 'em_conferencia')]);
    expect((await recados('duda')).map((m) => [m.remetente_id, m.aviso_encomenda])).toEqual([['tito', 'em_transferencia']]);
    const participantes = (
      await banco.db.query<{ c: string }>(`select colaborador_id as c from public.participantes where conversa_id = 'compras-duda'`)
    ).rows.map((p) => p.c);
    expect(participantes).toContain('tito');
  });

  test('o mesmo evento duas vezes: "repetida", sem mudar nada nem outro recado', async () => {
    await limpar();
    const id = await pedida('bia');
    const ev = evento(id, 'em_conferencia');
    expect(((await receber([ev])) as Resultado).aplicadas).toBe(1);
    const r = (await receber([ev, { ...ev, situacao: 'conferida', quantidade_recebida: 1 }])) as Resultado;
    expect([r.aplicadas, r.repetidas, r.recados]).toEqual([0, 2, []]);
    expect((await encomenda(id)).quantidade_recebida).toBeNull();
    expect((await recados('bia')).length).toBe(1);
  });

  test('a nota lançada só grava a NF e a data: a peça não "chega" por ela', async () => {
    await limpar();
    const id = await pedida('bia');
    const r = (await receber([
      evento(id, 'nota_lancada', { nota: { numero_nf: '555', fornecedor_codigo: '77' }, quantidade_recebida: 2 }),
    ])) as Resultado;
    // Não chega, mas o vendedor fica sabendo da NF (Elias, 23/12/2026: "todos os passos")
    expect([r.aplicadas, r.recados.length]).toEqual([1, 1]);
    const lancada = await banco.db.query<{ texto: string; aviso_encomenda: string; remetente_id: string }>(
      `select texto, aviso_encomenda, remetente_id from public.mensagens where id = $1`, [r.recados[0]]
    );
    expect(lancada.rows[0]).toMatchObject({ aviso_encomenda: 'nota_lancada', remetente_id: 'caio' });
    expect(lancada.rows[0].texto).toMatch(/^A nota fiscal da sua peça foi lançada e aguarda a conferência:\n2× OC\d+ \(MAHLE\) · DPK\nNF 555$/);
    // A quantidade só vale na conferência concluída
    expect(await encomenda(id)).toMatchObject({
      situacao: 'pedido_realizado', nota_numero: '555', nota_fornecedor_codigo: '77', lancada: '18/12 10:00', quantidade_recebida: null,
    });
    // A NF que não veio no evento seguinte fica como estava
    await receber([evento(id, 'em_conferencia', { nota: {} })]);
    expect(await encomenda(id)).toMatchObject({ situacao: 'em_conferencia', nota_numero: '555', lancada: '18/12 10:00' });
  });

  test('conferida: grava a quantidade e chega (se ainda não tinha chegado) — mas NÃO marca "Recebida"', async () => {
    await limpar();
    const id = await pedida('bia');
    await receber([evento(id, 'conferida', { quantidade_recebida: 2, ocorrido_em: '2026-12-18T11:30:00-03:00' })]);
    expect(await encomenda(id)).toMatchObject({ situacao: 'em_conferencia', quantidade_recebida: 2, concluida: '18/12 11:30', recebida_em: null });
    // O "Recebi" continua do vendedor
    await banco.como(BIA);
    try {
      await banco.db.query(`select public.confirmar_recebimento('${id}')`);
    } finally {
      await banco.como(null);
    }
    expect((await encomenda(id)).situacao).toBe('recebida');
  });

  test('nunca para trás: encomendada, recebida, entregue e cancelada não mudam — só guardam a nota', async () => {
    const ids = {
      encomendada: await pedida('bia', { situacao: `'encomendada'`, pedido_em: 'null', pedido_por: 'null' }),
      recebida: await pedida('bia', { situacao: `'recebida'` }),
      entregue: await pedida('bia', { situacao: `'entregue'` }),
      cancelada: await pedida('bia', { situacao: `'cancelada'` }),
      em_transferencia: await pedida('duda', { situacao: `'em_transferencia'` }),
    };
    await limpar();
    const r = (await receber(Object.values(ids).map((id) => evento(id, 'conferida', { quantidade_recebida: 2 })))) as Resultado;
    // Só a que segue em transferência ouve que a conferência terminou: as outras já passaram dali
    expect([r.aplicadas, r.recados.length]).toEqual([5, 1]);
    const conferida = await banco.db.query<{ texto: string; encomenda_ids: string[] }>(`select texto, encomenda_ids from public.mensagens where id = $1`, [r.recados[0]]);
    expect(conferida.rows[0].encomenda_ids).toEqual([ids.em_transferencia]);
    expect(conferida.rows[0].texto).toMatch(/^A conferência da sua peça foi concluída:\n.*\nVeio 2 de 2$/);
    for (const [situacao, id] of Object.entries(ids)) {
      expect([situacao, (await encomenda(id)).situacao, (await encomenda(id)).nota_numero]).toEqual([situacao, situacao, '123456']);
    }
    expect(await recados('bia')).toEqual([]);
    expect((await recados('duda')).map((m) => m.aviso_encomenda)).toEqual(['conferida']);
  });

  test('sem quem fez o pedido (colaborador apagado): guarda a nota e espera o botão de Compras', async () => {
    await limpar();
    const id = await pedida('bia', { pedido_por: 'null' });
    const r = (await receber([evento(id, 'em_conferencia')])) as Resultado;
    expect([r.aplicadas, r.recados]).toEqual([1, []]);
    expect(await encomenda(id)).toMatchObject({ situacao: 'pedido_realizado', nota_numero: '123456' });
  });
});

describe('a divergência da conferência vira o Problema da encomenda', () => {
  test('faltou: o Problema com a NF no detalhe, recado assinado por quem fez o pedido; a peça chega', async () => {
    await limpar();
    const id = await pedida('bia');
    const r = (await receber([
      evento(id, 'conferida', { quantidade_recebida: 1, problema: 'faltou', problema_detalhe: 'veio 1 de 2' }),
    ])) as Resultado;
    // A chegada, o Problema e a conferência concluída ("veio 1 de 2 — o restante ainda vem")
    expect([r.aplicadas, r.recados.length]).toEqual([1, 3]);
    expect(await encomenda(id)).toMatchObject({
      situacao: 'em_conferencia', quantidade_recebida: 1, problema: 'faltou',
      problema_detalhe: 'Conferência da NF 123456: veio 1 de 2', problema_por: null,
    });
    // Os três na mesma transação (mesma hora): a ordem entre eles não importa
    const ms = (await recados('bia')).sort((a, b) => a.aviso_encomenda.localeCompare(b.aviso_encomenda));
    expect(ms.map((m) => [m.remetente_id, m.aviso_encomenda])).toEqual([['caio', 'conferida'], ['caio', 'em_conferencia'], ['caio', 'problema']]);
    expect(ms[0].texto).toEndWith('Veio 1 de 2 — o restante ainda vem');
    expect(ms[2].texto).toEndWith('Faltou peça — Conferência da NF 123456: veio 1 de 2');
  });

  test('um problema ainda aberto não é trocado pela nota; resolvido, a nota abre outro', async () => {
    await limpar();
    const id = await pedida('bia', { situacao: `'em_conferencia'`, problema: `'errada'`, problema_detalhe: `'marcado pela Bia'` });
    await receber([evento(id, 'conferida', { problema: 'avariada' })]);
    expect(await encomenda(id)).toMatchObject({ problema: 'errada', problema_detalhe: 'marcado pela Bia' });
    expect(await recados('bia')).toEqual([]);

    await banco.db.exec(`update public.encomendas set problema_resolvido_em = now() where id = '${id}'`);
    await receber([evento(id, 'conferida', { problema: 'avariada' })]);
    expect(await encomenda(id)).toMatchObject({ problema: 'avariada', problema_detalhe: 'Conferência da NF 123456' });
  });
});

describe('o que chega torto', () => {
  test('cada evento torto volta com o motivo, fica registrado, e os bons do mesmo lote passam', async () => {
    await limpar();
    const bom = await pedida('bia');
    const lote = [
      evento('nao-e-uuid', 'em_conferencia'),
      evento('00000000-0000-0000-0000-00000000dead', 'em_conferencia'),
      evento(bom, 'recebida'),
      evento(bom, 'nota_lancada', { problema: 'faltou' }),
      evento(bom, 'conferida', { problema: 'preco' }),
      evento(bom, 'conferida', { quantidade_recebida: 1000 }),
      evento(bom, 'conferida', { ocorrido_em: null }),
      evento(bom, 'conferida', { ocorrido_em: 'ontem' }),
      { ...evento(bom, 'conferida'), evento_id: '' },
      'não é objeto',
      evento(bom, 'em_conferencia'),
    ];
    const r = (await receber(lote)) as Resultado;
    expect(r.recusadas.map((x) => x.motivo)).toEqual([
      'campo em formato inválido',
      'encomenda não encontrada',
      'situação desconhecida: use nota_lancada, em_conferencia, conferida ou vendida',
      'problema só na conferência concluída',
      'problema desconhecido: use faltou, avariada ou errada',
      'quantidade_recebida fora de 0 a 999',
      'sem ocorrido_em',
      'campo em formato inválido',
      'evento_id vazio ou com mais de 100 caracteres',
      'evento_id vazio ou com mais de 100 caracteres',
    ]);
    expect([r.aplicadas, (await encomenda(bom)).situacao, (await encomenda(bom)).problema]).toEqual([1, 'em_conferencia', null]);

    // As recusas com evento_id ficam registradas: mandar de novo é "repetida"
    const registradas = (
      await banco.db.query<{ resultado: string }>(
        `select resultado from public.encomendas_eventos_notas where evento_id = any($1) order by evento_id`,
        [lote.slice(0, 8).map((e) => (e as { evento_id: string }).evento_id)]
      )
    ).rows;
    expect(registradas.length).toBe(8);
    expect(((await receber(lote.slice(0, 8))) as Resultado).repetidas).toBe(8);
  });
});

describe('as telas leem a nota', () => {
  test('o vendedor e Compras veem a NF, quando foi lançada e quanto veio; o resto da leitura é o de antes', async () => {
    await ligar(true);
    const id = await pedida('bia');
    await receber([evento(id, 'nota_lancada'), evento(id, 'conferida', { quantidade_recebida: 1 })]);
    const campos = `nota_numero, to_char(nota_lancada_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as lancada, quantidade_recebida, quantidade, situacao`;
    const esperado = { nota_numero: '123456', lancada: '18/12 09:00', quantidade_recebida: 1, quantidade: 2, situacao: 'em_conferencia' };
    await banco.como(BIA);
    try {
      const r = await banco.db.query(`select ${campos}, custo from public.minhas_encomendas() where id = '${id}'`);
      // Balcão continua sem ver o custo
      expect(r.rows).toEqual([{ ...esperado, custo: null }]);
    } finally {
      await banco.como(null);
    }
    await banco.como(CAIO);
    try {
      const r = await banco.db.query(`select ${campos}, observacao from public.encomendas_de_compras(array['em_conferencia']) where id = '${id}'`);
      expect(r.rows).toEqual([{ ...esperado, observacao: 'Cliente Teste 99999-0000' }]);
    } finally {
      await banco.como(null);
    }
  });
});

describe('o recado sem login', () => {
  test('logado, a assinatura é sempre de quem está logado — a variável não vale', async () => {
    await limpar();
    const id = await pedida('bia', { situacao: `'em_conferencia'` });
    await banco.db.exec(`select set_config('conecta.recado_em_nome_de', 'caio', false)`);
    await banco.como(BIA);
    try {
      await banco.db.query(`select public.confirmar_recebimento('${id}')`);
    } finally {
      await banco.como(null);
      await banco.db.exec(`select set_config('conecta.recado_em_nome_de', '', false)`);
    }
    expect((await recados('bia')).map((m) => [m.remetente_id, m.aviso_encomenda])).toEqual([['bia', 'recebida']]);
  });

  test('as colunas da nota: o mesmo bloco no delta e em cotador-encomendas.sql (as leituras de lá as usam)', () => {
    const bloco = (sql: string) => {
      const i = sql.indexOf('alter table public.encomendas\n  add column if not exists nota_numero');
      return i < 0 ? '' : sql.slice(i, sql.indexOf(';\n', i) + 2);
    };
    const doDelta = bloco(lerSql('encomendas-sistema-notas.sql'));
    expect(doDelta).toContain('quantidade_recebida');
    expect(bloco(lerSql('cotador-encomendas.sql'))).toBe(doDelta);
  });

  test('o delta traz as funções com o MESMO texto das origens (rodar um não desfaz o outro)', () => {
    const trecho = (sql: string, nome: string) => {
      const i = sql.indexOf(`create or replace function public.${nome}(`);
      return i < 0 ? '' : sql.slice(i, sql.indexOf('\n$$;', i) + 4);
    };
    const delta = lerSql('encomendas-sistema-notas.sql');
    for (const [origem, nomes] of [
      ['cotador-banco.sql', ['autor_do_recado', 'conversa_com_compras', 'escrever_recado']],
      [
        'cotador-encomendas.sql',
        ['chegada_do_fornecedor', 'marcar_em_conferencia', 'registrar_problema', 'marcar_problema', 'minhas_encomendas', 'encomendas_de_compras'],
      ],
    ] as const) {
      for (const nome of nomes) {
        const daOrigem = trecho(lerSql(origem), nome);
        expect(daOrigem.length).toBeGreaterThan(150);
        expect([nome, trecho(delta, nome)]).toEqual([nome, daOrigem]);
      }
    }
  });
});

describe('a venda confirmada pelo RSYS (Elias, 23/12/2026: "a confirmação da venda deve vir do RSYS")', () => {
  test('vendida lá: aqui a peça foi entregue ao cliente, sem o vendedor tocar em nada e sem recado', async () => {
    await limpar();
    const ids = {
      em_conferencia: await pedida('bia', { situacao: `'em_conferencia'` }),
      recebida: await pedida('bia', { situacao: `'recebida'` }),
      em_transferencia: await pedida('duda', { situacao: `'em_transferencia'` }),
    };
    const r = (await receber(Object.values(ids).map((id) => evento(id, 'vendida', { nota: {} })))) as Resultado;
    expect([r.aplicadas, r.recusadas, r.recados]).toEqual([3, [], []]);
    for (const id of Object.values(ids)) {
      const e = await encomenda(id);
      expect([e.situacao, e.entregue_em !== null]).toEqual(['entregue', true]);
    }
  });

  test('cancelada ou já entregue fica como está; a NF de antes não se perde', async () => {
    await limpar();
    const cancelada = await pedida('bia', { situacao: `'cancelada'` });
    const entregue = await pedida('bia', { situacao: `'entregue'`, entregue_em: `'2026-12-01T10:00:00-03:00'`, nota_numero: `'777'` });
    await receber([evento(cancelada, 'vendida', { nota: {} }), evento(entregue, 'vendida', { nota: {} })]);
    expect((await encomenda(cancelada)).situacao).toBe('cancelada');
    expect(await encomenda(entregue)).toMatchObject({ situacao: 'entregue', nota_numero: '777' });
    const quando = await banco.db.query<{ d: string }>(`select to_char(entregue_em at time zone 'America/Sao_Paulo', 'DD/MM') as d from public.encomendas where id = $1`, [entregue]);
    expect(quando.rows[0].d).toBe('01/12');
  });
});
