/**
 * O ARQUIVO QUE VAI PARA O SUPABASE (`enviar-encomendas-notas`), testado
 * como ele é: carregado com um Deno de mentira, um banco de mentira e um
 * sistema das notas de mentira. Só o agendamento entra; a chave só vai por
 * https; o que não foi aceito volta para a fila. Dados INVENTADOS.
 */
import { test, expect, beforeAll, beforeEach, describe } from 'bun:test';
import { readFileSync } from 'fs';
import { gerarFuncaoEnvioNotas, DESTINO_ENVIO_NOTAS } from '../../scripts/gerar-funcao-apurar';

let tratar: (req: Request) => Promise<Response>;
let ambiente: Record<string, string | undefined>;
let lote: { encomendas: Record<string, unknown>[]; canceladas: string[] };
let respostaDasNotas: () => Response | Promise<Response>;
const chamadas: { url: string; headers: Record<string, string>; corpo: any }[] = [];
const registro: string[] = [];

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const encomendaA = { conecta_id: A, codigo: 'OC1', vendedor_nome: 'Vera Vendas', quantidade: 2 };
const encomendaB = { conecta_id: B, codigo: 'OC2', vendedor_nome: 'Vera Vendas', quantidade: 1 };

const pedir = async (segredo: string | null = 'segredo-dos-agendamentos', metodo = 'POST') => {
  const headers: Record<string, string> = {};
  if (segredo !== null) headers['x-apurar-segredo'] = segredo;
  const r = await tratar(new Request('https://funcao/enviar-encomendas-notas', { method: metodo, headers, body: metodo === 'POST' ? '{}' : undefined }));
  return { status: r.status, corpo: await r.json() };
};
const paraAsNotas = () => chamadas.filter((c) => c.url.startsWith('https://notas.exemplo'));
const resultadoGravado = () => chamadas.find((c) => c.url.endsWith('/rpc/encomendas_envio_notas_resultado'))?.corpo;

test('o arquivo colado no Supabase está em dia com o código', async () => {
  // Mudou uma regra e esqueceu de gerar? Rode: bun scripts/gerar-funcao-apurar.ts
  expect(readFileSync(DESTINO_ENVIO_NOTAS, 'utf8').replace(/\r\n/g, '\n')).toBe(await gerarFuncaoEnvioNotas());
});

beforeAll(async () => {
  (globalThis as any).Deno = {
    env: { get: (n: string) => ambiente[n] },
    serve: (h: typeof tratar) => {
      tratar = h;
    },
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, headers: init.headers as Record<string, string>, corpo });
    if (url.endsWith('/rpc/encomendas_envio_notas_lote')) return new Response(JSON.stringify(lote));
    if (url.endsWith('/rpc/encomendas_envio_notas_resultado')) {
      return new Response(
        JSON.stringify({ aceitas: corpo.p_aceitas.length, canceladas: corpo.p_canceladas_aceitas.length, falhas: corpo.p_falhas.length })
      );
    }
    return respostaDasNotas();
  };
  // O registro do Supabase, guardado para o teste ler
  console.log = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
  console.error = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
  await import(`../../${DESTINO_ENVIO_NOTAS}`);
});

beforeEach(() => {
  ambiente = {
    SUPABASE_URL: 'https://banco',
    SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
    APURAR_SEGREDO: 'segredo-dos-agendamentos',
    NOTAS_RECEBER_URL: 'https://notas.exemplo/api/public/encomendas/receber',
    NOTAS_ENVIO_CHAVE: 'chave-para-as-notas',
  };
  lote = { encomendas: [encomendaA, encomendaB], canceladas: [C] };
  respostaDasNotas = () => new Response(JSON.stringify({ recebidas: 2, atualizadas: 0, canceladas: 1, recusadas: [] }));
  chamadas.length = 0;
  registro.length = 0;
});

describe('a porta', () => {
  test('só o agendamento entra: sem o segredo, ou errado, 401 e nada sai', async () => {
    for (const s of [null, '', 'chute', 'segredo-dos-agendamentos-', 'chave-para-as-notas']) {
      expect((await pedir(s)).status).toBe(401);
    }
    ambiente.APURAR_SEGREDO = undefined;
    expect((await pedir('')).status).toBe(401);
    expect((await pedir('undefined')).status).toBe(401);
    expect((await pedir(null, 'GET')).status).toBe(405);
    expect(chamadas).toEqual([]);
  });

  test('sem endereço https ou sem a chave: 503 e nada sai — a chave não vai por http', async () => {
    for (const mudar of [
      { NOTAS_RECEBER_URL: undefined },
      { NOTAS_RECEBER_URL: 'http://notas.exemplo/api/public/encomendas/receber' },
      { NOTAS_ENVIO_CHAVE: undefined },
      { NOTAS_ENVIO_CHAVE: '' },
    ]) {
      Object.assign(ambiente, mudar);
      expect((await pedir()).status).toBe(503);
      beforeEachDeNovo();
    }
    expect(chamadas).toEqual([]);
  });
});

