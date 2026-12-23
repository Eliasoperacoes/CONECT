/**
 * ESTAÇÃO DE COTAÇÃO (docs/cotador/SPEC-estacao.md)
 *
 * O CONECTA aberto no PC de compras atende a fila sozinho: dá sinal a cada
 * minuto, pega o pedido, pede à extensão Cotador B2B que cote nos sites e
 * grava o resultado com o login de quem está ali. A extensão não fala com o
 * banco e não guarda credencial nenhuma.
 *
 * Só liga quando as duas coisas são verdade: a pessoa atende a fila
 * (`podeAtenderFila`, par de `posso_atender_fila`) e a extensão respondeu.
 * Em qualquer outro PC, ou para qualquer outra pessoa, não chama o banco.
 *
 * Extensão sem nenhuma aba de B2B aberta também não é a estação (`atendeAFila`):
 * a fila e o sinal são um só ('compras'), e o PC de quem só tem a extensão
 * instalada pegava o pedido e devolvia erro em todos os fornecedores.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { podeAtenderFila } from '../tipos';

export type SituacaoSite = 'ok' | 'deslogado' | 'fora';

export interface Ola {
  versao: string;
  sites: Record<string, SituacaoSite>;
}

/** Um item por fornecedor, no formato de `gravar_cotacao`. */
export interface ResultadoFornecedor {
  fornecedor: string;
  peca: unknown;
  ofertas: unknown[];
  similares?: unknown[];
  erro: string | null;
}

export interface Extensao {
  ola(): Promise<Ola>;
  cotar(codigo: string, incluirSimilares: boolean): Promise<{ resultados: ResultadoFornecedor[] }>;
}

export interface PedidoDaFila {
  id: string;
  codigo: string;
  incluir_similares: boolean;
}

export interface BancoDaEstacao {
  sinal(estacao: string, sites: Record<string, SituacaoSite>, versao: string): Promise<void>;
  pegar(estacao: string): Promise<PedidoDaFila | null>;
  gravar(cotacao: string, resultados: ResultadoFornecedor[]): Promise<string>;
  /**
   * Avisa quando a fila muda (pedido novo, pedido que voltou), em tempo
   * real. Devolve como parar de ouvir. Sem ele, só o relógio de reserva.
   */
  ouvirFila?(aoMudar: () => void): () => void;
}

export const NOME_DA_ESTACAO = 'compras';
export const INTERVALO_SINAL_MS = 60_000;
/**
 * A RESERVA da fila: o pedido chega pelo tempo real (ouvirFila) na hora; o
 * relógio só cobre o aviso que se perder. Era 5 s — 17 mil chamadas por dia
 * da estação, quase todas de fila vazia (LIMITES-SUPABASE.md).
 */
export const INTERVALO_FILA_MS = 30_000;
export const PRAZO_EXTENSAO_MS = 90_000;
export const PRAZO_OLA_MS = 2_000;

/** Uma aba aberta basta, mesmo deslogada: aí o erro de sessão precisa aparecer. */
export const atendeAFila = (sites: Record<string, SituacaoSite>): boolean =>
  Object.values(sites).some((s) => s !== 'fora');

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A promessa, ou erro (marcado `prazo`) se passar do prazo. */
const comPrazo = <T>(p: Promise<T>, prazo: Promise<void>, mensagem: string): Promise<T> =>
  Promise.race([p, prazo.then(() => Promise.reject(Object.assign(new Error(mensagem), { prazo: true })))]);

