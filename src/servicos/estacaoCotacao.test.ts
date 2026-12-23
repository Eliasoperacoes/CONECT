/**
 * ESTAÇÃO DE COTAÇÃO: o laço do PC de compras, com banco e extensão falsos.
 * O que precisa ficar de pé: fora do PC de compras nada chama o banco; um
 * pedido por vez; extensão muda vira erro em vez de pedido esquecido; e o
 * pedido é pego NA HORA pelo aviso do banco, sem depender do relógio (que o
 * Chrome desacelera com a aba em segundo plano: 7 min de espera, 21/10/2026).
 */
import { test, expect, afterEach } from 'bun:test';
import {
  criarEstacao, atendeAFila, resumoDaEstacao, versaoAtrasada, lerVersaoPublicada, motivoDaParada,
  estePcJaFoiEstacao, marcarEstePcComoEstacao, NOME_DA_ESTACAO, PRAZO_OLA_MS, PRAZO_OLA_AO_LIGAR_MS,
  type BancoDaEstacao, type Extensao, type PedidoDaFila, type Estacao,
} from './estacaoCotacao';

const COMPRAS = { setor: 'Compras', nivel: 1 };
const BALCAO = { setor: 'Balcão', nivel: 1 };
const SITES = { roles: 'ok', pellegrino: 'deslogado', dpk: 'ok' } as const;

let estacao: Estacao | null = null;
afterEach(() => estacao?.parar());

/** A fila começa como vier; os testes empurram pedidos nela depois de a estação ligar. */
const bancoFalso = (fila: PedidoDaFila[] = []) => {
  const chamadas: string[] = [];
  const gravados: { cotacao: string; resultados: unknown }[] = [];
  const aviso: { ouvinte: (() => void) | null; parou: boolean } = { ouvinte: null, parou: false };
  const banco: BancoDaEstacao = {
    async sinal(e, sites, versao) {
      chamadas.push(`sinal ${e} ${JSON.stringify(sites)} ${versao}`);
    },
    async pegar(e) {
      chamadas.push(`pegar ${e}`);
      return fila.shift() ?? null;
    },
    async gravar(cotacao, resultados) {
      chamadas.push(`gravar ${cotacao}`);
      gravados.push({ cotacao, resultados });
      return 'pronta';
    },
    ouvirFila(aoMudar) {
      aviso.ouvinte = aoMudar;
      return () => {
        aviso.parou = true;
      };
    },
  };
  const pegas = () => chamadas.filter((c) => c.startsWith('pegar')).length;
  return { banco, chamadas, gravados, fila, aviso, pegas };
};

const extensaoFalsa = (cotar?: Extensao['cotar']): Extensao & { pedidos: string[] } => {
  const pedidos: string[] = [];
  return {
    pedidos,
    ola: async () => ({ versao: '0.3.0', sites: { ...SITES } }),
    cotar:
      cotar ??
      (async (codigo, similares) => {
        pedidos.push(`${codigo} ${similares}`);
        return { resultados: [{ fornecedor: 'dpk', peca: null, ofertas: [], erro: null }] };
      }),
  };
};

/** Prazo que nunca vence (o normal) ou que vence na hora (extensão muda). */
const nunca = () => new Promise<void>(() => {});
const naHora = () => Promise.resolve();
/** Deixa as promessas em andamento terminarem. */
const assentar = () => new Promise((r) => setTimeout(r, 10));

const pedido = (id: string, codigo = id.toUpperCase(), incluir_similares = false): PedidoDaFila => ({ id, codigo, incluir_similares });

const FECHADAS = { roles: 'fora', pellegrino: 'fora', dpk: 'fora' } as const;

/** A extensão com as abas que o teste mandar: dá para fechar e reabrir no meio */
const extensaoComAbas = (inicio: Record<string, 'ok' | 'deslogado' | 'fora'>) => {
  const base = extensaoFalsa();
  const abas = { sites: inicio };
  return { ...base, abas, ola: async () => ({ versao: '1.0.0', sites: abas.sites }) };
};

test('PC com a extensão e sem nenhum B2B aberto: não dá sinal nem pega pedido da estação de verdade', async () => {
  const { banco, chamadas, fila, aviso } = bancoFalso();
  const extensao = extensaoComAbas({ ...FECHADAS });
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  fila.push(pedido('p1', 'OC90'));
  aviso.ouvinte?.();
  await assentar();
  await estacao.darSinal();
  await estacao.esvaziarFila();
  expect(chamadas).toEqual([]);
  expect(extensao.pedidos).toEqual([]);
  expect(fila).toHaveLength(1); // o pedido segue na fila, para quem tem as abas
});

