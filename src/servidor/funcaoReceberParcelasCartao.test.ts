/**
 * O ARQUIVO QUE VAI PARA O SUPABASE (`receber-parcelas-cartao`), testado
 * como ele é: carregado com um Deno de mentira e um banco de mentira. A
 * porta só abre com a chave; o lote conferido vai inteiro numa gravação.
 * Dados INVENTADOS.
 */
import { test, expect, beforeAll, beforeEach, describe } from 'bun:test';
import { readFileSync } from 'fs';
import { gerarFuncaoCartoes, DESTINO_CARTOES } from '../../scripts/gerar-funcao-apurar';

let tratar: (req: Request) => Promise<Response>;
let ambiente: Record<string, string | undefined>;
let falharGravacao = false;
const pedidos: { url: string; headers: Record<string, string>; corpo: any }[] = [];

const parcela = (mudar: Record<string, unknown> = {}) => ({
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

const enviar = async (corpo: unknown, chave: string | null = 'chave-dos-cartoes', metodo = 'POST') => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (chave !== null) headers['x-chave'] = chave;
  const r = await tratar(
    new Request('https://funcao/receber-parcelas-cartao', {
      method: metodo,
      headers,
      body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
    })
  );
  return { status: r.status, corpo: await r.json() };
};

test('o arquivo colado no Supabase está em dia com o código', async () => {
  // Mudou uma regra e esqueceu de gerar? Rode: bun scripts/gerar-funcao-apurar.ts
  expect(readFileSync(DESTINO_CARTOES, 'utf8').replace(/\r\n/g, '\n')).toBe(await gerarFuncaoCartoes());
});

beforeAll(async () => {
  (globalThis as any).Deno = {
    env: { get: (n: string) => ambiente[n] },
    serve: (h: typeof tratar) => {
      tratar = h;
    },
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const corpo = JSON.parse(String(init.body));
    pedidos.push({ url, headers: init.headers as Record<string, string>, corpo });
    // A recusa do Postgres traz a linha inteira na mensagem
    if (falharGravacao)
      return new Response(JSON.stringify({ code: '23514', message: 'violates check', details: 'Failing row contains (1-900001, Leme, 123456)' }), { status: 400 });
    return new Response(JSON.stringify([{ gravadas: corpo.p_parcelas.length, removidas: corpo.p_removidas.length }]), { status: 200 });
  };
  await import(`../../${DESTINO_CARTOES}`);
});

beforeEach(() => {
  ambiente = {
    SUPABASE_URL: 'https://banco',
    SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
    CARTOES_API_CHAVE: 'chave-dos-cartoes',
  };
  falharGravacao = false;
  pedidos.length = 0;
});

describe('a porta', () => {
  test('sem a chave, ou com a chave errada: 401 e nada vai ao banco', async () => {
    // (espaço nas pontas não conta: o próprio cabeçalho HTTP o corta)
    for (const chave of [null, '', 'chave-errada', 'chave-dos-cartoes-', 'chave-dos-cartoe', 'CHAVE-DOS-CARTOES']) {
      expect((await enviar({ parcelas: [parcela()] }, chave)).status).toBe(401);
    }
    expect(pedidos).toEqual([]);
  });

  test('sem a chave configurada no Supabase, ninguém entra — nem quem manda vazio', async () => {
    ambiente.CARTOES_API_CHAVE = undefined;
    expect((await enviar({ parcelas: [parcela()] }, '')).status).toBe(401);
    expect((await enviar({ parcelas: [parcela()] }, 'undefined')).status).toBe(401);
    expect(pedidos).toEqual([]);
  });

  test('só POST', async () => {
    expect((await enviar(null, 'chave-dos-cartoes', 'GET')).status).toBe(405);
    expect(pedidos).toEqual([]);
  });

  test('corpo que não é JSON, ou lote grande demais: recusado sem ir ao banco', async () => {
    expect((await enviar('{parcelas:', 'chave-dos-cartoes')).status).toBe(400);
    const muitas = Array.from({ length: 501 }, (_, i) => parcela({ id: `1-${900000 + i}` }));
    expect((await enviar({ parcelas: muitas })).status).toBe(413);
    expect(pedidos).toEqual([]);
  });
});

describe('o recebimento', () => {
  test('o lote conferido vai numa gravação só, pela chave de serviço; a resposta conta e lista as recusadas', async () => {
    const r = await enviar({
      parcelas: [parcela(), parcela({ id: '1-900002', loja: 'Leme' }), parcela({ id: '15-900003', loja: 'Palmeiras', empresa: 15, cliente: 'Fulano' })],
      removidas: ['1-800001'],
    });
    expect(r).toEqual({
      status: 200,
      corpo: { gravadas: 2, removidas: 1, recusadas: [{ id: '1-900002', motivo: 'Loja desconhecida: Leme' }] },
    });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].url).toBe('https://banco/rest/v1/rpc/cartoes_receber_parcelas');
    expect(pedidos[0].headers.Authorization).toBe('Bearer chave-de-servico');
    expect(pedidos[0].corpo.p_parcelas.map((p: { id: string }) => p.id)).toEqual(['1-900001', '15-900003']);
    expect(pedidos[0].corpo.p_removidas).toEqual(['1-800001']);
    // O que veio a mais (dado de cliente) não chega ao banco
    expect(JSON.stringify(pedidos[0].corpo)).not.toContain('Fulano');
  });

  test('o banco falhou: 500, sem eco do que foi enviado — nem na resposta, nem no registro do Supabase', async () => {
    falharGravacao = true;
    const registro: string[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
    try {
      const r = await enviar({ parcelas: [parcela()] });
      expect(r.status).toBe(500);
      expect(JSON.stringify(r.corpo)).not.toContain('900001');
    } finally {
      console.error = original;
    }
    expect(registro.join('\n')).toContain('23514');
    expect(registro.join('\n')).not.toContain('Failing row');
    expect(registro.join('\n')).not.toContain('123456');
  });
});