export interface Estacao {
  /** Liga se puder; devolve se ligou. */
  iniciar(): Promise<boolean>;
  parar(): void;
  /** Uma volta da fila: um pedido (o teste chama). */
  atenderFila(): Promise<'vazia' | 'ocupada' | string>;
  /** Atende até a fila ficar vazia — o que o aviso do banco e o relógio chamam. */
  esvaziarFila(): Promise<void>;
  darSinal(): Promise<void>;
  /**
   * O BOTÃO "REATIVAR" (Elias, 23/12/2026): para tudo e liga de novo — fala
   * com a extensão, dá o sinal e atende o que esperava na fila. Devolve se
   * voltou a dar sinal; se não, a tela recarrega a página.
   */
  reativar(): Promise<boolean>;
  situacao(): SituacaoDaEstacao;
}

export interface SituacaoDaEstacao {
  ativa: boolean;
  sites: Record<string, SituacaoSite>;
  /** A extensão foi recarregada (ou caiu): a página precisa de F5. */
  precisaRecarregar: boolean;
  /**
   * Por que o último sinal não saiu ("a extensão não respondeu", o erro do
   * banco). Era engolido: a estação parava de dar sinal e a tela do PC de
   * Compras continuava dizendo "ativa" (22/12/2026).
   */
  problema: string | null;
}

/**
 * ESTE PC JÁ FOI A ESTAÇÃO. É o que separa "PC sem a extensão" (não mostra
 * nada) de "a estação não ligou" (faixa vermelha e nova tentativa). Fica no
 * navegador; o PC de Compras marca na primeira vez que dá sinal.
 */
const CHAVE_PC_DA_ESTACAO = 'conecta_estacao_neste_pc';
export const estePcJaFoiEstacao = (): boolean => {
  try {
    return localStorage.getItem(CHAVE_PC_DA_ESTACAO) === '1';
  } catch {
    return false;
  }
};
export const marcarEstePcComoEstacao = (): void => {
  try {
    localStorage.setItem(CHAVE_PC_DA_ESTACAO, '1');
  } catch {
    /* sem o navegador guardar, só não há a nova tentativa sozinha */
  }
};

/**
 * O PRAZO DO "OLÁ" QUANDO A ESTAÇÃO LIGA. Era o mesmo de cada minuto (2 s):
 * com o Chrome recém-aberto, a extensão ainda acordando passava disso, e a
 * estação desistia de vez — só um F5 a ligava. Ao ligar espera mais, e quem
 * já foi a estação tenta de novo a cada `INTERVALO_NOVA_TENTATIVA_MS`.
 */
export const PRAZO_OLA_AO_LIGAR_MS = 10_000;
export const INTERVALO_NOVA_TENTATIVA_MS = 30_000;

/** O erro, em português de quem está no PC: o que parou o sinal */
export const motivoDaParada = (e: unknown): string => {
  const m = String((e as { message?: string } | null)?.message ?? e ?? '');
  if ((e as { prazo?: boolean } | null)?.prazo) return 'a extensão Cotador B2B não respondeu';
  if (/jwt|token|auth/i.test(m)) return 'o login do CONECTA venceu';
  if (/context invalidated|receiving end/i.test(m)) return 'a extensão foi recarregada';
  return m ? `o banco recusou o sinal (${m.slice(0, 80)})` : 'o sinal não saiu';
};

