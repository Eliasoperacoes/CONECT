/**
 * O ARQUIVO QUE VAI PARA O SUPABASE (`enviar-encomendas-notas`), testado
 * como ele é: carregado com um Deno de mentira, um banco de mentira e um
 * sistema das notas de mentira. Só o agendamento entra; a chave só vai por
 * https; o que não foi aceito volta para a fila; e a busca dos eventos só
 * avança o marcador depois de gravar (Elias, 23/12/2026: "CONECTA busca").
 * Dados INVENTADOS.
 */
import { test, expect, beforeAll, beforeEach, describe } from 'bun:test';
import { readFileSync } from 'fs';
import { gerarFuncaoEnvioNotas, DESTINO_ENVIO_NOTAS } from '../../scripts/gerar-funcao-apurar';

let tratar: (req: Request) => Promise<Response>;
let ambiente: Record<string, string | undefined>;
let lote: { encomendas: Record<string, unknown>[]; canceladas: { conecta_id: string; destino: string | null }[] };
let respostaDasNotas: () => Response | Promise<Response>;
let respostaDaFila: () => Response | Promise<Response>;
let respostaDoRecebimento: () => Response;
let marcador: number;
const chamadas: { url: string; metodo: string; headers: Record<string, string>; corpo: any }[] = [];
const registro: string[] = [];

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const encomendaA = { conecta_id: A, codigo: 'OC1', vendedor_nome: 'Vera Vendas', quantidade: 2 };
const encomendaB = { conecta_id: B, codigo: 'OC2', vendedor_nome: 'Vera Vendas', quantidade: 1 };
const RECEBER = 'https://notas.exemplo/api/public/conecta/encomendas';
const EVENTOS = 'https://notas.exemplo/api/public/conecta/eventos';
const evento = (n: number, situacao = 'em_conferencia') => ({
  evento_id: `conferencia:${A}:nota-${n}`,
  conecta_id: A,
  situacao,
  quantidade_recebida: null,
  ocorrido_em: '2026-12-23T10:00:00-03:00',
  nota: { numero_nf: '123456', controle: '987', loja: 'pirassununga', fornecedor_codigo: 'F10' },
});

const pedir = async (segredo: string | null = 'segredo-dos-agendamentos', metodo = 'POST') => {
  const headers: Record<string, string> = {};
  if (segredo !== null) headers['x-apurar-segredo'] = segredo;
  const r = await tratar(new Request('https://funcao/enviar-encomendas-notas', { method: metodo, headers, body: metodo === 'POST' ? '{}' : undefined }));
  return { status: r.status, corpo: await r.json() };
};
const paraAsNotas = () => chamadas.filter((c) => c.url.startsWith(RECEBER));
const daFila = () => chamadas.filter((c) => c.url.startsWith(EVENTOS));
const aoBanco = (nome: string) => chamadas.filter((c) => c.url.endsWith(`/rpc/${nome}`));
const resultadoGravado = () => aoBanco('encomendas_envio_notas_resultado')[0]?.corpo;

/** A resposta inteira de uma chamada em que só o envio teve trabalho */
const soEnvio = (enviadas: number, cancelamentos: number, falhas: number) => ({
  enviadas, cancelamentos, falhas, eventos: 0, aplicadas: 0, repetidas: 0, recusadas: 0,
});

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
    chamadas.push({ url, metodo: init.method ?? 'GET', headers: init.headers as Record<string, string>, corpo });
    if (url.endsWith('/rpc/encomendas_envio_notas_lote')) return new Response(JSON.stringify(lote));
    if (url.endsWith('/rpc/encomendas_envio_notas_resultado')) {
      return new Response(
        JSON.stringify({ aceitas: corpo.p_aceitas.length, canceladas: corpo.p_canceladas_aceitas.length, falhas: corpo.p_falhas.length })
      );
    }
    if (url.endsWith('/rpc/encomendas_notas_marcador')) return new Response(JSON.stringify(marcador));
    if (url.endsWith('/rpc/encomendas_notas_marcador_salvar')) {
      marcador = Math.max(marcador, corpo.p_marcador);
      return new Response(JSON.stringify(marcador));
    }
    if (url.endsWith('/rpc/encomendas_receber_das_notas')) return respostaDoRecebimento();
    if (url.endsWith('/functions/v1/enviar-aviso')) return new Response(JSON.stringify({ ok: true }));
    if (url.startsWith(EVENTOS)) return respostaDaFila();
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
    SUPABASE_ANON_KEY: 'chave-publica',
    APURAR_SEGREDO: 'segredo-dos-agendamentos',
    NOTAS_RECEBER_URL: RECEBER,
    NOTAS_EVENTOS_URL: EVENTOS,
    NOTAS_ENVIO_CHAVE: 'chave-para-as-notas',
  };
  lote = { encomendas: [encomendaA, encomendaB], canceladas: [{ conecta_id: C, destino: 'devolver' }] };
  respostaDasNotas = () => new Response(JSON.stringify({ recebidas: 2, atualizadas: 0, canceladas: 1, recusadas: [] }));
  respostaDaFila = () => new Response(JSON.stringify({ eventos: [], ultimo: marcador }));
  respostaDoRecebimento = () => new Response(JSON.stringify({ aplicadas: 0, repetidas: 0, recusadas: [], recados: [] }));
  marcador = 0;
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
      { NOTAS_RECEBER_URL: 'http://notas.exemplo/api/public/conecta/encomendas' },
      { NOTAS_EVENTOS_URL: undefined },
      { NOTAS_EVENTOS_URL: 'http://notas.exemplo/api/public/conecta/eventos' },
      { NOTAS_ENVIO_CHAVE: undefined },
      { NOTAS_ENVIO_CHAVE: '' },
    ]) {
      Object.assign(ambiente, mudar);
      expect((await pedir()).status).toBe(503);
      voltarAoNormal();
    }
    expect(chamadas).toEqual([]);
  });
});

