/**
 * O ARQUIVO QUE VAI PARA O SUPABASE (`receber-situacao-encomendas`),
 * testado como ele é: carregado com um Deno de mentira e um banco de
 * mentira. A porta só abre com a chave; o lote vai inteiro numa chamada.
 * Dados INVENTADOS.
 */
import { test, expect, beforeAll, beforeEach, describe } from 'bun:test';
import { readFileSync } from 'fs';
import { gerarFuncaoEncomendasNotas, DESTINO_ENCOMENDAS_NOTAS } from '../../scripts/gerar-funcao-apurar';

let tratar: (req: Request) => Promise<Response>;
let ambiente: Record<string, string | undefined>;
let respostaDoBanco: () => Response;
let respostaDoAviso: () => Response;
const pedidos: { url: string; headers: Record<string, string>; corpo: any }[] = [];

const evento = { evento_id: 'ev-1', conecta_id: '00000000-0000-0000-0000-000000000001', situacao: 'em_conferencia', ocorrido_em: '2026-12-18T10:00:00-03:00' };

const enviar = async (corpo: unknown, chave: string | null = 'chave-das-notas', metodo = 'POST') => {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (chave !== null) headers['x-chave'] = chave;
  const r = await tratar(
    new Request('https://funcao/receber-situacao-encomendas', {
      method: metodo,
      headers,
      body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
    })
  );
  return { status: r.status, corpo: await r.json() };
};

test('o arquivo colado no Supabase está em dia com o código', async () => {
  // Mudou uma regra e esqueceu de gerar? Rode: bun scripts/gerar-funcao-apurar.ts
  expect(readFileSync(DESTINO_ENCOMENDAS_NOTAS, 'utf8').replace(/\r\n/g, '\n')).toBe(await gerarFuncaoEncomendasNotas());
});

test('a comparação da chave é a mesma da receber-parcelas-cartao (a cópia que está no ar)', () => {
  const corpo = (arquivo: string) => {
    const t = readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
    const i = t.indexOf('const mesmaChave = ');
    return t.slice(i, t.indexOf('\n};\n', i) + 3);
  };
  const daqui = corpo('src/servidor/chaveDeFora.ts');
  expect(daqui.length).toBeGreaterThan(200);
  expect(corpo('src/servidor/funcaoReceberParcelasCartao.ts')).toBe(daqui);
});

beforeAll(async () => {
  (globalThis as any).Deno = {
    env: { get: (n: string) => ambiente[n] },
    serve: (h: typeof tratar) => {
      tratar = h;
    },
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    pedidos.push({ url, headers: init.headers as Record<string, string>, corpo: JSON.parse(String(init.body)) });
    return url.includes('/functions/v1/enviar-aviso') ? respostaDoAviso() : respostaDoBanco();
  };
  await import(`../../${DESTINO_ENCOMENDAS_NOTAS}`);
});

beforeEach(() => {
  ambiente = {
    SUPABASE_URL: 'https://banco',
    SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
    NOTAS_API_CHAVE: 'chave-das-notas',
  };
  respostaDoBanco = () =>
    new Response(JSON.stringify({ aplicadas: 1, repetidas: 0, recusadas: [], recados: ['rec-1'] }), { status: 200 });
  respostaDoAviso = () => new Response(JSON.stringify({ pedidos: 1, entregues: 1, recusados: 0 }), { status: 200 });
  pedidos.length = 0;
});

describe('a porta', () => {
  test('sem a chave, ou com a chave errada: 401 e nada vai ao banco', async () => {
    for (const chave of [null, '', 'chave-errada', 'chave-das-notas-', 'chave-das-nota', 'CHAVE-DAS-NOTAS']) {
      expect((await enviar({ atualizacoes: [evento] }, chave)).status).toBe(401);
    }
    expect(pedidos).toEqual([]);
  });

  test('sem a chave configurada no Supabase, ninguém entra — nem quem manda vazio', async () => {
    ambiente.NOTAS_API_CHAVE = undefined;
    expect((await enviar({ atualizacoes: [evento] }, '')).status).toBe(401);
    expect((await enviar({ atualizacoes: [evento] }, 'undefined')).status).toBe(401);
    // A chave dos cartões não abre esta porta
    ambiente.NOTAS_API_CHAVE = 'chave-das-notas';
    ambiente.CARTOES_API_CHAVE = 'chave-dos-cartoes';
    expect((await enviar({ atualizacoes: [evento] }, 'chave-dos-cartoes')).status).toBe(401);
    expect(pedidos).toEqual([]);
  });

  test('só POST; corpo torto ou lote grande demais: recusado sem ir ao banco', async () => {
    expect((await enviar(null, 'chave-das-notas', 'GET')).status).toBe(405);
    expect((await enviar('{atualizacoes:')).status).toBe(400);
    expect((await enviar([evento])).status).toBe(400);
    expect((await enviar({ atualizacoes: 'tudo' })).status).toBe(400);
    expect((await enviar(null)).status).toBe(400);
    expect((await enviar({ atualizacoes: Array.from({ length: 501 }, () => evento) })).status).toBe(413);
    expect(pedidos).toEqual([]);
  });
});