export const criarEstacao = (opcoes: {
  colaborador: { nivel: number; setor: string } | null;
  extensao: Extensao;
  banco: BancoDaEstacao;
  /** Espera de `ms`; o teste troca por uma que resolve na hora. */
  temporizador?: (ms: number) => Promise<void>;
  aoMudar?: () => void;
  /**
   * Pede ao navegador para não congelar esta aba enquanto ela é estação;
   * devolve como soltar. Medido em 21/10/2026: com a aba em segundo plano,
   * o Chrome desacelerou (ou congelou) o relógio e um pedido esperou 7 min
   * na fila, para 8 s de cotação.
   */
  manterAcordado?: () => () => void;
}): Estacao => {
  const { colaborador, extensao, banco, aoMudar } = opcoes;
  const temporizador = opcoes.temporizador ?? esperar;
  let ativa = false;
  let cotando = false;
  let ola: Ola | null = null;
  let precisaRecarregar = false;
  let relogios: ReturnType<typeof setInterval>[] = [];
  let soltar: (() => void)[] = [];
  /** Chegou aviso enquanto cotava: dar mais uma volta ao terminar. */
  let deNovo = false;

  const parar = () => {
    relogios.forEach(clearInterval);
    relogios = [];
    soltar.forEach((s) => s());
    soltar = [];
    ativa = false;
    aoMudar?.();
  };

  let problema: string | null = null;

  const darSinal = async () => {
    if (!ativa) return;
    try {
      ola = await comPrazo(extensao.ola(), temporizador(PRAZO_OLA_MS), 'a extensão não respondeu');
      if (atendeAFila(ola.sites)) await banco.sinal(NOME_DA_ESTACAO, ola.sites, ola.versao);
      problema = null;
    } catch (e) {
      problema = motivoDaParada(e);
      throw e;
    } finally {
      aoMudar?.();
    }
  };

  const atenderFila = async (): Promise<'vazia' | 'ocupada' | string> => {
    if (!ativa || !ola || !atendeAFila(ola.sites)) return 'vazia';
    if (cotando) return 'ocupada';
    cotando = true;
    try {
      const pedido = await banco.pegar(NOME_DA_ESTACAO);
      if (!pedido) return 'vazia';
      let resultados: ResultadoFornecedor[];
      try {
        ({ resultados } = await comPrazo(
          extensao.cotar(pedido.codigo, pedido.incluir_similares),
          temporizador(PRAZO_EXTENSAO_MS),
          'a extensão não respondeu em 90 s'
        ));
      } catch (e) {
        if (!(e as { prazo?: boolean }).prazo) {
          // A PRÓPRIA EXTENSÃO falhou (recarregada, desligada): o defeito é
          // deste PC, não dos sites. A estação para e pede F5; o pedido não
          // vira erro e volta sozinho para a fila em 5 min (20/10/2026).
          precisaRecarregar = true;
          parar();
          return 'extensao-falhou';
        }
        // Extensão muda por 90 s: erro em todos, e o balconista fica sabendo logo
        const fornecedores = Object.keys(ola?.sites ?? {});
        resultados = fornecedores.map((fornecedor) => ({ fornecedor, peca: null, ofertas: [], erro: (e as Error).message }));
      }
      return await banco.gravar(pedido.id, resultados);
    } finally {
      cotando = false;
    }
  };

  /** Um pedido atrás do outro até a fila ficar vazia — sem esperar o relógio entre eles. */
  const esvaziarFila = async (): Promise<void> => {
    if (cotando) {
      deNovo = true;
      return;
    }
    do {
      deNovo = false;
      let r: string;
      do {
        r = await atenderFila();
      } while (ativa && r !== 'vazia' && r !== 'ocupada' && r !== 'extensao-falhou');
    } while (ativa && deNovo);
  };

  const iniciar = async (): Promise<boolean> => {
      if (ativa) return true;
      if (!colaborador || !podeAtenderFila(colaborador)) return false;
      try {
        ola = await comPrazo(extensao.ola(), temporizador(PRAZO_OLA_AO_LIGAR_MS), 'sem extensão');
      } catch (e) {
        // PC sem a extensão: não é a estação. No PC que já foi, a tela mostra o motivo
        problema = motivoDaParada(e);
        aoMudar?.();
        return false;
      }
      ativa = true;
      problema = null;
      if (atendeAFila(ola.sites)) {
        await banco.sinal(NOME_DA_ESTACAO, ola.sites, ola.versao).catch((e) => {
          problema = motivoDaParada(e);
        });
      }
      relogios = [
        setInterval(() => void darSinal().catch(() => {}), INTERVALO_SINAL_MS),
        // A reserva: se o aviso em tempo real cair, o relógio ainda atende
        setInterval(() => void esvaziarFila().catch(() => {}), INTERVALO_FILA_MS),
      ];
      // O aviso do banco: o pedido é pego na hora, mesmo com a aba atrás de outras
      if (banco.ouvirFila) soltar.push(banco.ouvirFila(() => void esvaziarFila().catch(() => {})));
      if (opcoes.manterAcordado) soltar.push(opcoes.manterAcordado());
      aoMudar?.();
      // O que já estava esperando antes de a estação ligar
      void esvaziarFila().catch(() => {});
      return true;
  };

  return {
    iniciar,
    parar,
    atenderFila,
    esvaziarFila,
    darSinal,
    async reativar() {
      parar();
      precisaRecarregar = false;
      problema = null;
      if (!(await iniciar())) return false;
      return problema === null;
    },
    situacao: () => ({ ativa, sites: ola?.sites ?? {}, precisaRecarregar, problema }),
  };
};