test('as abas fecharam: para de atender; voltaram: dá sinal e atende o que esperava', async () => {
  const { banco, chamadas, fila, pegas } = bancoFalso();
  const extensao = extensaoComAbas({ ...SITES });
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  const sinaisAntes = chamadas.filter((c) => c.startsWith('sinal')).length;
  const pegasAntes = pegas();

  extensao.abas.sites = { ...FECHADAS };
  await estacao.darSinal();
  fila.push(pedido('p1', 'OC90'));
  await estacao.esvaziarFila();
  expect(chamadas.filter((c) => c.startsWith('sinal'))).toHaveLength(sinaisAntes);
  expect(pegas()).toBe(pegasAntes);

  extensao.abas.sites = { ...SITES };
  await estacao.darSinal();
  await estacao.esvaziarFila();
  expect(chamadas.filter((c) => c.startsWith('sinal'))).toHaveLength(sinaisAntes + 1);
  expect(extensao.pedidos).toEqual(['OC90 false']);
});

test('aba aberta e deslogada ainda é a estação: o erro de sessão precisa aparecer', async () => {
  const { banco, chamadas, fila } = bancoFalso();
  const extensao = extensaoComAbas({ roles: 'deslogado', pellegrino: 'fora', dpk: 'fora' });
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  fila.push(pedido('p1', 'OC90'));
  await estacao.esvaziarFila();
  expect(chamadas.some((c) => c.startsWith('sinal'))).toBe(true);
  expect(extensao.pedidos).toEqual(['OC90 false']);
});

test('atendeAFila: basta uma aba aberta; sem nenhuma, ou sem saber, não atende', () => {
  expect(atendeAFila(SITES)).toBe(true);
  expect(atendeAFila(FECHADAS)).toBe(false);
  expect(atendeAFila({})).toBe(false);
});

test('fora do PC de compras (sem extensão): não liga e não chama o banco', async () => {
  const { banco, chamadas } = bancoFalso();
  const semExtensao: Extensao = { ola: () => new Promise(() => {}), cotar: async () => ({ resultados: [] }) };
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: semExtensao, banco, temporizador: naHora });
  expect(await estacao.iniciar()).toBe(false);
  expect(await estacao.atenderFila()).toBe('vazia');
  expect(chamadas).toEqual([]);
});

test('quem não atende a fila (Balcão) não liga, mesmo com a extensão no navegador', async () => {
  const { banco, chamadas, aviso } = bancoFalso([pedido('p1', 'OC90')]);
  const extensao = extensaoFalsa();
  estacao = criarEstacao({ colaborador: BALCAO, extensao, banco, temporizador: nunca });
  expect(await estacao.iniciar()).toBe(false);
  await estacao.esvaziarFila();
  expect(chamadas).toEqual([]);
  expect(extensao.pedidos).toEqual([]);
  expect(aviso.ouvinte).toBeNull(); // nem ouve a fila
});

test('Compras com a extensão: liga, dá sinal com os sites e atende o pedido', async () => {
  const { banco, chamadas, gravados, fila } = bancoFalso();
  const extensao = extensaoFalsa();
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  expect(await estacao.iniciar()).toBe(true);
  await assentar();
  expect(chamadas[0]).toBe(`sinal ${NOME_DA_ESTACAO} ${JSON.stringify(SITES)} 0.3.0`);
  expect(estacao.situacao()).toEqual({ ativa: true, sites: SITES, precisaRecarregar: false, problema: null });

  fila.push(pedido('p1', 'OC90', true));
  expect(await estacao.atenderFila()).toBe('pronta');
  expect(extensao.pedidos).toEqual(['OC90 true']);
  expect(gravados).toEqual([{ cotacao: 'p1', resultados: [{ fornecedor: 'dpk', peca: null, ofertas: [], erro: null }] }]);
  // Fila vazia: só pergunta, não cota
  expect(await estacao.atenderFila()).toBe('vazia');
  expect(extensao.pedidos).toHaveLength(1);
});

test('ao ligar, atende o que já esperava na fila', async () => {
  const { banco, gravados } = bancoFalso([pedido('p1'), pedido('p2')]);
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: extensaoFalsa(), banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  expect(gravados.map((g) => g.cotacao)).toEqual(['p1', 'p2']);
});