describe('o recebimento', () => {
  test('o lote vai inteiro numa chamada, pela chave de serviço; a resposta não leva os recados', async () => {
    const r = await enviar({ atualizacoes: [evento, { ...evento, evento_id: 'ev-2' }], outro: 'campo' });
    expect(r).toEqual({ status: 200, corpo: { aplicadas: 1, repetidas: 0, recusadas: [] } });
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].url).toBe('https://banco/rest/v1/rpc/encomendas_receber_das_notas');
    expect(pedidos[0].headers.Authorization).toBe('Bearer chave-de-servico');
    expect(pedidos[0].corpo).toEqual({ p_atualizacoes: [evento, { ...evento, evento_id: 'ev-2' }] });
  });

  test('integração desligada no banco: 503 (guarde e mande depois)', async () => {
    respostaDoBanco = () => new Response(JSON.stringify({ code: '55000', message: 'desligada' }), { status: 400 });
    const r = await enviar({ atualizacoes: [evento] });
    expect(r.status).toBe(503);
    expect(r.corpo.erro).toContain('desligada');
  });

  test('o banco falhou: 500, sem eco do que foi enviado — nem na resposta, nem no registro do Supabase', async () => {
    respostaDoBanco = () =>
      new Response(JSON.stringify({ code: '23502', message: 'null value', details: 'Failing row contains (ev-1, Cliente Teste)' }), { status: 400 });
    const registro: string[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
    try {
      const r = await enviar({ atualizacoes: [evento] });
      expect(r.status).toBe(500);
      expect(JSON.stringify(r.corpo)).not.toContain('ev-1');
    } finally {
      console.error = original;
    }
    expect(registro.join('\n')).toContain('23502');
    expect(registro.join('\n')).not.toContain('Failing row');
    expect(registro.join('\n')).not.toContain('Cliente Teste');
  });
});

describe('o aviso no celular', () => {
  const comAviso = () => {
    ambiente.APURAR_SEGREDO = 'segredo-dos-agendamentos';
    ambiente.SUPABASE_ANON_KEY = 'chave-publica';
  };
  const avisos = () => pedidos.filter((p) => p.url.includes('/functions/v1/enviar-aviso'));

  test('depois de gravar, os recados vão à enviar-aviso com o segredo dos agendamentos — só os ids', async () => {
    comAviso();
    const r = await enviar({ atualizacoes: [evento] });
    expect(r).toEqual({ status: 200, corpo: { aplicadas: 1, repetidas: 0, recusadas: [] } });
    expect(pedidos.map((p) => p.url)).toEqual([
      'https://banco/rest/v1/rpc/encomendas_receber_das_notas',
      'https://banco/functions/v1/enviar-aviso',
    ]);
    expect(avisos()[0].headers['x-apurar-segredo']).toBe('segredo-dos-agendamentos');
    expect(avisos()[0].headers.apikey).toBe('chave-publica');
    // Nem a chave das notas nem a de serviço viajam para o aviso
    expect(JSON.stringify(avisos()[0].headers)).not.toContain('chave-das-notas');
    expect(JSON.stringify(avisos()[0].headers)).not.toContain('chave-de-servico');
    expect(avisos()[0].corpo).toEqual({ recadosDoServidor: ['rec-1'] });
  });

  test('sem recado, nada a avisar', async () => {
    comAviso();
    respostaDoBanco = () => new Response(JSON.stringify({ aplicadas: 1, repetidas: 0, recusadas: [], recados: [] }), { status: 200 });
    expect((await enviar({ atualizacoes: [evento] })).status).toBe(200);
    expect(avisos()).toEqual([]);
    // Nem o alarme falso de "sem segredo" no registro, num lote sem recado
    ambiente.APURAR_SEGREDO = undefined;
    const registro: string[] = [];
    const original = console.error;
    console.error = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
    try {
      expect((await enviar({ atualizacoes: [evento] })).status).toBe(200);
    } finally {
      console.error = original;
    }
    expect(registro).toEqual([]);
  });

  test('o aviso falhou, ou nem há segredo: a resposta é a mesma (a encomenda já mudou)', async () => {
    comAviso();
    respostaDoAviso = () => new Response('{}', { status: 503 });
    const original = console.error;
    console.error = () => {};
    try {
      expect(await enviar({ atualizacoes: [evento] })).toEqual({ status: 200, corpo: { aplicadas: 1, repetidas: 0, recusadas: [] } });
      respostaDoAviso = () => {
        throw new Error('rede caiu');
      };
      expect(await enviar({ atualizacoes: [evento] })).toEqual({ status: 200, corpo: { aplicadas: 1, repetidas: 0, recusadas: [] } });
      pedidos.length = 0;
      ambiente.APURAR_SEGREDO = undefined;
      expect(await enviar({ atualizacoes: [evento] })).toEqual({ status: 200, corpo: { aplicadas: 1, repetidas: 0, recusadas: [] } });
      expect(avisos()).toEqual([]);
    } finally {
      console.error = original;
    }
  });

  test('muitos recados vão de 100 em 100 (o teto da enviar-aviso)', async () => {
    comAviso();
    const recados = Array.from({ length: 150 }, (_, i) => `rec-${i}`);
    respostaDoBanco = () => new Response(JSON.stringify({ aplicadas: 150, repetidas: 0, recusadas: [], recados }), { status: 200 });
    await enviar({ atualizacoes: [evento] });
    expect(avisos().map((a) => a.corpo.recadosDoServidor.length)).toEqual([100, 50]);
    expect(avisos().flatMap((a) => a.corpo.recadosDoServidor)).toEqual(recados);
  });
});
