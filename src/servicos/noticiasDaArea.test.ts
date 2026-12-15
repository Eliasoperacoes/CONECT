/**
 * LISTA VAZIA NÃO FICA GUARDADA (26/10/2026). A economia da agência voltou a
 * publicar, mas o Início seguiu "As notícias não chegaram agora": a resposta
 * vazia da manhã estava guardada por meia hora no aparelho.
 */
import { test, expect, beforeEach } from 'bun:test';
import { buscarNoticiasDaArea } from './noticiasDaArea';

const guardado = new Map<string, string>();
(globalThis as any).sessionStorage = {
  getItem: (k: string) => guardado.get(k) ?? null,
  setItem: (k: string, v: string) => void guardado.set(k, v),
};

let respostas: any[] = [];
let pedidos = 0;
globalThis.fetch = (async () => {
  pedidos++;
  return new Response(JSON.stringify(respostas.shift()), { headers: { 'content-type': 'application/json' } });
}) as any;

const noticia = { titulo: 'Dólar cai', link: 'https://agenciabrasil.ebc.com.br/x', editoria: 'economia', publicadaEm: '', resumo: '' };

beforeEach(() => {
  guardado.clear();
  pedidos = 0;
});

test('vazia: a próxima abertura pede de novo, e já vê as que chegaram', async () => {
  respostas = [
    { area: 'Tecnologia', daArea: false, noticias: [], fonte: 'Agência Brasil' },
    { area: 'Tecnologia', daArea: false, noticias: [noticia], fonte: 'Agência Brasil' },
  ];
  expect((await buscarNoticiasDaArea('TI'))?.noticias).toEqual([]);
  expect((await buscarNoticiasDaArea('TI'))?.noticias).toHaveLength(1);
  expect(pedidos).toBe(2);
});

test('com notícia: guarda, e a próxima abertura não pede de novo', async () => {
  respostas = [{ area: 'Tecnologia', daArea: false, noticias: [noticia], fonte: 'Agência Brasil' }];
  await buscarNoticiasDaArea('TI');
  expect((await buscarNoticiasDaArea('TI'))?.noticias).toHaveLength(1);
  expect(pedidos).toBe(1);
});

test('uma vazia que ficou guardada na aba (pela versão antiga) é ignorada', async () => {
  guardado.set('conecta:noticias:TI', JSON.stringify({ em: Date.now(), dados: { area: 'Tecnologia', daArea: false, noticias: [], fonte: 'Agência Brasil' } }));
  respostas = [{ area: 'Tecnologia', daArea: false, noticias: [noticia], fonte: 'Agência Brasil' }];
  expect((await buscarNoticiasDaArea('TI'))?.noticias).toHaveLength(1);
  expect(pedidos).toBe(1);
});

// ===============================================================
// A TELA ABERTA SE RECUPERA SOZINHA (15/12/2026)
// ===============================================================
import {
  acompanharNoticiasDaArea,
  ESPERA_DEPOIS_DA_PRIMEIRA_FALHA_MS,
  ESPERA_DEPOIS_DE_FALHAR_DE_NOVO_MS,
} from './noticiasDaArea';

const comNoticia = { area: 'Tecnologia', daArea: false, noticias: [noticia], fonte: 'Agência Brasil' };
const vazia = { area: 'Tecnologia', daArea: false, noticias: [], fonte: 'Agência Brasil' };

/** Um relógio de mentira: guarda a busca agendada e quanto ela esperaria. */
const relogioDeTeste = () => {
  const r = {
    agendada: null as null | (() => void),
    espera: 0,
    agendar: (fazer: () => void, ms: number) => {
      r.agendada = fazer;
      r.espera = ms;
      return 1;
    },
    cancelar: () => {
      r.agendada = null;
    },
    async disparar() {
      const f = r.agendada;
      r.agendada = null;
      f?.();
      await new Promise((ok) => setTimeout(ok, 0));
    },
  };
  return r;
};

const esperarBusca = () => new Promise((ok) => setTimeout(ok, 0));

test('O INÍCIO ABERTO NÃO FICA PRESO NO AVISO: falhou, tenta em 1 min, depois a cada 5, até vir', async () => {
  const fila: any[] = [null, vazia, comNoticia];
  const relogio = relogioDeTeste();
  const recebidas: any[] = [];
  const parar = acompanharNoticiasDaArea('TI', (n) => recebidas.push(n), relogio, async () => fila.shift());

  await esperarBusca();
  expect(recebidas.at(-1)).toBeNull();
  expect(relogio.espera).toBe(ESPERA_DEPOIS_DA_PRIMEIRA_FALHA_MS);

  await relogio.disparar();
  expect(recebidas.at(-1)?.noticias).toEqual([]);
  expect(relogio.espera).toBe(ESPERA_DEPOIS_DE_FALHAR_DE_NOVO_MS);

  await relogio.disparar();
  expect(recebidas.at(-1)?.noticias).toHaveLength(1);
  // Com notícia, atualiza a cada meia hora: a aba da manhã vê as da tarde
  expect(relogio.espera).toBe(30 * 60 * 1000);
  parar();
});

test('uma atualização que falha NÃO apaga as notícias que já estavam na tela', async () => {
  const fila: any[] = [comNoticia, vazia, null];
  const relogio = relogioDeTeste();
  const recebidas: any[] = [];
  const parar = acompanharNoticiasDaArea('TI', (n) => recebidas.push(n), relogio, async () => fila.shift());

  await esperarBusca();
  await relogio.disparar();
  await relogio.disparar();
  expect(recebidas.map((n) => n?.noticias.length)).toEqual([1, 1, 1]);
  // Mas a tentativa seguinte já é a de quem falhou, e não a de meia hora
  expect(relogio.espera).toBe(ESPERA_DEPOIS_DE_FALHAR_DE_NOVO_MS);
  parar();
});

test('voltar para a aba depois de uma falha busca na hora; sem falha, não', async () => {
  const doc = new EventTarget() as any;
  doc.visibilityState = 'visible';
  (globalThis as any).document = doc;
  try {
    let buscas = 0;
    const fila: any[] = [comNoticia, null, comNoticia];
    const relogio = relogioDeTeste();
    const parar = acompanharNoticiasDaArea('TI', () => {}, relogio, async () => (buscas++, fila.shift()));

    await esperarBusca();
    doc.dispatchEvent(new Event('visibilitychange'));
    await esperarBusca();
    expect(buscas).toBe(1); // estava tudo certo: não pede de novo

    await relogio.disparar(); // a atualização da meia hora falha
    expect(buscas).toBe(2);
    doc.dispatchEvent(new Event('visibilitychange'));
    await esperarBusca();
    expect(buscas).toBe(3);

    parar();
    doc.dispatchEvent(new Event('visibilitychange'));
    await esperarBusca();
    expect(buscas).toBe(3); // parada, não busca mais
  } finally {
    delete (globalThis as any).document;
  }
});
