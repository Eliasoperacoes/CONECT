/**
 * O ARQUIVO QUE VAI PARA O SUPABASE (`lembrar-pendencias`), testado como
 * ele é: com um Deno de mentira e um banco de mentira. Precisa recusar
 * quem não tem o segredo, simular sem enviar, entregar pela `enviar-aviso`
 * com o segredo — e não cobrar holerite se a tabela de assinaturas faltar.
 */
process.env.TZ = 'UTC';

import { test, expect, setSystemTime, beforeAll, beforeEach } from 'bun:test';
import { readFileSync } from 'fs';
import { gerarFuncaoLembretes, DESTINO_LEMBRETES } from '../../scripts/gerar-funcao-apurar';

test('o arquivo colado no Supabase está em dia com o código', async () => {
  // Mudou uma regra e esqueceu de gerar? Rode: bun scripts/gerar-funcao-apurar.ts
  expect(readFileSync(DESTINO_LEMBRETES, 'utf8').replace(/\r\n/g, '\n')).toBe(await gerarFuncaoLembretes());
});

test('o endereço do projeto não entra no repositório', () => {
  // Como nos SQLs da apuração: o marcador fica aqui, o valor só na cópia entregue
  const simular = readFileSync('supabase/lembretes-1-simular.sql', 'utf8');
  const agendar = readFileSync('supabase/lembretes-3-agendar.sql', 'utf8');
  expect(simular).toContain("'URL_DO_PROJETO/functions/v1/lembrar-pendencias?simular=1'");
  expect(agendar).toContain("'URL_DO_PROJETO/functions/v1/lembrar-pendencias'");
  expect(simular + agendar).not.toMatch(/supabase\.co/);
  // 09:00 em Brasília, e não a hora da madrugada da apuração
  expect(agendar).toContain("'0 12 * * *'");
});

test('O AGENDAMENTO DO "NÃO BATEU" chama de 5 em 5 minutos — a mesma janela do alerta', async () => {
  const { JANELA_DO_ALERTA_MIN } = await import('./semBater');
  const simular = readFileSync('supabase/alerta-sem-bater-1-simular.sql', 'utf8');
  const agendar = readFileSync('supabase/alerta-sem-bater-2-agendar.sql', 'utf8');
  expect(simular).toContain("'URL_DO_PROJETO/functions/v1/lembrar-pendencias?semBater=1&simular=1'");
  expect(agendar).toContain("'URL_DO_PROJETO/functions/v1/lembrar-pendencias?semBater=1'");
  expect(simular + agendar).not.toMatch(/supabase\.co/);
  /*
    Chamar mais espaçado que a janela deixaria marcação sem alerta; mais
    junto, avisaria duas vezes. 06:00–19:55 de Brasília, segunda a sábado.
  */
  expect(agendar).toContain(`'*/${JANELA_DO_ALERTA_MIN} 9-22 * * 1-6'`);
});

let tratar: (req: Request) => Promise<Response>;
let semTabelaDeAssinaturas = false;
let entregas: Array<{ cabecalhos: Record<string, string>; corpo: any }> = [];
let lidas: string[] = [];
/** Quantos lembretes a enviar-aviso de mentira recusa em cada entrega. */
let recusaDaEnviarAviso = 0;
/** A estação de cotação e a fila (alertaDaEstacao.ts), e quem mais está na rede */
let estacoes: Array<{ visto_em: string }> = [];
let naFila: Array<{ criada_em: string }> = [];
let outros: unknown[] = [];
/** O banco ainda sem encomendas-sistema-notas.sql: a coluna da NF lançada falta */
let semColunaDaNota = false;

const ANA = {
  id: 'ana', nome: 'Ana', login: 'ana', cargo: 'Balconista', setor: 'Balcão', loja: 'Pirassununga', nivel: 1,
  foto: null, presenca: 'disponivel', ativo: true, criado_em: '', turno: 'A', carga_horaria_diaria_minutos: null,
};
const BIA = { ...ANA, id: 'bia', nome: 'Bia', login: 'bia' };

