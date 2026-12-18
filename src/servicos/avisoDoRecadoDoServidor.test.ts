/**
 * O AVISO DO RECADO QUE NASCEU NO SERVIDOR — executando a `enviar-aviso` de verdade
 *
 * Mesma montagem de `avisoDoRh.test.ts`: o arquivo que o Elias cola no
 * painel, rodando no Bun com `Deno`, banco, Google e Firebase de mentira.
 *
 * O sistema das notas conta que a peça chegou, o banco grava o recado ao
 * vendedor, e a `receber-situacao-encomendas` pede o aviso aqui, sem
 * sessão, com o segredo dos agendamentos. As travas: só com o segredo; só
 * ids (o texto e o remetente saem do banco); só recado de encomenda; só
 * recado recém-criado. Dados INVENTADOS.
 */
import { test, expect, mock, beforeEach, afterAll } from 'bun:test';

type Linha = Record<string, any>;
let tabelas: Record<string, Linha[]>;

const consulta = (tabela: string) => {
  const filtros: Array<(l: Linha) => boolean> = [];
  const linhas = () => (tabelas[tabela] ||= []).filter((l) => filtros.every((f) => f(l)));
  const construtor: any = {
    select: () => construtor,
    eq: (c: string, v: any) => (filtros.push((l) => l[c] === v), construtor),
    neq: (c: string, v: any) => (filtros.push((l) => l[c] !== v), construtor),
    in: (c: string, vs: any[]) => (filtros.push((l) => vs.includes(l[c])), construtor),
    // Só o `not(coluna, 'is', null)` da foto do aviso
    not: (c: string) => (filtros.push((l) => l[c] != null), construtor),
    maybeSingle: async () => ({ data: linhas()[0] ?? null, error: null }),
    delete: () => construtor,
    then: (resolver: (r: any) => void) => resolver({ data: linhas(), error: null }),
  };
  return construtor;
};

const SESSOES: Record<string, string> = { 'jwt-do-caio': 'auth-caio' };

mock.module('jsr:@supabase/supabase-js@2', () => ({
  createClient: () => ({
    from: (t: string) => consulta(t),
    auth: {
      getUser: async (jwt: string) => (SESSOES[jwt] ? { data: { user: { id: SESSOES[jwt] } } } : { data: { user: null } }),
    },
    rpc: async () => ({ data: null, error: null }),
  }),
}));

const ambiente: Record<string, string> = {
  SUPABASE_URL: 'https://projeto.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico-de-teste',
  SUPABASE_ANON_KEY: 'chave-publica-de-teste',
  APURAR_SEGREDO: 'segredo-dos-agendamentos',
};
let atender: (req: Request) => Promise<Response>;
(globalThis as any).Deno = {
  env: { get: (k: string) => ambiente[k] },
  serve: (fn: (req: Request) => Promise<Response>) => {
    atender = fn;
  },
};

const par = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true,
  ['sign', 'verify']
);
const pkcs8 = Buffer.from(await crypto.subtle.exportKey('pkcs8', par.privateKey)).toString('base64');
ambiente.FCM_CONTA_SERVICO = JSON.stringify({
  project_id: 'conecta-teste',
  client_email: 'teste@conecta.iam',
  private_key: `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n`,
});

let entregas: any[] = [];
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (async (endereco: string, opcoes: any) => {
  if (String(endereco).includes('oauth2.googleapis.com')) {
    return new Response(JSON.stringify({ access_token: 'acesso', expires_in: 3600 }));
  }
  entregas.push(JSON.parse(opcoes.body).message);
  return new Response('{}');
}) as any;
afterAll(() => {
  globalThis.fetch = fetchOriginal;
});

// Numa constante, para o tsc não seguir até o arquivo Deno (como em avisoDoRh.test.ts)
const FUNCAO = '../../supabase/functions/enviar-aviso/index.ts';
await import(FUNCAO);

const chamar = (corpo: Record<string, unknown>, cabecalhos: Record<string, string> = {}) =>
  atender(
    new Request('https://x/functions/v1/enviar-aviso', {
      method: 'POST',
      headers: cabecalhos,
      body: JSON.stringify(corpo),
    })
  );

const comSegredo = { 'x-apurar-segredo': 'segredo-dos-agendamentos' };
const quemRecebeu = () => entregas.map((e) => e.token.replace('token-', '')).sort();
const haMinutos = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