test('O AVISO DO BANCO pega o pedido na hora e esvazia a fila, sem esperar o relógio', async () => {
  const { banco, gravados, fila, aviso } = bancoFalso();
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: extensaoFalsa(), banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  expect(aviso.ouvinte).not.toBeNull();

  fila.push(pedido('p1'), pedido('p2'), pedido('p3'));
  aviso.ouvinte!(); // um aviso só: os três saem, um atrás do outro
  await assentar();
  expect(gravados.map((g) => g.cotacao)).toEqual(['p1', 'p2', 'p3']);
});

test('aviso que chega no instante do "fila vazia" não se perde: dá mais uma volta', async () => {
  /*
    A corrida real: a estação pergunta a fila, o banco responde "vazia", e
    nesse meio-tempo a Bia pede — o aviso chega enquanto a volta ainda não
    terminou. Sem a volta extra, o pedido esperaria o relógio (que o Chrome
    desacelera em segundo plano).
  */
  const { banco, gravados, fila, aviso } = bancoFalso();
  const pegarDeVerdade = banco.pegar;
  let armado = false;
  banco.pegar = async (e) => {
    const p = await pegarDeVerdade(e);
    if (armado && !p) {
      armado = false;
      fila.push(pedido('p2')); // a Bia pediu agora…
      aviso.ouvinte!(); // …e o aviso chega antes de esta volta acabar
    }
    return p;
  };
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: extensaoFalsa(), banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();

  fila.push(pedido('p1'));
  armado = true;
  aviso.ouvinte!();
  await assentar();
  expect(gravados.map((g) => g.cotacao)).toEqual(['p1', 'p2']);
});

test('um pedido por vez: enquanto cota, a volta seguinte não pega outro', async () => {
  const { banco, fila, pegas } = bancoFalso();
  let soltar!: () => void;
  const extensao = extensaoFalsa(() => new Promise((r) => (soltar = () => r({ resultados: [] }))));
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  const antes = pegas();

  fila.push(pedido('p1'), pedido('p2'));
  const primeira = estacao.atenderFila();
  await Promise.resolve();
  await Promise.resolve();
  expect(await estacao.atenderFila()).toBe('ocupada');
  expect(pegas() - antes).toBe(1);
  soltar();
  await primeira;
});

test('extensão muda por 90 s: grava erro em todos os fornecedores (o pedido não fica esquecido)', async () => {
  const { banco, gravados, fila } = bancoFalso();
  const extensao = extensaoFalsa(() => new Promise(() => {}));
  // O "ola" responde na hora; o prazo de cotar vence na hora
  let vezes = 0;
  const temporizador = () => (vezes++ === 0 ? nunca() : naHora());
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador });
  await estacao.iniciar();
  await assentar();
  fila.push(pedido('p1', 'OC90'));
  await estacao.atenderFila();
  expect(gravados).toEqual([
    {
      cotacao: 'p1',
      resultados: ['roles', 'pellegrino', 'dpk'].map((fornecedor) => ({
        fornecedor, peca: null, ofertas: [], erro: 'a extensão não respondeu em 90 s',
      })),
    },
  ]);
});

test('extensão recarregada: a estação para e pede F5, sem gastar o pedido como erro (20/10)', async () => {
  const { banco, gravados, fila, pegas, aviso } = bancoFalso();
  const extensao = extensaoFalsa(async () => {
    throw new Error('Extension context invalidated.');
  });
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  await assentar();
  const antes = pegas();

  fila.push(pedido('p1', 'OC90', true), pedido('p2', 'HG5170'));
  expect(await estacao.atenderFila()).toBe('extensao-falhou');
  expect(gravados).toEqual([]); // p1 fica "cotando" e volta sozinho para a fila em 5 min
  expect(estacao.situacao()).toMatchObject({ ativa: false, precisaRecarregar: true });
  // Parada, não pega o próximo, nem pelo aviso do banco
  expect(aviso.parou).toBe(true);
  expect(await estacao.atenderFila()).toBe('vazia');
  expect(pegas() - antes).toBe(1);
});