beforeAll(async () => {
  // Sábado, 10/10/2026, 09:00 em Brasília
  setSystemTime(new Date('2026-10-10T12:00:00.000Z'));

  (globalThis as any).Deno = {
    env: {
      get: (n: string) =>
        ({
          SUPABASE_URL: 'https://banco',
          SUPABASE_SERVICE_ROLE_KEY: 'chave',
          SUPABASE_ANON_KEY: 'publica',
          APURAR_SEGREDO: 'segredo',
        })[n],
    },
    serve: (h: typeof tratar) => {
      tratar = h;
    },
  };

  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const cabecalhos = (init.headers || {}) as Record<string, string>;
    if (url.includes('/functions/v1/enviar-aviso')) {
      const corpo = JSON.parse(String(init.body));
      entregas.push({ cabecalhos, corpo });
      const n = corpo.entregaAgendada.length;
      return new Response(JSON.stringify({ pedidos: n, entregues: n - recusaDaEnviarAviso, recusados: recusaDaEnviarAviso }));
    }
    lidas.push(url);
    const tabela = new URL(url).pathname.split('/').pop();
    if (tabela === 'encomendas' && semColunaDaNota && url.includes('nota_lancada_em')) {
      return new Response(JSON.stringify({ code: '42703', message: 'column encomendas.nota_lancada_em does not exist' }), { status: 400 });
    }
    if (tabela === 'recebimentos_holerite' && semTabelaDeAssinaturas) {
      return new Response(JSON.stringify({ code: 'PGRST205' }), { status: 404 });
    }
    const respostas: Record<string, unknown[]> = {
      colaboradores: [ANA, BIA, ...outros],
      estacoes_cotacao: estacoes,
      cotacoes_b2b: naFila,
      holerites: [
        { id: 'hol-ana', colaborador_id: 'ana', competencia: '2026-09', criado_em: '2026-10-05T12:00:00Z' },
        { id: 'hol-bia', colaborador_id: 'bia', competencia: '2026-09', criado_em: '2026-10-05T12:00:00Z' },
      ],
      recebimentos_holerite: [{ holerite_id: 'hol-bia' }],
      advertencias: [],
      avisos_rede: [
        {
          id: 'pub-1', titulo: 'Inventário no sábado', conteudo: '', prioridade: 'urgente', autor_id: 'dani',
          autor_nome: 'Dani', autor_cargo: 'RH', loja_destino: 'Todas', fixado_no_topo: false,
          criado_em: '2026-10-08T12:00:00Z', tipo: 'aviso', categoria: null, anexo_caminho: null,
          anexo_nome: null, exige_confirmacao: true, destinos: null,
        },
      ],
      avisos_leitura: [{ aviso_id: 'pub-1', colaborador_id: 'ana' }],
      // A Ana assinou o espelho de setembro; a Bia não
      espelhos_assinados: [{ colaborador_id: 'ana', mes: '2026-09' }],
    };
    return new Response(JSON.stringify(respostas[tabela!] ?? []), { status: 200 });
  };

  await import(`../../${DESTINO_LEMBRETES}`);
});

beforeEach(() => {
  recusaDaEnviarAviso = 0;
  entregas = [];
  lidas = [];
  semTabelaDeAssinaturas = false;
  estacoes = [];
  naFila = [];
  outros = [];
  semColunaDaNota = false;
});

const pedir = (caminho = '', segredo?: string) =>
  tratar(
    new Request(`https://f/lembrar-pendencias${caminho}`, {
      method: 'POST',
      headers: segredo ? { 'x-apurar-segredo': segredo } : {},
    })
  );

test('sem o segredo, a porta não abre', async () => {
  expect((await pedir()).status).toBe(401);
  expect((await pedir('', 'chute')).status).toBe(401);
  expect(entregas).toEqual([]);
});

test('simulando, diz quem seria lembrado de quê — e não envia', async () => {
  const r = await pedir('?simular=1', 'segredo');
  const corpo = await r.json();
  expect(corpo.simulacao).toBe(true);
  // A Ana não assinou o holerite; a Bia não confirmou a publicação (a Ana
  // confirmou) nem assinou o espelho de setembro (a Ana assinou)
  expect(corpo.seriaEnviado.sort()).toEqual([
    'Ana · Holerite para assinar · Seu holerite de Setembro de 2026 ainda não foi assinado. Toque para assinar.',
    'Bia · Confirme a leitura · Inventário no sábado',
    'Bia · Espelho de ponto · Seu espelho de ponto de Setembro de 2026 está disponível para assinar. Toque para conferir.',
  ]);
  expect(entregas).toEqual([]);
});

test('de verdade, entrega pela enviar-aviso, com o segredo', async () => {
  const r = await pedir('', 'segredo');
  expect(await r.json()).toMatchObject({ ok: true, lembretes: 3, entregues: 3 });
  expect(entregas).toHaveLength(1);
  expect(entregas[0].cabecalhos['x-apurar-segredo']).toBe('segredo');
  expect(entregas[0].corpo.entregaAgendada.map((l: any) => l.colaboradorId).sort()).toEqual(['ana', 'bia', 'bia']);
});

test('sem a tabela de assinaturas, nenhum holerite é cobrado', async () => {
  // Todo holerite pareceria não assinado: a rede inteira seria lembrada à toa
  semTabelaDeAssinaturas = true;
  const corpo = await (await pedir('?simular=1', 'segredo')).json();
  expect(corpo.semAssinaturas).toBe(true);
  expect(corpo.seriaEnviado).toEqual([
    'Bia · Confirme a leitura · Inventário no sábado',
    'Bia · Espelho de ponto · Seu espelho de ponto de Setembro de 2026 está disponível para assinar. Toque para conferir.',
  ]);
});

