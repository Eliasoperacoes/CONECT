/**
 * O CONECTA E O SISTEMA DAS NOTAS CONVERSANDO (Elias, 23/12/2026: "precisamos
 * certificar que as informações casem nas funções de maneira correta").
 *
 * Dois bancos de verdade (PGlite): o do CONECTA, com os SQL da integração, e
 * a cópia do sistema das notas (integracoes/sistema-das-notas/teste), com o
 * SQL que vai para o Lovable. O que um devolve entra no outro como as funções
 * de servidor vão passar: o lote do envio vai para `conecta_receber_encomendas`,
 * e a fila de lá vai para `encomendas_receber_das_notas`. Dados INVENTADOS.
 */
import { test, expect, beforeAll, describe } from 'bun:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'fs';
import { join } from 'path';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

const PASTA = join(import.meta.dir, '..', '..', 'integracoes', 'sistema-das-notas');
const daPasta = (arquivo: string) => readFileSync(join(PASTA, arquivo), 'utf8').replace(/\r\n/g, '\n');

let conecta: BancoLocal;
let notas: PGlite;
const CAIO = '00000000-0000-0000-0000-0000000000f3'; // Compras, no CONECTA
const JULIANA_LA = '11111111-1111-1111-1111-111111111111'; // o usuário de Compras lá (CONECTA_USUARIO_ID)
/** A lista do campo "Vendedor" de lá (src/lib/nota-utils.ts), com nomes INVENTADOS no formato de lá */
const VENDEDORES_LA = [
  { nome: 'Sara', loja: 'Sta Rita' },
  { nome: 'BIA BALCÃO', loja: 'Pirassununga' },
  { nome: 'Carla', loja: 'Pirassununga' },
  { nome: 'Carla', loja: 'Porto Ferreira' },
  { nome: 'Estoque', loja: 'Pirassununga' },
  { nome: 'Zezão', loja: 'Pirassununga' },
];