test('enquanto é estação, segura a aba acordada; ao parar, solta e deixa de ouvir a fila', async () => {
  const { banco, aviso } = bancoFalso();
  const trava = { segurou: 0, soltou: 0 };
  estacao = criarEstacao({
    colaborador: COMPRAS,
    extensao: extensaoFalsa(),
    banco,
    temporizador: nunca,
    manterAcordado: () => (trava.segurou++, () => void trava.soltou++),
  });
  await estacao.iniciar();
  expect(trava).toEqual({ segurou: 1, soltou: 0 });
  estacao.parar();
  expect(trava).toEqual({ segurou: 1, soltou: 1 });
  expect(aviso.parou).toBe(true);
});

test('o painel vê a estação: "no ar" como o banco disse, os sites com problema pelo nome, e a fila', () => {
  const agora = new Date('2026-10-26T12:00:00Z');
  const sinal = (min: number) => new Date(agora.getTime() - min * 60_000).toISOString();
  const nomes = { roles: 'Roles', pellegrino: 'Pellegrino', dpk: 'DPK' };
  const r = resumoDaEstacao([{ visto_em: sinal(2), no_ar: true, sites: { ...SITES, dpk: 'fora' }, versao_extensao: '1.0.0' }], 1, nomes);
  expect(r).toEqual({ noAr: true, vistoEm: sinal(2), sitesOk: 1, sitesTotal: 3, problemas: ['Pellegrino: deslogado', 'DPK: aba fechada'], naFila: 1, versao: '1.0.0' });
  // A mais recente é a que vale
  expect(resumoDaEstacao([{ visto_em: sinal(9), no_ar: true, sites: SITES }, { visto_em: sinal(4), no_ar: false, sites: SITES }], 0).noAr).toBe(false);
  expect(resumoDaEstacao([], 0)).toMatchObject({ noAr: false, vistoEm: null });
});

test('extensão desatualizada: número a número, e sem versão instalada não acusa', async () => {
  expect(versaoAtrasada('0.4.0', '1.0.0')).toBe(true);
  expect(versaoAtrasada('1.0.0', '1.0.0')).toBe(false);
  expect(versaoAtrasada('1.10.0', '1.9.3')).toBe(false);
  expect(versaoAtrasada('1.0', '1.0.1')).toBe(true);
  expect(versaoAtrasada(null, '1.0.0')).toBe(false);
  expect(versaoAtrasada('1.0.0', null)).toBe(false);
  const buscar = (async () => new Response(JSON.stringify({ versao: '1.0.0' }))) as unknown as typeof fetch;
  expect(await lerVersaoPublicada(buscar)).toBe('1.0.0');
  expect(await lerVersaoPublicada((async () => new Response('', { status: 404 })) as unknown as typeof fetch)).toBeNull();
});

// ------------------------------------------------------------
// A ESTAÇÃO QUE PARA SEM NINGUÉM SABER (Elias, 23/12/2026)
//
// Em 22/12 o último sinal foi às 17:54, e em 23/12 a estação não ligou com a
// Juliana trabalhando. Ao ligar, a estação esperava a extensão por 2 s, uma
// vez só; e o sinal que não saía era engolido, com a tela dizendo "ativa".
// ------------------------------------------------------------

test('ao ligar, espera a extensão acordar (10 s), não os 2 s de cada minuto', async () => {
  const prazos: number[] = [];
  const { banco } = bancoFalso();
  estacao = criarEstacao({
    colaborador: COMPRAS,
    extensao: extensaoFalsa(),
    banco,
    temporizador: (ms) => (prazos.push(ms), nunca()),
  });
  await estacao.iniciar();
  expect(prazos[0]).toBe(PRAZO_OLA_AO_LIGAR_MS);
  expect(PRAZO_OLA_AO_LIGAR_MS).toBeGreaterThan(PRAZO_OLA_MS);
});

test('O SINAL QUE NÃO SAI APARECE, com o motivo; e some quando o sinal volta', async () => {
  const { banco } = bancoFalso();
  let recusar = false;
  const sinal = banco.sinal;
  banco.sinal = async (...a) => {
    if (recusar) throw new Error('JWT expired');
    return sinal(...a);
  };
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: extensaoFalsa(), banco, temporizador: nunca });
  await estacao.iniciar();
  expect(estacao.situacao().problema).toBeNull();

  recusar = true;
  await expect(estacao.darSinal()).rejects.toThrow('JWT expired');
  expect(estacao.situacao()).toMatchObject({ ativa: true, problema: 'o login do CONECTA venceu' });

  recusar = false;
  await estacao.darSinal();
  expect(estacao.situacao().problema).toBeNull();
});