test('?semBater=1: o alerta de quem não bateu, sem baixar as fotos', async () => {
  // Sábado, 08:10 em Brasília: a entrada do sábado (08:00) passou dos 5 minutos
  setSystemTime(new Date('2026-10-10T11:10:00.000Z'));
  try {
    const simulado = await (await pedir('?semBater=1&simular=1', 'segredo')).json();
    expect(simulado).toMatchObject({ simulacao: true, hoje: '2026-10-10', alertas: 2 });
    expect(simulado.seriaEnviado).toEqual([
      'Ana · Entrada · horário previsto 08:00. Toque para bater o ponto.',
      'Bia · Entrada · horário previsto 08:00. Toque para bater o ponto.',
    ]);
    expect(entregas).toEqual([]);

    // Roda 168 vezes por dia: a foto (até 60 KB por pessoa) não pode vir junto
    const doColaborador = lidas.find((u) => u.includes('/colaboradores?'))!;
    expect(doColaborador).not.toContain('select=*');
    expect(doColaborador).not.toContain('foto');
    // E só as batidas de hoje
    expect(lidas.find((u) => u.includes('/registros_ponto?'))).toContain('data=eq.2026-10-10');

    const deVerdade = await (await pedir('?semBater=1', 'segredo')).json();
    expect(deVerdade).toMatchObject({ ok: true, alertas: 2, entregues: 2 });
    expect(entregas[0].corpo.entregaAgendada[0].dados).toMatchObject({ tipo: 'secao', conversaId: 'meu_ponto' });
  } finally {
    setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
  }
});

test('?semBater=1 também avisa a estação de cotação fora do ar, a quem atende a fila (23/12/2026)', async () => {
  // Sábado 10/10, 10:03 em Brasília: pedido na fila desde 10:00, último sinal às 08:00
  setSystemTime(new Date('2026-10-10T13:03:00.000Z'));
  try {
    outros = [{ ...ANA, id: 'ju', nome: 'Juliana', setor: 'Compras' }];
    estacoes = [{ visto_em: '2026-10-10T11:00:00.000Z' }];
    naFila = [{ criada_em: '2026-10-10T13:00:00.000Z' }];
    const simulado = await (await pedir('?semBater=1&simular=1', 'segredo')).json();
    expect(simulado).toMatchObject({ simulacao: true, estacao: 1 });
    expect(simulado.seriaEnviado).toContain(
      'Juliana · Sem sinal desde 08:00 · 1 pedido esperando cotação. No PC de Compras, abra o CONECTA e toque em "Reativar" na faixa vermelha do topo.'
    );
    expect(entregas).toEqual([]);

    const deVerdade = await (await pedir('?semBater=1', 'segredo')).json();
    expect(deVerdade).toMatchObject({ ok: true, estacao: 1 });
    const daEstacao = entregas[0].corpo.entregaAgendada.find((l: any) => l.colaboradorId === 'ju');
    expect(daEstacao.dados).toMatchObject({ tipo: 'secao', conversaId: 'painel_compras' });
    // Só o instante do sinal e dos pedidos: nada do que foi cotado desce
    expect(lidas.find((u) => u.includes('/estacoes_cotacao?'))).toContain('select=visto_em');
    expect(lidas.find((u) => u.includes('/cotacoes_b2b?'))).toContain('select=criada_em&situacao=eq.na_fila');
  } finally {
    setSystemTime(new Date('2026-10-10T12:00:00.000Z'));
  }
});

test('o que a enviar-aviso recusou aparece na resposta e no registro — não fica calado', async () => {
  recusaDaEnviarAviso = 1;
  const registro: string[] = [];
  const original = console.error;
  console.error = (...a: unknown[]) => void registro.push(a.map(String).join(' '));
  try {
    const r = await pedir('', 'segredo');
    expect(await r.json()).toMatchObject({ ok: true, lembretes: 3, entregues: 2, recusados: 1 });
  } finally {
    console.error = original;
  }
  expect(registro.join('\n')).toContain('recusou 1 de 3');
});

test('?encomendas=1 antes do SQL da integração: sem a coluna da NF lançada, lê como antes e não para', async () => {
  semColunaDaNota = true;
  const r = await (await pedir('?encomendas=1&simular=1', 'segredo')).json();
  expect(r).toMatchObject({ simulacao: true });
  const lidasDeEncomendas = lidas.filter((u) => u.includes('/encomendas?'));
  expect(lidasDeEncomendas).toHaveLength(2);
  expect(lidasDeEncomendas[0]).toContain('nota_lancada_em');
  expect(lidasDeEncomendas[1]).not.toContain('nota_lancada_em');
  // Com a coluna, uma leitura só
  semColunaDaNota = false;
  lidas = [];
  await pedir('?encomendas=1&simular=1', 'segredo');
  expect(lidas.filter((u) => u.includes('/encomendas?'))).toHaveLength(1);
});
