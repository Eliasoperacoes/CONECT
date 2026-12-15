/**
 * AS NOTÍCIAS DA ÁREA, do lado do navegador — pede ao servidor
 * (api/noticias.ts) e guarda 30 minutos no aparelho.
 *
 * Separado de `noticias.ts` de propósito: aquele roda também no servidor,
 * e este usa o armazenamento do navegador.
 */
import type { Noticia } from './noticias';

export interface NoticiasDaArea {
  /** "Setor automotivo", "Trabalho e RH"… */
  area: string;
  /** Falso quando o dia não teve nada da área e vieram as de economia. */
  daArea: boolean;
  noticias: Noticia[];
  fonte: string;
  /** Quando o servidor buscou os feeds (ISO) — o Início diz "Atualizado às…". */
  atualizadaEm?: string;
}

const VALIDADE_MS = 30 * 60 * 1000;

export const buscarNoticiasDaArea = async (setor: string): Promise<NoticiasDaArea | null> => {
  const chave = `conecta:noticias:${setor}`;
  try {
    const guardada = JSON.parse(sessionStorage.getItem(chave) || 'null') as { em: number; dados: NoticiasDaArea } | null;
    // Uma vazia guardada antes de 26/10/2026 não vale: pede de novo
    if (guardada && guardada.dados?.noticias?.length > 0 && Date.now() - guardada.em < VALIDADE_MS) {
      return guardada.dados;
    }
  } catch {
    /* sem armazenamento: pede de novo */
  }
  try {
    // Sem o cache do navegador: quem guarda é o aparelho (acima) e a Vercel
    const resposta = await fetch(`/api/noticias?setor=${encodeURIComponent(setor)}`, { cache: 'no-store' });
    // Fora da Vercel (o sistema local) a rota não existe e volta a página — não é notícia
    if (!resposta.ok || !resposta.headers.get('content-type')?.includes('application/json')) return null;
    const dados = (await resposta.json()) as NoticiasDaArea;
    if (!Array.isArray(dados?.noticias)) return null;
    // Lista vazia não fica guardada (26/10/2026): segurava o Início sem notícia
    // por meia hora depois de a agência voltar a publicar
    if (dados.noticias.length > 0) {
      try {
        sessionStorage.setItem(chave, JSON.stringify({ em: Date.now(), dados }));
      } catch {
        /* só não guarda */
      }
    }
    return dados;
  } catch {
    return null;
  }
};

/**
 * A TELA ABERTA SE RECUPERA SOZINHA (Elias, 15/12/2026: "as notícias param
 * de aparecer").
 *
 * O Início buscava uma vez, ao abrir. Se a agência não respondeu à Vercel
 * naquele instante, a resposta vinha vazia e o aviso "não chegaram agora"
 * ficava até alguém reabrir o Início — e quem deixa a aba aberta o dia
 * inteiro não reabre. No navegador limpo, no mesmo minuto, vinham quatro.
 *
 * Agora: falhou, tenta em 1 minuto e depois a cada 5; voltou à aba depois
 * de falhar, tenta na hora; veio notícia, atualiza a cada 30 minutos (a
 * validade do aparelho), para a aba da manhã mostrar as da tarde. E uma
 * atualização que falha NÃO apaga as notícias que já estavam na tela.
 */
export const ESPERA_DEPOIS_DA_PRIMEIRA_FALHA_MS = 60 * 1000;
export const ESPERA_DEPOIS_DE_FALHAR_DE_NOVO_MS = 5 * 60 * 1000;

const temNoticia = (n: NoticiasDaArea | null): n is NoticiasDaArea => !!n && n.noticias.length > 0;

/** Quanto esperar até a próxima busca, pelo que a última trouxe. */
export const esperaAteABusca = (veio: NoticiasDaArea | null, falhasSeguidas: number): number =>
  temNoticia(veio)
    ? VALIDADE_MS
    : falhasSeguidas <= 1
      ? ESPERA_DEPOIS_DA_PRIMEIRA_FALHA_MS
      : ESPERA_DEPOIS_DE_FALHAR_DE_NOVO_MS;

export interface RelogioDasNoticias {
  agendar: (fazer: () => void, ms: number) => unknown;
  cancelar: (id: unknown) => void;
}

const relogioDoNavegador: RelogioDasNoticias = {
  agendar: (fazer, ms) => setTimeout(fazer, ms),
  cancelar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

/**
 * Busca agora e segue buscando enquanto a tela estiver aberta. `aoReceber`
 * recebe a última lista boa — ou, sem nenhuma ainda, o que veio (vazia ou
 * `null`). Devolve a função que para tudo.
 */
export const acompanharNoticiasDaArea = (
  setor: string,
  aoReceber: (n: NoticiasDaArea | null) => void,
  relogio: RelogioDasNoticias = relogioDoNavegador,
  buscar: (setor: string) => Promise<NoticiasDaArea | null> = buscarNoticiasDaArea
): (() => void) => {
  let parado = false;
  let buscando = false;
  let falhas = 0;
  let ultimaBoa: NoticiasDaArea | null = null;
  let agendada: unknown;

  const buscarAgora = async () => {
    if (parado || buscando) return;
    buscando = true;
    relogio.cancelar(agendada);
    const veio = await buscar(setor).catch(() => null);
    buscando = false;
    if (parado) return;
    if (temNoticia(veio)) {
      falhas = 0;
      ultimaBoa = veio;
    } else {
      falhas++;
    }
    aoReceber(ultimaBoa ?? veio);
    agendada = relogio.agendar(buscarAgora, esperaAteABusca(veio, falhas));
  };

  const aoVoltarParaAAba = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible' && falhas > 0) {
      void buscarAgora();
    }
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', aoVoltarParaAAba);

  void buscarAgora();

  return () => {
    parado = true;
    relogio.cancelar(agendada);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', aoVoltarParaAAba);
  };
};