beforeEach(() => {
  entregas = [];
  tabelas = {
    colaboradores: [
      { id: 'caio', nome: 'Caio Compras', loja: 'Pirassununga', auth_user_id: 'auth-caio', ativo: true },
      { id: 'vera', nome: 'Vera Vendas', loja: 'Porto Ferreira', auth_user_id: 'auth-vera', ativo: true },
      { id: 'iris', nome: 'Iris Compras', loja: 'Pirassununga', auth_user_id: 'auth-iris', ativo: true },
    ],
    aparelhos: ['caio', 'vera', 'iris'].map((c) => ({ token: `token-${c}`, colaborador_id: c })),
    conversas: [
      { id: 'compras-vera', tipo: 'grupo', nome: 'Compras · Vera', apenas_gestores_publicam: false },
      { id: 'grupo-balcao', tipo: 'grupo', nome: 'Balcão', apenas_gestores_publicam: false },
    ],
    participantes: [
      { conversa_id: 'compras-vera', colaborador_id: 'caio', removida: false, saiu_em: null },
      { conversa_id: 'compras-vera', colaborador_id: 'vera', removida: false, saiu_em: null },
      { conversa_id: 'compras-vera', colaborador_id: 'iris', removida: false, saiu_em: null },
      { conversa_id: 'grupo-balcao', colaborador_id: 'caio', removida: false, saiu_em: null },
      { conversa_id: 'grupo-balcao', colaborador_id: 'vera', removida: false, saiu_em: null },
    ],
    mensagens: [
      {
        id: 'rec-chegou',
        conversa_id: 'compras-vera',
        remetente_id: 'caio',
        texto: 'Chegou: 2× PEÇA-TESTE-1 — em transferência para Porto Ferreira',
        aviso_encomenda: 'chegou',
        criado_em: haMinutos(1),
      },
      {
        id: 'rec-velho',
        conversa_id: 'compras-vera',
        remetente_id: 'caio',
        texto: 'Chegou: recado de ontem',
        aviso_encomenda: 'chegou',
        criado_em: haMinutos(60 * 24),
      },
      {
        id: 'msg-comum',
        conversa_id: 'grupo-balcao',
        remetente_id: 'caio',
        texto: 'mensagem de chat comum',
        aviso_encomenda: null,
        criado_em: haMinutos(1),
      },
    ],
  };
});

test('só abre com o segredo dos agendamentos: sem ele, chute ou sessão, 401 e nada toca', async () => {
  const pedido = { recadosDoServidor: ['rec-chegou'] };
  expect((await chamar(pedido)).status).toBe(401);
  expect((await chamar(pedido, { 'x-apurar-segredo': 'chute' })).status).toBe(401);
  // A sessão de quem é de Compras não substitui o segredo: é outro caminho
  expect((await chamar(pedido, { Authorization: 'Bearer jwt-do-caio' })).status).toBe(401);
  expect(entregas).toEqual([]);

  const semSegredoNoAmbiente = ambiente.APURAR_SEGREDO;
  delete ambiente.APURAR_SEGREDO;
  try {
    expect((await chamar(pedido, { 'x-apurar-segredo': '' })).status).toBe(401);
    expect((await chamar(pedido, { 'x-apurar-segredo': 'undefined' })).status).toBe(401);
  } finally {
    ambiente.APURAR_SEGREDO = semSegredoNoAmbiente;
  }
  expect(entregas).toEqual([]);
});

test('o recado recém-criado avisa a conversa como o recado da tela de Compras: todos menos quem assina', async () => {
  const r = await chamar({ recadosDoServidor: ['rec-chegou'] }, comSegredo);
  expect(await r.json()).toEqual({ pedidos: 1, entregues: 2, recusados: 0 });
  expect(quemRecebeu()).toEqual(['iris', 'vera']);
  const dados = entregas[0].data;
  expect(dados).toMatchObject({
    tipo: 'conversa',
    conversaId: 'compras-vera',
    mensagemId: 'rec-chegou',
    remetente: 'Caio Compras',
    conversa: 'Compras · Vera',
    texto: 'Chegou: 2× PEÇA-TESTE-1 — em transferência para Porto Ferreira',
  });
});

test('o texto e o remetente saem do banco: o que vier no pedido é ignorado', async () => {
  const r = await chamar(
    { recadosDoServidor: ['rec-chegou'], previa: 'texto inventado', remetente: 'Diretoria', texto: 'outro texto' },
    comSegredo
  );
  expect((await r.json()).entregues).toBe(2);
  for (const e of entregas) {
    expect(e.data.texto).toBe('Chegou: 2× PEÇA-TESTE-1 — em transferência para Porto Ferreira');
    expect(e.data.remetente).toBe('Caio Compras');
  }
});

test('mensagem comum, recado antigo e id que não existe: recusados, nada toca', async () => {
  const r = await chamar({ recadosDoServidor: ['msg-comum', 'rec-velho', 'nao-existe'] }, comSegredo);
  expect(await r.json()).toEqual({ pedidos: 3, entregues: 0, recusados: 3 });
  expect(entregas).toEqual([]);
});

test('o mesmo id repetido toca uma vez; mais de 100 ids, só os 100 primeiros', async () => {
  const r = await chamar({ recadosDoServidor: ['rec-chegou', 'rec-chegou', '', null] }, comSegredo);
  expect(await r.json()).toEqual({ pedidos: 1, entregues: 2, recusados: 0 });

  const muitos = Array.from({ length: 150 }, (_, i) => `fantasma-${i}`);
  const r2 = await chamar({ recadosDoServidor: muitos }, comSegredo);
  expect(await r2.json()).toEqual({ pedidos: 100, entregues: 0, recusados: 100 });
});

test('a entrega agendada continua sem abrir conversa (o caminho novo não afrouxou o velho)', async () => {
  const r = await chamar(
    { entregaAgendada: [{ colaboradorId: 'vera', dados: { tipo: 'conversa', conversaId: 'compras-vera', texto: 't' } }] },
    comSegredo
  );
  expect(await r.json()).toEqual({ pedidos: 1, entregues: 0, recusados: 1 });
  expect(entregas).toEqual([]);
});