/** Volta o ambiente ao normal no meio de um teste. */
const beforeEachDeNovo = () => {
  ambiente.NOTAS_RECEBER_URL = 'https://notas.exemplo/api/public/encomendas/receber';
  ambiente.NOTAS_ENVIO_CHAVE = 'chave-para-as-notas';
};

describe('o envio', () => {
  test('nada na fila: nem chama o sistema das notas', async () => {
    lote = { encomendas: [], canceladas: [] };
    expect(await pedir()).toEqual({ status: 200, corpo: { enviadas: 0, cancelamentos: 0, falhas: 0 } });
    expect(paraAsNotas()).toEqual([]);
    expect(resultadoGravado()).toBeUndefined();
  });

  test('o lote vai inteiro, com a chave das notas; cada chave só para o seu lado', async () => {
    expect(await pedir()).toEqual({ status: 200, corpo: { enviadas: 2, cancelamentos: 1, falhas: 0 } });
    const [ida] = paraAsNotas();
    expect(ida.url).toBe('https://notas.exemplo/api/public/encomendas/receber');
    expect(ida.headers['x-chave']).toBe('chave-para-as-notas');
    expect(ida.corpo).toEqual({ encomendas: [encomendaA, encomendaB], canceladas: [C] });
    // A chave de serviço do CONECTA nunca vai para lá; a chave das notas nunca vai ao banco
    expect(JSON.stringify(ida.headers)).not.toContain('chave-de-servico');
    for (const c of chamadas.filter((x) => x.url.startsWith('https://banco'))) {
      expect(JSON.stringify(c)).not.toContain('chave-para-as-notas');
      expect(c.headers.Authorization).toBe('Bearer chave-de-servico');
    }
    expect(resultadoGravado()).toEqual({ p_aceitas: [A, B], p_canceladas_aceitas: [C], p_falhas: [] });
  });

  test('a recusada lá volta para a fila com o motivo; id que não foi no lote é ignorado', async () => {
    respostaDasNotas = () =>
      new Response(
        JSON.stringify({
          recebidas: 1,
          recusadas: [
            { conecta_id: B, motivo: 'código desconhecido' },
            { conecta_id: '00000000-0000-0000-0000-0000000000ff', motivo: 'de outro lote' },
          ],
        })
      );
    expect(await pedir()).toEqual({ status: 200, corpo: { enviadas: 1, cancelamentos: 1, falhas: 1 } });
    expect(resultadoGravado()).toEqual({ p_aceitas: [A], p_canceladas_aceitas: [C], p_falhas: [{ conecta_id: B, motivo: 'código desconhecido' }] });
  });

  test('lá fora do ar, resposta torta ou sem conexão: o lote todo volta para a fila (502)', async () => {
    const casos: [() => Response | Promise<Response>, string][] = [
      [() => new Response('erro', { status: 500 }), 'o sistema das notas respondeu 500'],
      // Erro com corpo no formato do contrato continua sendo erro
      [() => new Response(JSON.stringify({ recusadas: [] }), { status: 401 }), 'o sistema das notas respondeu 401'],
      [() => new Response('não é json'), 'resposta fora do contrato'],
      [() => new Response(JSON.stringify({ recebidas: 2 })), 'resposta fora do contrato'],
      [
        () => {
          throw new TypeError('fetch failed');
        },
        'sem conexão',
      ],
    ];
    for (const [resposta, motivo] of casos) {
      chamadas.length = 0;
      respostaDasNotas = resposta;
      expect(await pedir()).toEqual({ status: 502, corpo: { enviadas: 0, cancelamentos: 0, falhas: 3 } });
      expect(resultadoGravado()).toEqual({
        p_aceitas: [],
        p_canceladas_aceitas: [],
        p_falhas: [A, B, C].map((conecta_id) => ({ conecta_id, motivo })),
      });
    }
  });

  test('o registro do Supabase só leva contagens: nem chave, nem nome, nem código de peça', async () => {
    respostaDasNotas = () => new Response('erro', { status: 500 });
    await pedir();
    respostaDasNotas = () => new Response(JSON.stringify({ recusadas: [] }));
    await pedir();
    const tudo = registro.join('\n');
    expect(tudo).toContain('"enviadas":2');
    for (const proibido of ['chave-para-as-notas', 'chave-de-servico', 'segredo-dos-agendamentos', 'Vera', 'OC1', A]) {
      expect(tudo).not.toContain(proibido);
    }
  });
});
