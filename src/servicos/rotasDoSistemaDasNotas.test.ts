/**
 * AS DUAS ROTAS QUE VÃO PARA O SISTEMA DAS NOTAS (integracoes/sistema-das-notas/
 * rota-do-app/conecta.server.ts), com um banco de mentira: só a chave certa
 * entra; o corpo torto não chega ao banco; o banco recebe exatamente o que a
 * função espera. Dados INVENTADOS.
 */
import { test, expect, beforeEach, describe } from 'bun:test';
import {
  receberEncomendasDoConecta,
  entregarEventosAoConecta,
} from '../../integracoes/sistema-das-notas/rota-do-app/conecta.server';

const CHAVE = 'k'.repeat(40);
const USUARIO = '11111111-1111-1111-1111-111111111111';
const LISTA = [{ nome: 'Vera', loja: 'Pirassununga' }];
let chamadas: { nome: string; args: Record<string, unknown> }[] = [];
let resposta: { data: unknown; error: { code?: string } | null };
const db = {
  rpc: async (nome: string, args: Record<string, unknown>) => {
    chamadas.push({ nome, args });
    return resposta;
  },
};

beforeEach(() => {
  process.env.CONECTA_CHAVE = CHAVE;
  process.env.CONECTA_USUARIO_ID = USUARIO;
  chamadas = [];
  resposta = { data: { recebidas: 1, atualizadas: 0, canceladas: 0, recusadas: [] }, error: null };
});

const postar = (corpo: unknown, chave: string | null = CHAVE, metodo = 'POST') =>
  receberEncomendasDoConecta(
    new Request('https://notas/api/public/conecta/encomendas', {
      method: metodo,
      headers: chave === null ? {} : { 'x-chave': chave },
      body: metodo === 'POST' ? (typeof corpo === 'string' ? corpo : JSON.stringify(corpo)) : undefined,
    }),
    db,
    LISTA
  );
const ler = (consulta = '?depois=0&limite=500', chave: string | null = CHAVE, metodo = 'GET') =>
  entregarEventosAoConecta(
    new Request(`https://notas/api/public/conecta/eventos${consulta}`, { method: metodo, headers: chave === null ? {} : { 'x-chave': chave } }),
    db
  );

describe('a porta', () => {
  test('sem a chave, com a errada, ou com a chave curta configurada: 401 e o banco nem é chamado', async () => {
    for (const c of [null, '', 'chute', CHAVE + 'x', CHAVE.slice(1)]) {
      expect((await postar({ encomendas: [] }, c)).status).toBe(401);
      expect((await ler(undefined, c)).status).toBe(401);
    }
    process.env.CONECTA_CHAVE = 'curta';
    expect((await postar({ encomendas: [] }, 'curta')).status).toBe(401);
    expect((await ler(undefined, 'curta')).status).toBe(401);
    delete process.env.CONECTA_CHAVE;
    expect((await postar({ encomendas: [] }, '')).status).toBe(401);
    expect(chamadas).toEqual([]);
  });

  test('o método errado: 405', async () => {
    expect((await postar({}, CHAVE, 'GET')).status).toBe(405);
    expect((await ler(undefined, CHAVE, 'POST')).status).toBe(405);
  });

  test('sem o usuário de Compras configurado: 503, nada gravado', async () => {
    for (const u of [undefined, '', 'nao-e-uuid']) {
      if (u === undefined) delete process.env.CONECTA_USUARIO_ID;
      else process.env.CONECTA_USUARIO_ID = u;
      expect((await postar({ encomendas: [] })).status).toBe(503);
    }
    expect(chamadas).toEqual([]);
  });
});

describe('as encomendas que chegam do CONECTA', () => {
  test('o corpo vai inteiro para a função do banco, com o usuário de Compras; a resposta é a do contrato', async () => {
    const encomendas = [{ conecta_id: '00000000-0000-0000-0000-0000000000a1', codigo: 'OC1', quantidade: 2, loja: 'Pirassununga', vendedor_nome: 'Vera' }];
    const canceladas = ['00000000-0000-0000-0000-0000000000c1'];
    resposta = { data: { recebidas: 1, atualizadas: 0, canceladas: 1, recusadas: [{ conecta_id: 'x', motivo: 'm' }] }, error: null };
    const r = await postar({ encomendas, canceladas });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ recebidas: 1, atualizadas: 0, canceladas: 1, recusadas: [{ conecta_id: 'x', motivo: 'm' }] });
    // Com a lista de vendedores de lá, para o banco casar o nome
    expect(chamadas).toEqual([
      { nome: 'conecta_receber_encomendas', args: { p_encomendas: encomendas, p_canceladas: canceladas, p_usuario: USUARIO, p_vendedores: LISTA } },
    ]);
  });

  test('corpo torto: 400 e o banco nem é chamado', async () => {
    for (const ruim of [
      'não é json',
      [],
      null,
      { encomendas: 'x' },
      { canceladas: {} },
      { encomendas: [1] },
      { encomendas: [[]] },
      { canceladas: [1] },
      { encomendas: Array.from({ length: 501 }, () => ({})) },
    ]) {
      expect((await postar(ruim)).status).toBe(400);
    }
    expect(chamadas).toEqual([]);
  });

  test('o banco falhou: 500 com o código, sem a mensagem do Postgres', async () => {
    resposta = { data: null, error: { code: '23505', message: 'duplicate key ... (Vera)' } as never };
    const r = await postar({ encomendas: [] });
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('Vera');
  });
});

describe('a fila que o CONECTA busca', () => {
  test('pede ao banco depois do número dado; devolve eventos e o último', async () => {
    resposta = { data: { eventos: [{ evento_id: 'e1' }], ultimo: 8 }, error: null };
    const r = await ler('?depois=7&limite=100');
    expect(await r.json()).toEqual({ eventos: [{ evento_id: 'e1' }], ultimo: 8 });
    expect(chamadas).toEqual([{ nome: 'conecta_eventos_depois', args: { p_depois: 7, p_limite: 100 } }]);
  });

  test('número torto ou limite fora de 1 a 500: 400', async () => {
    for (const q of ['?depois=-1', '?depois=abc', '?depois=1.5', '?limite=0', '?limite=501', '?limite=x']) {
      expect((await ler(q)).status).toBe(400);
    }
    expect(chamadas).toEqual([]);
  });

  test('sem parâmetros: do começo, até 500', async () => {
    resposta = { data: { eventos: [], ultimo: 0 }, error: null };
    await ler('');
    expect(chamadas[0].args).toEqual({ p_depois: 0, p_limite: 500 });
  });
});

test('o texto para colar no Lovable está em dia com os arquivos testados', async () => {
  // Mudou o SQL ou as rotas? Rode: bun scripts/montar-texto-lovable.ts
  const { readFileSync } = await import('fs');
  const { montarTextoLovable, DESTINO_TEXTO_LOVABLE } = await import('../../scripts/montar-texto-lovable');
  expect(readFileSync(DESTINO_TEXTO_LOVABLE, 'utf8').replace(/\r\n/g, '\n')).toBe(montarTextoLovable());
});