beforeAll(async () => {
  notas = new PGlite();
  await notas.exec(daPasta('teste/replica-do-sistema-das-notas.sql'));
  await notas.exec(daPasta('teste/receber-encomendas-parcial-de-producao.sql'));
  // Duas vezes: pode rodar de novo
  await notas.exec(daPasta('conecta-encomendas.sql'));
  await notas.exec(daPasta('conecta-encomendas.sql'));

  conecta = await montarBancoLocal();
  await conecta.db.exec(`
    alter default privileges in schema public grant all on tables to authenticated;
    alter default privileges in schema public grant execute on functions to authenticated;
  `);
  for (const arquivo of ['cotador-banco.sql', 'cotador-precificacao.sql', 'cotador-encomendas.sql', 'encomendas-sistema-notas.sql', 'encomendas-envio-notas.sql']) {
    await conecta.db.exec(lerSql(arquivo));
  }
  await conecta.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${CAIO}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('bia', null, 'Bia Balcão', 'bia', 'Balcão', 'Pirassununga', 1, true),
      ('sara', null, 'Sara Santos', 'sara', 'Balcão', 'Santa Rita', 1, true),
      ('jose', null, 'José Daniel Teste', 'jose', 'Balcão', 'Pirassununga', 1, true),
      ('caio', '${CAIO}', 'Caio', 'caio', 'Compras', 'Pirassununga', 1, true);
    update public.fornecedores_b2b set codigo_rsys = 'F123' where chave = 'dpk';
    update public.config_compras set integracao_notas_ligada = true, integracao_notas_desde = now() - interval '1 day';
  `);
}, 180_000);

// ---------------------------------------------------------------------
// As mensagens, como as funções de servidor vão passar
// ---------------------------------------------------------------------

const comoServico = async <T,>(db: PGlite, sql: string, args: unknown[] = []): Promise<T> => {
  await db.exec('set role service_role');
  try {
    return (await db.query<{ r: T }>(sql, args)).rows[0].r;
  } finally {
    await db.exec('reset role');
  }
};

type Lote = { encomendas: Record<string, unknown>[]; canceladas: { conecta_id: string; destino: string | null }[] };
type RespostaDeLa = { recebidas: number; atualizadas: number; canceladas: number; recusadas: { conecta_id: string; motivo: string }[] };

/** Uma volta do envio: o lote do CONECTA → lá; o que lá aceitou volta ao CONECTA */
const enviarLote = async (): Promise<{ lote: Lote; resposta: RespostaDeLa }> => {
  const lote = await comoServico<Lote>(conecta.db, `select public.encomendas_envio_notas_lote(200) as r`);
  const resposta = await comoServico<RespostaDeLa>(
    notas,
    `select public.conecta_receber_encomendas($1::jsonb, $2::jsonb, $3::uuid, $4::jsonb) as r`,
    [JSON.stringify(lote.encomendas), JSON.stringify(lote.canceladas), JULIANA_LA, JSON.stringify(VENDEDORES_LA)]
  );
  const recusadas = new Set(resposta.recusadas.map((r) => r.conecta_id));
  await comoServico(conecta.db, `select public.encomendas_envio_notas_resultado($1::uuid[], $2::uuid[], $3::jsonb) as r`, [
    lote.encomendas.map((e) => e.conecta_id).filter((id) => !recusadas.has(id as string)),
    lote.canceladas.map((c) => c.conecta_id).filter((id) => !recusadas.has(id)),
    JSON.stringify(resposta.recusadas),
  ]);
  return { lote, resposta };
};

/** Uma volta da busca: a fila de lá depois do marcador → o CONECTA; o marcador anda */
const buscarEventos = async () => {
  const depois = Number(await comoServico<number>(conecta.db, `select public.encomendas_notas_marcador() as r`));
  const fila = await comoServico<{ eventos: unknown[]; ultimo: number }>(notas, `select public.conecta_eventos_depois($1, 500) as r`, [depois]);
  if (fila.eventos.length === 0) return { fila, feito: null };
  const feito = await comoServico<{ aplicadas: number; repetidas: number; recusadas: unknown[] }>(
    conecta.db,
    `select public.encomendas_receber_das_notas($1::jsonb) as r`,
    [JSON.stringify(fila.eventos)]
  );
  await comoServico(conecta.db, `select public.encomendas_notas_marcador_salvar($1) as r`, [fila.ultimo]);
  return { fila, feito };
};

let numero = 0;
/** Uma encomenda que Compras pediu ao fornecedor no CONECTA */
const pedidaNoConecta = async (vendedor: 'bia' | 'sara' | 'jose', mudar: Record<string, string> = {}): Promise<string> => {
  numero++;
  const campos: Record<string, string> = {
    codigo: `'OC${numero}'`, codigo_cotado: `'OC${numero}'`, origem: `'b2b'`, fornecedor_chave: `'dpk'`, fornecedor_nome: `'DPK'`,
    marca: `'MAHLE'`, descricao: `'FILTRO DE OLEO'`, quantidade: '2', observacao: `'Cliente Teste 99999-0000'`,
    vendedor_id: `'${vendedor}'`, loja: vendedor === 'sara' ? `'Santa Rita'` : `'Pirassununga'`, situacao: `'pedido_realizado'`,
    cancelavel_ate: 'now()', pedido_em: 'now()', pedido_por: `'caio'`, custo: '8.69', prazo: `'2 dias'`, ...mudar,
  };
  const r = await conecta.db.query<{ id: string }>(
    `insert into public.encomendas (${Object.keys(campos).join(', ')}) values (${Object.values(campos).join(', ')}) returning id`
  );
  return r.rows[0].id;
};

const la = async (conectaId: string) =>
  (await notas.query<Record<string, any>>(`select * from public.encomendas where conecta_id = $1`, [conectaId])).rows[0];
const aqui = async (id: string) =>
  (await conecta.db.query<Record<string, any>>(`select * from public.encomendas where id = $1`, [id])).rows[0];

/** O lançador lança a nota lá e liga a encomenda, pela função de sempre da tela */
const lancarNota = async (nf: string, itens: { id: string; qtd: number }[]): Promise<string> => {
  const n = await notas.query<{ id: string }>(
    `insert into public.notas (numero_nf, controle, fornecedor_codigo) values ($1, $2, 'F123') returning id`,
    [nf, `C${nf}`]
  );
  await notas.query(`select * from public.receber_encomendas_parcial($1::jsonb, $2::uuid)`, [JSON.stringify(itens), n.rows[0].id]);
  return n.rows[0].id;
};
const conferir = (nota: string) =>
  notas.query(`update public.notas set status = 'em_conferencia', conferencia_iniciada_em = now() where id = $1`, [nota]);
const concluir = (nota: string) =>
  notas.query(`update public.notas set status = 'concluida', conferencia_concluida_em = now() where id = $1`, [nota]);

// ---------------------------------------------------------------------

test('A FUNÇÃO DA TELA DE LÁ, recriada, é a de produção mais a linha de encomenda_notas', () => {
  const sql = daPasta('conecta-encomendas.sql');
  const inicio = sql.indexOf('CREATE OR REPLACE FUNCTION public.receber_encomendas_parcial');
  const recriada = sql.slice(inicio, sql.indexOf('$function$;', inicio) + '$function$;'.length);
  const semALinhaNova = recriada.replace(
    /\n      -- A linha a mais \(CONECTA, 23\/12\/2026\)[^\n]*\n      INSERT INTO public\.encomenda_notas[^\n]*\n      VALUES[^\n]*\n      ON CONFLICT[^\n]*/,
    ''
  );
  expect(semALinhaNova).not.toBe(recriada);
  expect(semALinhaNova.trim()).toBe(daPasta('teste/receber-encomendas-parcial-de-producao.sql').trim());
});

describe('a ida: a encomenda pedida no CONECTA aparece lá', () => {
  test('ENTRA PREENCHIDA COMO AS DIGITADAS LÁ: todos os campos do formulário (Elias, 23/12/2026)', async () => {
    const id = await pedidaNoConecta('sara');
    const { resposta } = await enviarLote();
    expect(resposta).toMatchObject({ recebidas: 1, recusadas: [] });
    const e = await la(id);
    expect({
      codigo_peca: e.codigo_peca, descricao: e.descricao, fornecedor: e.fornecedor, quantidade: Number(e.quantidade),
      vendedor_nome: e.vendedor_nome, vendedor_loja: e.vendedor_loja, status: e.status, pedido_enviado: e.pedido_enviado,
      cadastro: e.cadastro, created_by: e.created_by, valor_custo: e.valor_custo, filial: e.filial, nota_id: e.nota_id,
    }).toEqual({
      codigo_peca: `OC${numero}`, descricao: 'FILTRO DE OLEO', fornecedor: 'DPK', quantidade: 2,
      // O vendedor da lista de lá (casado pelo primeiro nome e pela loja)
      vendedor_nome: 'Sara', vendedor_loja: 'Sta Rita', status: 'pendente', pedido_enviado: 'enviado',
      cadastro: 'verificar', created_by: JULIANA_LA, valor_custo: '8.69', filial: 'pirassununga', nota_id: null,
    });
    expect(e.data).toBeTruthy();
    // A observação do vendedor primeiro, como a digitada; o resto depois
    expect(e.observacao).toBe('Cliente Teste 99999-0000 · MAHLE · prazo 2 dias · via CONECTA');
    const hist = await notas.query(`select usuario_nome, status_novo, observacao from public.encomenda_historico where encomenda_id = $1`, [e.id]);
    expect(hist.rows).toEqual([{ usuario_nome: 'CONECTA', status_novo: 'pendente', observacao: 'Encomenda recebida do CONECTA' }]);
  });

  test('O VENDEDOR DA LISTA DE LÁ: mesmo nome completo ou mesmo primeiro nome, na mesma loja — senão, o nome completo', async () => {
    const vendedor = async (nome: string, loja: string) =>
      (await notas.query<{ r: string }>(`select public.conecta_vendedor_da_lista($1, $2, $3::jsonb) as r`, [nome, loja, JSON.stringify(VENDEDORES_LA)])).rows[0].r;
    expect(await vendedor('Sara Santos', 'Sta Rita')).toBe('Sara');
    // Nome completo igual ao da lista, sem acento e em minúsculas
    expect(await vendedor('bia  balcao', 'Pirassununga')).toBe('BIA BALCÃO');
    // Mesmo primeiro nome, outra loja: não é ela
    expect(await vendedor('Sara Santos', 'Pirassununga')).toBe('Sara Santos');
    // Ninguém com o nome na loja: o nome completo, como veio
    expect(await vendedor('Zeca Zanon', 'Pirassununga')).toBe('Zeca Zanon');
    // Duas Carlas na mesma loja: não escolhe uma — o nome completo
    const duasNaLoja = [...VENDEDORES_LA, { nome: 'CARLA', loja: 'Pirassununga' }];
    expect(
      (await notas.query<{ r: string }>(`select public.conecta_vendedor_da_lista('Carla Costa', 'Pirassununga', $1::jsonb) as r`, [JSON.stringify(duasNaLoja)])).rows[0].r
    ).toBe('Carla Costa');
    expect(await vendedor('Carla Costa', 'Porto Ferreira')).toBe('Carla');
    // Nome de lá com duas palavras: casa com o nome completo que começa por elas
    const comSobrenome = [...VENDEDORES_LA, { nome: 'Carlos Daniel', loja: 'Porto Ferreira' }, { nome: 'Carlos', loja: 'Palmeiras' }];
    const casa = async (nome: string, loja: string) =>
      (await notas.query<{ r: string }>(`select public.conecta_vendedor_da_lista($1, $2, $3::jsonb) as r`, [nome, loja, JSON.stringify(comSobrenome)])).rows[0].r;
    expect(await casa('Carlos Daniel Souza', 'Porto Ferreira')).toBe('Carlos Daniel');
    // "Carlos Augusto" não é o "Carlos Daniel"; e só um pedaço da palavra não vale
    expect(await casa('Carlos Augusto', 'Porto Ferreira')).toBe('Carlos Augusto');
    expect(await casa('Carlosmar Silva', 'Palmeiras')).toBe('Carlosmar Silva');
    expect(await casa('Carlos Lima', 'Palmeiras')).toBe('Carlos');
    // Primeiro e último lá, nome do meio no CONECTA (a consulta do Elias, 23/12/2026)
    const comMeio = [
      { nome: 'Marco Perna', loja: 'Descalvado' },
      { nome: 'Marcos Penteado', loja: 'Pirassununga' },
      { nome: 'Fernando', loja: 'Porto Ferreira' },
    ];
    const meio = async (nome: string, loja: string) =>
      (await notas.query<{ r: string }>(`select public.conecta_vendedor_da_lista($1, $2, $3::jsonb) as r`, [nome, loja, JSON.stringify(comMeio)])).rows[0].r;
    expect(await meio('Marco Antonio Perna', 'Descalvado')).toBe('Marco Perna');
    expect(await meio('Marcos Antonio Penteado', 'Pirassununga')).toBe('Marcos Penteado');
    // Faltando a palavra de lá, ou fora da ordem, não é ele
    expect(await meio('Marco Antonio Silva', 'Descalvado')).toBe('Marco Antonio Silva');
    expect(await meio('Perna Marco', 'Descalvado')).toBe('Perna Marco');
    expect(await meio('Marco Pernambuco', 'Descalvado')).toBe('Marco Pernambuco');
    // O nome de lá no MEIO do nome completo não é ele: "Luiz Fernando" não vira "Fernando" sozinho
    expect(await meio('Luiz Fernando Tofani', 'Porto Ferreira')).toBe('Luiz Fernando Tofani');
  });

  test('O APELIDO: quem a regra não acha vai pelo nome lá ligado no CONECTA — se ele estiver na lista da loja', async () => {
    const vendedor = async (nome: string, loja: string, apelido: string | null) =>
      (await notas.query<{ r: string }>(`select public.conecta_vendedor_da_lista($1, $2, $3::jsonb, $4) as r`, [nome, loja, JSON.stringify(VENDEDORES_LA), apelido])).rows[0].r;
    expect(await vendedor('José Daniel Teste', 'Pirassununga', 'Zezão')).toBe('Zezão');
    expect(await vendedor('José Daniel Teste', 'Pirassununga', 'zezao')).toBe('Zezão');
    // Digitado errado, ou de outra loja: não inventa vendedor — vale a regra do nome
    expect(await vendedor('José Daniel Teste', 'Pirassununga', 'Zezinho')).toBe('José Daniel Teste');
    expect(await vendedor('José Daniel Teste', 'Sta Rita', 'Zezão')).toBe('José Daniel Teste');
    expect(await vendedor('Sara Santos', 'Sta Rita', null)).toBe('Sara');

    // De ponta a ponta: a ligação no CONECTA leva a encomenda ao nome dele lá
    await conecta.db.exec(`insert into public.vendedores_no_sistema_das_notas (colaborador_id, nome_la) values ('jose', 'Zezão') on conflict do nothing`);
    const id = await pedidaNoConecta('jose');
    await enviarLote();
    expect((await la(id)).vendedor_nome).toBe('Zezão');
  });

  test('o fornecedor como se digita lá: curto e em maiúsculas; fora do B2B, o nome', async () => {
    const r = await comoServico<RespostaDeLa>(notas, `select public.conecta_receber_encomendas($1::jsonb, '[]'::jsonb, $2::uuid, '[]'::jsonb) as r`, [
      JSON.stringify([
        { conecta_id: '00000000-0000-0000-0000-0000000000b1', codigo: 'X1', quantidade: 1, loja: 'Palmeiras', vendedor_nome: 'V', fornecedor_sigla: 'CHG', fornecedor_nome: 'CHG Automotiva' },
        { conecta_id: '00000000-0000-0000-0000-0000000000b2', codigo: 'X2', quantidade: 1, loja: 'Palmeiras', vendedor_nome: 'V', fornecedor_nome: 'Distribuidora de fora' },
      ]),
      JULIANA_LA,
    ]);
    expect(r.recebidas).toBe(2);
    expect((await la('00000000-0000-0000-0000-0000000000b1')).fornecedor).toBe('CHG');
    expect((await la('00000000-0000-0000-0000-0000000000b2')).fornecedor).toBe('DISTRIBUIDORA DE FORA');
  });

  test('mandar de novo não duplica; a que lá aceitou não vai de novo', async () => {
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    // O CONECTA esquecendo que mandou (a resposta se perdeu): manda de novo
    await conecta.db.query(`update public.encomendas_envio_notas set enviada_em = null where encomenda_id = $1`, [id]);
    const { resposta } = await enviarLote();
    expect(resposta).toMatchObject({ recebidas: 0, atualizadas: 1 });
    expect((await notas.query(`select count(*)::int as n from public.encomendas where conecta_id = $1`, [id])).rows[0]).toEqual({ n: 1 });
    // Aceita: o lote seguinte não a leva
    const { lote } = await enviarLote();
    expect(lote.encomendas.map((e) => e.conecta_id)).not.toContain(id);
  });

  test('a torta volta recusada com o motivo, sem derrubar as outras', async () => {
    const r = await comoServico<RespostaDeLa>(notas, `select public.conecta_receber_encomendas($1::jsonb, '[]'::jsonb, $2::uuid, '[]'::jsonb) as r`, [
      JSON.stringify([
        { conecta_id: 'não-é-uuid', codigo: 'X', quantidade: 1, loja: 'Pirassununga', vendedor_nome: 'V' },
        { conecta_id: '00000000-0000-0000-0000-0000000000a1', codigo: 'X', quantidade: 0, loja: 'Pirassununga', vendedor_nome: 'V' },
        { conecta_id: '00000000-0000-0000-0000-0000000000a2', codigo: 'X', quantidade: 1, loja: 'Rede', vendedor_nome: 'V' },
        { conecta_id: '00000000-0000-0000-0000-0000000000a3', codigo: '', quantidade: 1, loja: 'Palmeiras', vendedor_nome: 'V' },
        { conecta_id: '00000000-0000-0000-0000-0000000000a4', codigo: 'BOA1', quantidade: 1, loja: 'Palmeiras', vendedor_nome: 'Vânia' },
      ]),
      JULIANA_LA,
    ]);
    expect(r.recebidas).toBe(1);
    expect(r.recusadas.map((x) => x.motivo)).toEqual([
      'conecta_id, quantidade, custo ou pedido_em em formato inválido',
      'quantidade fora de 1 a 999',
      'loja desconhecida',
      'código vazio ou com mais de 60 caracteres',
    ]);
  });

  test('cancelada no CONECTA depois de ir: lá sai da lista das pendentes, com a venda cancelada', async () => {
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    await conecta.db.query(`update public.encomendas set situacao = 'cancelada', cancelada_em = now() where id = $1`, [id]);
    const { lote, resposta } = await enviarLote();
    expect(lote.canceladas).toContainEqual({ conecta_id: id, destino: null });
    expect(resposta.canceladas).toBe(1);
    const e = await la(id);
    expect([e.status, e.venda_status, e.observacao.endsWith('Cancelada no CONECTA')]).toEqual(['concluida', 'cancelada', true]);
    // O cancelamento aceito não vai de novo
    expect((await enviarLote()).lote.canceladas.map((c) => c.conecta_id)).not.toContain(id);
  });
});

describe('a volta: o que acontece com a nota lá chega ao CONECTA', () => {
  test('lançada, em conferência, conferida: a NF, a chegada pela regra do botão e "Veio 1 de 2"', async () => {
    await buscarEventos(); // a fila de antes
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    const encLa = await la(id);

    const nota = await lancarNota('555001', [{ id: encLa.id, qtd: 1 }]);
    let { feito } = await buscarEventos();
    expect(feito).toMatchObject({ aplicadas: 1, recusadas: [] });
    let e = await aqui(id);
    expect([e.nota_numero, e.nota_controle, e.nota_fornecedor_codigo, e.situacao]).toEqual(['555001', 'C555001', 'F123', 'pedido_realizado']);

    await conferir(nota);
    ({ feito } = await buscarEventos());
    expect(feito).toMatchObject({ aplicadas: 1 });
    e = await aqui(id);
    // A chegada pela regra do botão de Compras: em Pirassununga, em conferência
    expect(e.situacao).toBe('em_conferencia');

    await concluir(nota);
    await buscarEventos();
    e = await aqui(id);
    expect([e.quantidade, e.quantidade_recebida, e.nota_conferencia_concluida_em !== null]).toEqual([2, 1, true]);
    // Lá, a encomenda segue pendente esperando a outra peça
    expect((await la(id)).status).toBe('pendente');
  });

  test('A SEGUNDA NOTA DA MESMA ENCOMENDA também chega — hoje lá só a primeira fica em nota_id', async () => {
    const id = await pedidaNoConecta('sara');
    await enviarLote();
    const encLa = await la(id);
    // As duas notas lançadas antes de a primeira ser conferida
    const n1 = await lancarNota('555101', [{ id: encLa.id, qtd: 1 }]);
    const n2 = await lancarNota('555102', [{ id: encLa.id, qtd: 1 }]);
    await concluir(n1);
    await buscarEventos();
    // A conferida conta só o que veio nas notas já conferidas — não o só lançado
    expect([(await aqui(id)).quantidade_recebida, (await aqui(id)).nota_numero]).toEqual([1, '555101']);
    await concluir(n2);
    await buscarEventos();
    expect((await aqui(id)).quantidade_recebida).toBe(2);
    expect((await la(id)).nota_id).toBe(n1);
  });

  test('cada evento vai uma vez: buscar de novo do zero só dá "repetida"; mudar a nota de novo não repete', async () => {
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    const nota = await lancarNota('555201', [{ id: (await la(id)).id, qtd: 2 }]);
    await conferir(nota);
    await concluir(nota);
    await buscarEventos();
    await notas.query(`update public.notas set status = 'em_conferencia' where id = $1`, [nota]);
    await concluir(nota);
    expect((await buscarEventos()).fila.eventos).toEqual([]);
    const tudo = await comoServico<{ eventos: unknown[] }>(notas, `select public.conecta_eventos_depois(0, 500) as r`);
    const feito = await comoServico<{ aplicadas: number; repetidas: number }>(
      conecta.db,
      `select public.encomendas_receber_das_notas($1::jsonb) as r`,
      [JSON.stringify(tudo.eventos)]
    );
    expect(feito.aplicadas).toBe(0);
    expect(feito.repetidas).toBe(tudo.eventos.length);
  });

  test('encomenda digitada lá (sem o CONECTA) não gera evento nenhum', async () => {
    const antes = (await comoServico<{ ultimo: number }>(notas, `select public.conecta_eventos_depois(0, 500) as r`)).ultimo;
    const r = await notas.query<{ id: string }>(
      `insert into public.encomendas (codigo_peca, descricao, vendedor_nome, vendedor_loja, created_by) values ('MAN1', 'PECA', 'V', 'Palmeiras', $1) returning id`,
      [JULIANA_LA]
    );
    const nota = await lancarNota('555301', [{ id: r.rows[0].id, qtd: 1 }]);
    await concluir(nota);
    expect((await comoServico<{ ultimo: number }>(notas, `select public.conecta_eventos_depois(0, 500) as r`)).ultimo).toBe(antes);
  });

  test('o que vai da nota: datas, códigos e a loja — sem nome, sem observação, sem divergência', async () => {
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    const nota = await lancarNota('555401', [{ id: (await la(id)).id, qtd: 1 }]);
    await notas.query(`update public.notas set observacoes = 'Fulano de Tal', divergencia_observacao = 'faltou caixa' where id = $1`, [nota]);
    await concluir(nota);
    const tudo = JSON.stringify((await comoServico<{ eventos: unknown[] }>(notas, `select public.conecta_eventos_depois(0, 500) as r`)).eventos);
    expect(tudo).not.toContain('Fulano');
    expect(tudo).not.toContain('faltou caixa');
    const um = (await comoServico<{ eventos: any[] }>(notas, `select public.conecta_eventos_depois(0, 500) as r`)).eventos.find(
      (x) => x.conecta_id === id && x.situacao === 'conferida'
    );
    expect(Object.keys(um.nota).sort()).toEqual(
      ['conferencia_concluida_em', 'conferencia_iniciada_em', 'controle', 'fornecedor_codigo', 'lancada_em', 'loja', 'numero_nf'].sort()
    );
    expect(um.nota.loja).toBe('pirassununga');
  });
});

describe('TODOS OS PASSOS (Elias, 23/12/2026)', () => {
  const avisosDo = async (vendedor: string, desde: string) =>
    (
      await conecta.db.query<{ aviso_encomenda: string; texto: string }>(
        `select m.aviso_encomenda, m.texto from public.mensagens m
          where m.conversa_id = public.conversa_com_compras($1) and m.aviso_encomenda is not null and m.criado_em >= $2::timestamptz
          order by m.criado_em, m.id`,
        [vendedor, desde]
      )
    ).rows;

  test('pedida → NF lançada → em conferência → conferida → vendida no RSYS: o vendedor ouve cada passo, e a venda a dá como entregue', async () => {
    await buscarEventos();
    const id = await pedidaNoConecta('bia');
    await enviarLote();
    const inicio = (await conecta.db.query<{ t: string }>(`select now()::text as t`)).rows[0].t;
    const encLa = await la(id);

    const nota = await lancarNota('556001', [{ id: encLa.id, qtd: 2 }]);
    await buscarEventos();
    await conferir(nota);
    await buscarEventos();
    await concluir(nota);
    await buscarEventos();
    const avisos = await avisosDo('bia', inicio);
    expect(avisos.map((a) => a.aviso_encomenda)).toEqual(['nota_lancada', 'em_conferencia', 'conferida']);
    expect(avisos[0].texto).toEndWith('NF 556001');
    expect(avisos[2].texto).toEndWith('Veio 2 de 2');
    expect((await aqui(id)).situacao).toBe('em_conferencia');

    // A venda chega lá pela importação da planilha do RSYS
    await notas.query(`update public.encomendas set venda_status = 'vendida', pedido_venda = '9001', venda_confirmada_em = now() where id = $1`, [encLa.id]);
    const { feito } = await buscarEventos();
    expect(feito).toMatchObject({ aplicadas: 1, recusadas: [] });
    expect((await aqui(id)).situacao).toBe('entregue');
    // E o vendedor não ouve nada por ela
    expect((await avisosDo('bia', inicio)).length).toBe(3);
    // Vender de novo (a planilha importada outra vez) não manda outro evento
    await notas.query(`update public.encomendas set venda_status = 'aguardando_confirmacao' where id = $1`, [encLa.id]);
    await notas.query(`update public.encomendas set venda_status = 'vendida' where id = $1`, [encLa.id]);
    expect((await buscarEventos()).fila.eventos).toEqual([]);
  });

  test('O CLIENTE DESISTIU: o destino que Compras deu chega lá — devolver (venda cancelada) ou estoque', async () => {
    const devolver = await pedidaNoConecta('bia');
    const estoque = await pedidaNoConecta('bia');
    const vendida = await pedidaNoConecta('bia');
    await enviarLote();
    // A que já tinha sido vendida lá não muda
    await notas.query(`update public.encomendas set venda_status = 'vendida' where conecta_id = $1`, [vendida]);
    for (const [id, destino] of [[devolver, 'devolver'], [estoque, 'estoque'], [vendida, 'devolver']]) {
      await conecta.db.query(
        `update public.encomendas set desistiu_em = now(), situacao = 'cancelada', cancelada_em = now(), destino_da_peca = $2 where id = $1`,
        [id, destino]
      );
    }
    const { lote, resposta } = await enviarLote();
    expect(lote.canceladas).toContainEqual({ conecta_id: devolver, destino: 'devolver' });
    expect(resposta).toMatchObject({ canceladas: 2, recusadas: [] });
    const d = await la(devolver);
    expect([d.status, d.venda_status, d.venda_observacao]).toEqual(['concluida', 'cancelada', 'Cliente desistiu · devolver ao fornecedor (decidido no CONECTA)']);
    const e = await la(estoque);
    expect([e.status, e.venda_status, e.venda_observacao]).toEqual(['concluida', 'estoque', 'Cliente desistiu · peça para o estoque (decidido no CONECTA)']);
    expect((await la(vendida)).venda_status).toBe('vendida');
  });
});

describe('a porta lá: só a chave de serviço', () => {
  test('ninguém logado chama as funções da integração nem lê a fila', async () => {
    await notas.exec(`set role authenticated`);
    try {
      for (const sql of [
        `select public.conecta_receber_encomendas('[]'::jsonb, '[]'::jsonb, '${JULIANA_LA}'::uuid, '[]'::jsonb)`,
        `select public.conecta_eventos_depois(0, 10)`,
        `select * from public.conecta_eventos`,
        `select public.conecta_enfileirar_da_nota(gen_random_uuid(), null)`,
      ]) {
        await expect(notas.query(sql)).rejects.toThrow(/permission denied/);
      }
    } finally {
      await notas.exec('reset role');
    }
  });

  test('a fila entrega no máximo 500, em ordem, e o "ultimo" nunca volta', async () => {
    const r = await comoServico<{ eventos: unknown[]; ultimo: number }>(notas, `select public.conecta_eventos_depois(999999, 9999) as r`);
    expect(r).toEqual({ eventos: [], ultimo: 999999 });
    const tudo = await comoServico<{ eventos: { evento_id: string }[]; ultimo: number }>(notas, `select public.conecta_eventos_depois(0, 2) as r`);
    expect(tudo.eventos).toHaveLength(2);
  });
});