test('a extensão muda no minuto do sinal: o motivo diz que foi ela', async () => {
  const { banco } = bancoFalso();
  let muda = false;
  const extensao = extensaoFalsa();
  const ola = extensao.ola;
  extensao.ola = () => (muda ? new Promise(() => {}) : ola());
  let vencer = false;
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: () => (vencer ? naHora() : nunca()) });
  await estacao.iniciar();
  muda = true;
  vencer = true;
  await expect(estacao.darSinal()).rejects.toThrow();
  expect(estacao.situacao().problema).toBe('a extensão Cotador B2B não respondeu');
});

test('a estação que não ligou guarda o motivo (a tela do PC de Compras mostra) e não chama o banco', async () => {
  const { banco, chamadas } = bancoFalso();
  const extensao = extensaoFalsa();
  extensao.ola = () => new Promise(() => {});
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: naHora });
  expect(await estacao.iniciar()).toBe(false);
  expect(estacao.situacao()).toMatchObject({ ativa: false, problema: 'a extensão Cotador B2B não respondeu' });
  expect(chamadas).toEqual([]);
});

test('REATIVAR: depois da extensão recarregada, liga de novo, dá sinal e atende a fila', async () => {
  const { banco, chamadas, fila, gravados } = bancoFalso();
  let quebrada = true;
  const extensao = extensaoFalsa(async (codigo) => {
    if (quebrada) throw new Error('Extension context invalidated.');
    return { resultados: [{ fornecedor: 'dpk', peca: codigo, ofertas: [], erro: null }] };
  });
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: nunca });
  await estacao.iniciar();
  fila.push(pedido('p1', 'OC90'));
  expect(await estacao.atenderFila()).toBe('extensao-falhou');
  expect(estacao.situacao()).toMatchObject({ ativa: false, precisaRecarregar: true });

  quebrada = false;
  fila.push(pedido('p2', 'HG5170'));
  const sinaisAntes = chamadas.filter((c) => c.startsWith('sinal')).length;
  expect(await estacao.reativar()).toBe(true);
  await assentar();
  expect(estacao.situacao()).toMatchObject({ ativa: true, precisaRecarregar: false, problema: null });
  expect(chamadas.filter((c) => c.startsWith('sinal')).length).toBe(sinaisAntes + 1);
  expect(gravados.map((g) => g.cotacao)).toEqual(['p2']);
});

test('reativar com a extensão ainda muda: devolve false (a tela recarrega a página)', async () => {
  const { banco } = bancoFalso();
  const extensao = extensaoFalsa();
  estacao = criarEstacao({ colaborador: COMPRAS, extensao, banco, temporizador: naHora });
  extensao.ola = () => new Promise(() => {});
  expect(await estacao.reativar()).toBe(false);
});

test('reativar com o banco recusando o sinal: liga, mas devolve false com o motivo', async () => {
  const { banco } = bancoFalso();
  banco.sinal = async () => {
    throw new Error('JWT expired');
  };
  estacao = criarEstacao({ colaborador: COMPRAS, extensao: extensaoFalsa(), banco, temporizador: nunca });
  expect(await estacao.reativar()).toBe(false);
  expect(estacao.situacao().problema).toBe('o login do CONECTA venceu');
});

test('o motivo da parada, em português de quem está no PC', () => {
  expect(motivoDaParada(Object.assign(new Error('x'), { prazo: true }))).toBe('a extensão Cotador B2B não respondeu');
  expect(motivoDaParada(new Error('JWT expired'))).toBe('o login do CONECTA venceu');
  expect(motivoDaParada(new Error('Extension context invalidated.'))).toBe('a extensão foi recarregada');
  expect(motivoDaParada(new Error('Só Compras ou TI atendem a fila de cotação'))).toBe(
    'o banco recusou o sinal (Só Compras ou TI atendem a fila de cotação)'
  );
});

test('este PC já foi a estação: guardado no navegador', () => {
  const dados = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => dados.get(k) ?? null, setItem: (k: string, v: string) => dados.set(k, v) };
  expect(estePcJaFoiEstacao()).toBe(false);
  marcarEstePcComoEstacao();
  expect(estePcJaFoiEstacao()).toBe(true);
  delete (globalThis as any).localStorage;
  expect(estePcJaFoiEstacao()).toBe(false);
});