// ------------------------------------------------------------
// As peças de verdade: a janela (ponte da extensão) e o Supabase
// ------------------------------------------------------------

const MARCA = 'cotador-b2b';

/** Fala com a extensão pela ponte (conecta-ponte.js), por postMessage. */
export const extensaoPelaJanela = (janela: Window = window): Extensao => {
  let proximo = 0;
  const perguntar = <T>(tipo: string, dados?: unknown): Promise<T> =>
    new Promise((resolve, reject) => {
      const id = `${Date.now()}-${++proximo}`;
      const ouvir = (e: MessageEvent) => {
        const m = e.data;
        if (e.source !== janela || e.origin !== janela.location.origin) return;
        if (!m || m.marca !== MARCA || m.direcao !== 'resposta' || m.id !== id) return;
        janela.removeEventListener('message', ouvir);
        if (m.ok) resolve(m.dados as T);
        else reject(new Error(m.erro));
      };
      janela.addEventListener('message', ouvir);
      janela.postMessage({ marca: MARCA, direcao: 'pedido', id, tipo, dados }, janela.location.origin);
    });
  return {
    ola: () => perguntar<Ola>('ola'),
    cotar: (codigo, incluirSimilares) => perguntar('cotar', { codigo, incluirSimilares }),
  };
};

export const bancoPeloSupabase = (supabase: SupabaseClient): BancoDaEstacao => ({
  async sinal(estacao, sites, versao) {
    const { error } = await supabase.rpc('sinal_da_estacao', { estacao, sites, versao });
    if (error) throw error;
  },
  async pegar(estacao) {
    const { data, error } = await supabase.rpc('pegar_proxima_cotacao', { estacao });
    if (error) throw error;
    return (data as PedidoDaFila[] | null)?.[0] ?? null;
  },
  async gravar(cotacao, resultados) {
    const { data, error } = await supabase.rpc('gravar_cotacao', { cotacao, resultados });
    if (error) throw error;
    return data as string;
  },
  // Tempo real (Supabase Realtime): pedido novo ou que voltou para a fila.
  // A regra de leitura vale aqui também: só quem atende a fila recebe.
  ouvirFila(aoMudar) {
    const canal = supabase
      .channel('fila-de-cotacao')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cotacoes_b2b' }, (m) => {
        const nova = (m.new ?? {}) as { situacao?: string };
        if (nova.situacao === 'na_fila') aoMudar();
      })
      .subscribe();
    return () => void supabase.removeChannel(canal);
  },
});

// ------------------------------------------------------------
// O que o Painel de Compras mostra da estação, de qualquer PC
// ------------------------------------------------------------

/** Uma estação como o banco a devolve; `no_ar` é a regra do banco (estacao_online), sem cópia aqui */
export interface LinhaDaEstacao {
  visto_em: string;
  no_ar: boolean;
  sites: Record<string, SituacaoSite>;
  versao_extensao?: string | null;
}