/** Volta o ambiente ao normal no meio de um teste. */
const voltarAoNormal = () => {
  ambiente.NOTAS_RECEBER_URL = RECEBER;
  ambiente.NOTAS_EVENTOS_URL = EVENTOS;
  ambiente.NOTAS_ENVIO_CHAVE = 'chave-para-as-notas';
};

describe('o envio', () => {
  test('nada na fila: nem chama a rota das encomendas lá', async () => {
    lote = { encomendas: [], canceladas: [] };
    expect(await pedir()).toEqual({ status: 200, corpo: soEnvio(0, 0, 0) });
    expect(paraAsNotas()).toEqual([]);
    expect(resultadoGravado()).toBeUndefined();
  });

  test('o lote vai inteiro, com a chave das notas; cada chave só para o seu lado', async () => {
    expect(await pedir()).toEqual({ status: 200, corpo: soEnvio(2, 1, 0) });
    const [ida] = paraAsNotas();
    expect(ida.url).toBe(RECEBER);
    expect(ida.headers['x-chave']).toBe('chave-para-as-notas');
    // O cancelamento leva o destino que Compras deu (o cliente desistiu: devolver)
    expect(ida.corpo).toEqual({ encomendas: [encomendaA, encomendaB], canceladas: [{ conecta_id: C, destino: 'devolver' }] });
    // A chave de serviço do CONECTA nunca vai para lá; a chave das notas nunca vai ao banco
    for (const c of chamadas.filter((x) => x.url.startsWith('https://notas.exemplo'))) {
      expect(JSON.stringify(c.headers)).not.toContain('chave-de-servico');
    }
    for (const c of chamadas.filter((x) => x.url.startsWith('https://banco/rest'))) {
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
    expect(await pedir()).toEqual({ status: 200, corpo: soEnvio(1, 1, 1) });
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
      expect(await pedir()).toEqual({ status: 502, corpo: { ...soEnvio(0, 0, 3), erroNoEnvio: motivo } });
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
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [evento(1)], ultimo: 1 }));
    respostaDoRecebimento = () => new Response(JSON.stringify({ aplicadas: 1, repetidas: 0, recusadas: [], recados: ['r1'] }));
    await pedir();
    const tudo = registro.join('\n');
    expect(tudo).toContain('"enviadas":2');
    expect(tudo).toContain('"aplicadas":1');
    for (const proibido of ['chave-para-as-notas', 'chave-de-servico', 'segredo-dos-agendamentos', 'Vera', 'OC1', A, '123456']) {
      expect(tudo).not.toContain(proibido);
    }
  });
});