export interface ResumoDaEstacao {
  noAr: boolean;
  /** Último sinal de qualquer estação (null: nunca deu sinal) */
  vistoEm: string | null;
  sitesOk: number;
  sitesTotal: number;
  /** Os sites com problema, com o motivo ("Rolemar: deslogado") */
  problemas: string[];
  naFila: number;
  /** A versão da extensão que deu o último sinal (null: estação antiga, sem versão) */
  versao: string | null;
}

const ROTULO_SITE: Record<SituacaoSite, string> = { ok: 'ok', deslogado: 'deslogado', fora: 'aba fechada' };

export const resumoDaEstacao = (
  estacoes: LinhaDaEstacao[],
  naFila: number,
  /** chave do fornecedor → nome na tela ("rolemar" → "Rolemar") */
  nomes: Record<string, string> = {}
): ResumoDaEstacao => {
  const ultima = [...estacoes].sort((a, b) => b.visto_em.localeCompare(a.visto_em))[0];
  if (!ultima) return { noAr: false, vistoEm: null, sitesOk: 0, sitesTotal: 0, problemas: [], naFila, versao: null };
  const sites = Object.entries(ultima.sites ?? {});
  return {
    noAr: ultima.no_ar,
    vistoEm: ultima.visto_em,
    sitesOk: sites.filter(([, s]) => s === 'ok').length,
    sitesTotal: sites.length,
    problemas: sites.filter(([, s]) => s !== 'ok').map(([chave, s]) => `${nomes[chave] ?? chave}: ${ROTULO_SITE[s]}`),
    naFila,
    versao: ultima.versao_extensao ?? null,
  };
};

/** A estação e a fila, pelo login de quem olha (a leitura é de quem cota ou atende a fila) */
export const lerEstacaoPeloSupabase = async (supabase: SupabaseClient, nomes: Record<string, string> = {}): Promise<ResumoDaEstacao> => {
  const [estacoes, fila] = await Promise.all([
    // no_ar: a coluna calculada do banco (public.no_ar), a mesma regra da fila
    supabase.from('estacoes_cotacao').select('visto_em, no_ar, sites, versao_extensao'),
    supabase.from('cotacoes_b2b').select('id', { count: 'exact', head: true }).eq('situacao', 'na_fila'),
  ]);
  if (estacoes.error) throw estacoes.error;
  if (fila.error) throw fila.error;
  return resumoDaEstacao((estacoes.data ?? []) as LinhaDaEstacao[], fila.count ?? 0, nomes);
};

/**
 * A EXTENSÃO PUBLICADA para o comprador baixar (public/extensao, gerada por
 * `bun scripts/empacotar.ts` na extensão). Instalada mais velha que a
 * publicada: o Painel avisa e leva ao passo a passo (/extensao.html).
 */
export const PAGINA_DA_EXTENSAO = '/extensao.html';

/** "0.4.0" é mais velha que "1.0.0"? Número a número; sem versão instalada, não acusa. */
export const versaoAtrasada = (instalada: string | null, publicada: string | null): boolean => {
  if (!instalada || !publicada) return false;
  const a = instalada.split('.').map(Number);
  const b = publicada.split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x < y;
  }
  return false;
};

export const lerVersaoPublicada = async (buscar: typeof fetch = fetch): Promise<string | null> => {
  try {
    const r = await buscar('/extensao/versao.json', { cache: 'no-store' });
    return r.ok ? (((await r.json()) as { versao?: string }).versao ?? null) : null;
  } catch {
    return null;
  }
};

/**
 * Não congelar a aba da estação: enquanto a página segura uma trava (Web
 * Locks), o Chrome não a congela em segundo plano. Solta ao parar.
 */
export const manterAcordadoPeloNavegador = (): (() => void) => {
  const travas = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!travas) return () => {};
  let soltar: () => void = () => {};
  const solta = new Promise<void>((r) => (soltar = r));
  void travas.request('estacao-de-cotacao', () => solta).catch(() => {});
  return soltar;
};