describe('a busca do que aconteceu lá (CONECTA busca)', () => {
  test('pede a fila depois do marcador, com a chave; grava, avisa no celular e só então avança', async () => {
    lote = { encomendas: [], canceladas: [] };
    marcador = 41;
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [evento(42), evento(43, 'conferida')], ultimo: 43 }));
    respostaDoRecebimento = () => new Response(JSON.stringify({ aplicadas: 2, repetidas: 0, recusadas: [], recados: ['recado-1'] }));
    expect(await pedir()).toEqual({
      status: 200,
      corpo: { enviadas: 0, cancelamentos: 0, falhas: 0, eventos: 2, aplicadas: 2, repetidas: 0, recusadas: 0 },
    });
    const [busca] = daFila();
    expect(busca.url).toBe(`${EVENTOS}?depois=41&limite=500`);
    expect(busca.metodo).toBe('GET');
    expect(busca.headers['x-chave']).toBe('chave-para-as-notas');
    // Os eventos vão para a MESMA função do banco de sempre, como vieram
    expect(aoBanco('encomendas_receber_das_notas')[0].corpo).toEqual({ p_atualizacoes: [evento(42), evento(43, 'conferida')] });
    expect(chamadas.find((c) => c.url.endsWith('/functions/v1/enviar-aviso'))?.corpo).toEqual({ recadosDoServidor: ['recado-1'] });
    // A ordem: gravar, e só depois andar o marcador
    const ordem = chamadas.map((c) => c.url.split('/').pop());
    expect(ordem.indexOf('encomendas_receber_das_notas')).toBeLessThan(ordem.indexOf('encomendas_notas_marcador_salvar'));
    expect(marcador).toBe(43);
  });

  test('fila vazia: nem grava nem mexe no marcador', async () => {
    marcador = 7;
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [], ultimo: 7 }));
    await pedir();
    expect(aoBanco('encomendas_receber_das_notas')).toEqual([]);
    expect(aoBanco('encomendas_notas_marcador_salvar')).toEqual([]);
  });

  test('A GRAVAÇÃO FALHOU: o marcador não anda, e a próxima busca pede os mesmos eventos', async () => {
    marcador = 10;
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [evento(11)], ultimo: 11 }));
    respostaDoRecebimento = () => new Response(JSON.stringify({ code: '57014' }), { status: 500 });
    const r = await pedir();
    expect(r.status).toBe(502);
    expect(r.corpo.erroNaBusca).toBe('a busca falhou no CONECTA');
    expect(aoBanco('encomendas_notas_marcador_salvar')).toEqual([]);
    expect(marcador).toBe(10);
  });

  test('integração desligada no CONECTA: a fila de lá fica intacta, para quando ligar', async () => {
    marcador = 10;
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [evento(11)], ultimo: 11 }));
    respostaDoRecebimento = () => new Response(JSON.stringify({ code: '55000' }), { status: 400 });
    const r = await pedir();
    expect(r.corpo.erroNaBusca).toBe('integração desligada no CONECTA');
    expect(marcador).toBe(10);
  });

  test('fila fora do contrato ou fora do ar: nada é gravado e o marcador não anda', async () => {
    marcador = 5;
    const casos: [() => Response | Promise<Response>, string][] = [
      [() => new Response('erro', { status: 503 }), 'a fila de lá respondeu 503'],
      [() => new Response('não é json'), 'fila fora do contrato'],
      [() => new Response(JSON.stringify({ eventos: [evento(6)] })), 'fila fora do contrato'],
      // O marcador de lá andando para trás, ou parado com eventos: leria os mesmos para sempre
      [() => new Response(JSON.stringify({ eventos: [], ultimo: 4 })), 'fila fora do contrato'],
      [() => new Response(JSON.stringify({ eventos: [evento(6)], ultimo: 5 })), 'fila fora do contrato'],
      [() => new Response(JSON.stringify({ eventos: Array.from({ length: 501 }, (_, i) => evento(i)), ultimo: 600 })), 'fila fora do contrato'],
      [
        () => {
          throw new TypeError('fetch failed');
        },
        'sem conexão',
      ],
    ];
    for (const [resposta, motivo] of casos) {
      chamadas.length = 0;
      respostaDaFila = resposta;
      const r = await pedir();
      expect(r.corpo.erroNaBusca).toBe(motivo);
      expect(aoBanco('encomendas_receber_das_notas')).toEqual([]);
      expect(marcador).toBe(5);
    }
  });

  test('um sentido não segura o outro: o envio falhando, a busca acontece', async () => {
    respostaDasNotas = () => new Response('erro', { status: 500 });
    respostaDaFila = () => new Response(JSON.stringify({ eventos: [evento(1)], ultimo: 1 }));
    respostaDoRecebimento = () => new Response(JSON.stringify({ aplicadas: 1, repetidas: 0, recusadas: [], recados: [] }));
    const r = await pedir();
    expect(r.status).toBe(502);
    expect(r.corpo).toMatchObject({ falhas: 3, aplicadas: 1, erroNoEnvio: 'o sistema das notas respondeu 500' });
    expect(marcador).toBe(1);
  });
});
