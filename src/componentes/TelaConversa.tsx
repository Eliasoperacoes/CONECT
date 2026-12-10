import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useVoltar } from '../servicos/voltar';
import {
  ArrowLeft,
  MoreVertical,
  Paperclip,
  Camera,
  ZoomIn,
  Send,
  Play,
  Pause,
  Volume2,
  FileText,
  Download,
  Search,
  X,
  Building2,
  Shield,
  Smile,
  Check,
  Ban,
  CheckCheck,
  Forward,
  Clock,
  AlertTriangle,
  Pin,
  PinOff,
  Copy,
  CheckSquare,
  Trash2,
  ImageOff,
  Pencil,
  Reply,
  Mic,
  Megaphone,
  ShoppingCart,
  UploadCloud,
} from 'lucide-react';
import { MAXIMO_DE_ARQUIVOS_POR_VEZ, trazArquivos } from '../servicos/arquivosSoltos';
import {
  Conversa,
  Colaborador,
  Mensagem,
  podeCotar,
} from '../tipos';
import { FotoPresenca } from './FotoPresenca';
import { Avatar } from './Avatar';
import {
  ehArquivoDeImagem,
  ehDataUrlDeImagem,
  ehNomeDeImagem,
  comprimirImagem,
} from '../servicos/imagens';
import { bancoDados } from '../servicos/bancoDados';
import { ModalCamera } from './ModalCamera';
import { DadosDoGrupo } from './DadosDoGrupo';
import { ModalVisualizadorImagem } from './ModalVisualizadorImagem';
import { ModalEncaminharMensagem } from './ModalEncaminharMensagem';
import { montarPreviaDaMensagem } from '../servicos/nuvemComunicacao';
import { RecebimentoNaMensagem, CabecalhoDaEncomenda } from './cotador/EncomendaNoChat';
import { CartaoDoConvite } from './CartaoDoConvite';
import { ehConvite } from '../servicos/convite';
import { mensagemCasaComBusca } from '../servicos/buscaNasConversas';
import { diaLocal, separadoresDeDia } from '../servicos/diaNaConversa';
import { gravadorVoz, gravacaoDisponivel } from '../servicos/gravadorVoz';

interface PropsTelaConversa {
  conversa: Conversa;
  colaboradorAtual: Colaborador;
  aoVoltar: () => void;
  /**
   * Abre uma publicação da Central, a partir do recado no chat.
   *
   * Opcional porque quem monta a tela decide se há para onde ir: numa
   * janela de conversa flutuante, por exemplo, trocar de aba por baixo
   * seria uma surpresa.
   */
  aoAbrirPublicacao?: (publicacaoId: string) => void;
  /** Abre a cotação respondida (a peça), a partir do cartão no chat. */
  aoAbrirCotacao?: (codigo: string) => void;
  /** Chegando pela busca da lista: a mensagem encontrada, para abrir nela. */
  mensagemAlvoId?: string;
  /** "Conversar com Fulano", dos dados do grupo: abre a conversa individual. */
  aoConversarCom?: (colegaId: string) => void;
  /**
   * No chat em tela cheia do computador a lista está sempre ao lado: a
   * seta de voltar não leva a lugar nenhum lá. Fica só no celular.
   */
  voltarSoNoCelular?: boolean;
}

/**
 * Os emoji de reação.
 *
 * Eram QUATRO. "Mais opções", como o Elias pediu — e escolhidos para o que
 * se responde numa loja de autopeças: confirmar, negar, urgência, peça,
 * entrega, prazo. Emoji bonito que ninguém usa só faz procurar mais.
 *
 * Oito por linha, cinco linhas. Uma grade só, sem abas nem busca: a tela
 * inteira aparece de uma vez e escolher é um toque.
 */
const EMOJIS_DE_REACAO = [
  '👍', '👎', '✅', '❌', '❗', '❓', '🔥', '⭐',
  '😀', '😂', '😅', '😊', '😍', '😎', '🤔', '😴',
  '😢', '😡', '🙏', '👏', '💪', '🤝', '👌', '🫡',
  '📦', '🚗', '🔧', '🔩', '🛠️', '⚙️', '🚚', '🏁',
  '💰', '📄', '📅', '⏰', '📌', '⚠️', '🎉', '❤️',
];

/** Oito colunas de 30px, mais o respiro das bordas. */
const PAINEL_EMOJI_LARGURA = 268;
const PAINEL_EMOJI_ALTURA = 190;

/** Largura e altura aproximada do menu de ações, para caber na janela. */
const MENU_LARGURA = 164;
const MENU_ALTURA_ITEM = 32;

/**
 * Uma linha do menu de ações.
 *
 * Compacta de propósito. A primeira versão tinha 208px de largura e linhas
 * de 44px: seis delas passavam de 260px de altura e, perto do topo da
 * conversa, o menu aparecia cortado ao meio. Ícone pequeno, texto de 12 e
 * pouco respiro dão o mesmo alcance em pouco mais de um terço do espaço.
 */
const ItemDoMenu: React.FC<{
  icone: React.ReactNode;
  rotulo: string;
  perigo?: boolean;
  aoClicar: () => void;
}> = ({ icone, rotulo, perigo, aoClicar }) => (
  <button
    type="button"
    onClick={aoClicar}
    className={`w-full px-3 h-8 flex items-center gap-2.5 text-xs font-semibold text-left hover:bg-[var(--c-superficie-2)] active:bg-[var(--c-canvas)] transition-colors ${
      perigo ? 'text-red-600 dark:text-red-400' : 'text-[var(--c-texto)]'
    }`}
  >
    <span className="flex-shrink-0 opacity-80">{icone}</span>
    <span className="truncate">{rotulo}</span>
  </button>
);

/**
 * A camada por baixo do menu da mensagem e do painel de reação: tocar fora
 * fecha, e ARRASTAR também — é o gesto de quem quer voltar a rolar a
 * conversa. A rolagem da lista em si não fecha nada: quem rola a lista com
 * o menu aberto é a tela (teclado, mensagem nova), nunca a pessoa.
 */
const CamadaDoMenu: React.FC<{ aoFechar: () => void }> = ({ aoFechar }) => (
  <div className="fixed inset-0 z-[60]" onClick={aoFechar} onTouchMove={aoFechar} onWheel={aoFechar} />
);

/**
 * As mensagens com o separador de dia ("Hoje", "Ontem"...) antes da
 * primeira de cada dia. Mesma forma de um `.map`: quem desenha a
 * mensagem não muda.
 */
const comSeparadoresDeDia = (
  mensagens: Mensagem[],
  desenhar: (msg: Mensagem, indice: number) => React.ReactNode
): React.ReactNode[] => {
  const rotulos = separadoresDeDia(mensagens, diaLocal(new Date().toISOString()));
  return mensagens.flatMap((msg, i) => {
    const rotulo = rotulos[i];
    const balao = desenhar(msg, i);
    return rotulo
      ? [
          <div key={`dia-${msg.id}`} className="flex justify-center pt-1" role="separator">
            <span className="px-3 py-1 rounded-lg bg-[var(--c-superficie-2)] text-[11px] font-semibold text-[var(--c-texto-2)] shadow-[var(--s-1)]">
              {rotulo}
            </span>
          </div>,
          balao,
        ]
      : [balao];
  });
};

/**
 * O espaço reservado no fim do texto para a hora (e "Editada" e o selo de
 * visto, quando há). Um pouco maior que a hora de fato, para o texto nunca
 * encostar nela.
 */
const larguraDaHora = (minha: boolean, editada: boolean): number =>
  42 + (minha ? 22 : 0) + (editada ? 46 : 0);

/** Segundos em M:SS — 3 vira "0:03" e 75 vira "1:15". */
const formatarSegundos = (total: number): string => {
  const seguros = Math.max(0, Math.round(total));
  const minutos = Math.floor(seguros / 60);
  const segundos = seguros % 60;
  return `${minutos}:${String(segundos).padStart(2, '0')}`;
};

/** Converte o áudio gravado em data URL, para sobreviver ao recarregamento. */
const blobParaDataUrl = (blob: Blob): Promise<string | undefined> =>
  new Promise((resolver) => {
    const leitor = new FileReader();
    leitor.onload = () =>
      resolver(typeof leitor.result === 'string' ? leitor.result : undefined);
    leitor.onerror = () => resolver(undefined);
    leitor.readAsDataURL(blob);
  });

export const TelaConversa: React.FC<PropsTelaConversa> = ({
  conversa,
  colaboradorAtual,
  aoVoltar,
  aoAbrirPublicacao,
  aoAbrirCotacao,
  mensagemAlvoId,
  aoConversarCom,
  voltarSoNoCelular,
}) => {
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [textoMensagem, setTextoMensagem] = useState('');
  const [audioTocandoId, setAudioTocandoId] = useState<string | null>(null);
  const [tempoAudioAtual, setTempoAudioAtual] = useState<Record<string, number>>({});
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [termoBusca, setTermoBusca] = useState('');
  const [modalDetalhesAberto, setModalDetalhesAberto] = useState(false);
  /**
   * O painel de emoji aberto, ancorado na JANELA.
   *
   * O seletor antigo era `absolute -top-9` dentro da mensagem: na primeira
   * mensagem da conversa ele abria para cima e a borda da lista o cortava,
   * igualzinho ao menu de ações antes de sair de lá.
   */
  const [painelReacao, setPainelReacao] = useState<{
    msg: Mensagem;
    x: number;
    y: number;
  } | null>(null);
  const fecharPainelReacao = () => setPainelReacao(null);
  const [modalCameraAberto, setModalCameraAberto] = useState(false);
  const [imagemAmpliada, setImagemAmpliada] = useState<{ url: string; legenda?: string } | null>(null);

  // Estados para Seleção e Encaminhamento de Mensagens
  const [modoSelecao, setModoSelecao] = useState(false);
  const [mensagensSelecionadasIds, setMensagensSelecionadasIds] = useState<string[]>([]);
  /** Qual mensagem está com o menu aberto no celular. */
  /**
   * O menu de ações aberto: a mensagem E o ponto da tela onde ancorá-lo.
   *
   * A posição é guardada em coordenadas da JANELA, não do balão. O menu
   * antes era `absolute` dentro da lista de mensagens, que rola e tem
   * `overflow`: perto do topo ele era CORTADO ao meio pela borda da lista, e
   * abrir um menu alto ainda empurrava a rolagem. Fora da lista, ancorado na
   * janela, não há o que o corte.
   */
  const [menuMensagem, setMenuMensagem] = useState<{
    msg: Mensagem;
    x: number;
    y: number;
  } | null>(null);
  const fecharMenuMensagem = () => setMenuMensagem(null);

  /**
   * O MENU ACOMPANHA O BOTÃO QUANDO A TELA MUDA DE TAMANHO.
   *
   * Tocar nos três pontinhos com o teclado aberto: o teclado desce, a lista
   * cresce e a mensagem anda — e o menu ficava no ponto antigo, por cima do
   * cabeçalho (medido no S10, 02/10/2026). A âncora é o próprio botão:
   * a cada mudança de tamanho, a posição é medida de novo nele.
   */
  const refAncoraMenu = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!menuMensagem) return;
    let quadro = 0;
    const reancorar = () => {
      cancelAnimationFrame(quadro);
      // No quadro seguinte: a lista só acerta a rolagem depois do resize
      quadro = requestAnimationFrame(() => {
        const botao = refAncoraMenu.current;
        if (!botao?.isConnected) return;
        const r = botao.getBoundingClientRect();
        // Objeto novo mesmo com o botão parado: o lado (cabe embaixo?)
        // é decidido no desenho, e a altura da tela é que mudou
        setMenuMensagem((m) => m && { ...m, x: r.left, y: r.bottom });
      });
    };
    window.addEventListener('resize', reancorar);
    window.visualViewport?.addEventListener('resize', reancorar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('resize', reancorar);
      window.visualViewport?.removeEventListener('resize', reancorar);
    };
  }, [!!menuMensagem]);

  /**
   * Abre o menu da mensagem ancorado num elemento — os três pontinhos ou o
   * próprio balão, quando a pessoa SEGURA a mensagem (como no WhatsApp).
   * Um caminho só: as duas portas abrem o mesmo menu, no mesmo lugar.
   */
  const abrirMenuDaMensagem = (msg: Mensagem, ancora: HTMLElement) => {
    const r = ancora.getBoundingClientRect();
    refAncoraMenu.current = ancora;
    setMenuMensagem({ msg, x: r.left, y: r.bottom });
  };
  /** A mensagem que está sendo respondida, enquanto a resposta é escrita. */
  const [respondendoId, setRespondendoId] = useState<string | null>(null);

  /**
   * A gravação de voz do chat.
   *
   * Antes isto morava dentro do Rádio: a pessoa abria a transmissão ao
   * vivo, falava, e se ninguém estivesse ouvindo o sistema salvava como
   * recado. O áudio era um efeito colateral de uma chamada — e quem só
   * queria mandar um áudio tinha de entender a diferença entre as duas
   * coisas.
   */
  const [gravandoVoz, setGravandoVoz] = useState(false);
  const [segundosGravados, setSegundosGravados] = useState(0);
  const [modalEncaminharAberto, setModalEncaminharAberto] = useState(false);
  const [mensagensParaEncaminhar, setMensagensParaEncaminhar] = useState<string[]>([]);
  const [toastFeedback, setToastFeedback] = useState<string | null>(null);
  const [mensagemParaExcluir, setMensagemParaExcluir] = useState<Mensagem | null>(null);

  /* O voltar do Android fecha o que estiver aberto por cima da conversa */
  useVoltar(modalDetalhesAberto, () => setModalDetalhesAberto(false));
  useVoltar(!!painelReacao, fecharPainelReacao);
  useVoltar(!!menuMensagem, fecharMenuMensagem);
  useVoltar(!!mensagemParaExcluir, () => setMensagemParaExcluir(null));
  // Com a busca aberta, o voltar fecha a busca — e não a conversa inteira
  // (medido no S10, 02/10/2026; é o que o WhatsApp faz)
  useVoltar(buscaAberta, () => {
    setBuscaAberta(false);
    setTermoBusca('');
  });
  // Mensagem sendo editada no próprio balão, e o texto em andamento
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState('');

  /** Aviso rápido no rodapé da conversa. */
  const exibirToast = (texto: string) => {
    setToastFeedback(texto);
    setTimeout(() => setToastFeedback(null), 4000);
  };

  const iniciarEdicao = (msg: Mensagem) => {
    setEditandoId(msg.id);
    setTextoEditado(msg.texto || '');
  };

  const cancelarEdicao = () => {
    setEditandoId(null);
    setTextoEditado('');
  };

  const salvarEdicao = async (msgId: string) => {
    const res = await bancoDados.editarMensagem(msgId, textoEditado);
    if (res.sucesso) {
      cancelarEdicao();
    } else {
      exibirToast(res.erro || 'Não foi possível editar a mensagem.');
    }
  };

  const refFimMensagens = useRef<HTMLDivElement>(null);
  const refLista = useRef<HTMLDivElement>(null);
  /**
   * Enquanto true, a conversa fica grudada no fim.
   *
   * Vira false quando a pessoa rola para cima para ler o passado — senão
   * cada mensagem nova a arrancaria de onde ela está lendo. Volta a true
   * quando ela desce de novo até o fim.
   */
  const grudadoNoFim = useRef(true);

  const rolarAteOFim = (lista: HTMLElement) => {
    lista.scrollTop = lista.scrollHeight;
  };
  const refTemporizadorPressione = useRef<NodeJS.Timeout | null>(null);
  const refAudioElemento = useRef<HTMLAudioElement | null>(null);
  const refInputArquivo = useRef<HTMLInputElement>(null);
  // Instante em que a gravação do recado começou, para medir a duração real
  const refInicioGravacao = useRef<number | null>(null);

  // Identifica o colega destinatário em conversas individuais
  const colegaDestinatario: Colaborador | undefined =
    conversa.tipo === 'individual'
      ? bancoDados
          .obterColaboradores()
          .find((c) => conversa.participantesIds.includes(c.id) && c.id !== colaboradorAtual.id)
      : undefined;

  // Carrega mensagens e assina atualizações
  useEffect(() => {
    const carregar = () => {
      const msgs = bancoDados.obterMensagens(conversa.id);
      setMensagens(msgs);
      bancoDados.marcarConversaComoLida(conversa.id);
    };

    carregar();
    const cancelarAssinatura = bancoDados.assinarAlteracoes(carregar);

    /**
     * O MICROFONE NÃO FICA MAIS ABERTO O TEMPO TODO.
     *
     * O rádio o preparava ao abrir a conversa, para a chamada sair em menos
     * de um segundo. Sem rádio, isso vira o sistema pedindo microfone e
     * segurando o aparelho ocupado por nada — e no celular aparece como
     * "gravando" o dia inteiro.
     *
     * A gravação de voz abre o microfone na hora em que a pessoa toca no
     * botão, e o fecha ao terminar.
     */
    return () => {
      cancelarAssinatura();
    };
  }, [conversa.id]);

  /**
   * ABRIR UMA CONVERSA CAI NA ÚLTIMA MENSAGEM.
   *
   * Não caía: parava no meio do histórico, ou no começo. Duas causas, e as
   * duas vinham do mesmo `scrollIntoView({ behavior: 'smooth' })`:
   *
   *  - suave é uma ANIMAÇÃO. Ela leva centenas de milissegundos e é
   *    cancelada por qualquer rolagem que aconteça no meio — inclusive a que
   *    o próprio navegador faz ao montar a lista. A conversa parava onde a
   *    animação foi interrompida;
   *  - a altura da lista ainda ia MUDAR. Foto e áudio só ocupam o espaço
   *    deles depois de carregar, e cada um que chega empurra o fim para
   *    baixo. Rolar antes disso é mirar num alvo que ainda vai se mexer.
   *
   * Ao abrir, agora é um salto direto: `scrollTop = scrollHeight`, sem
   * animação, sem alvo que se move. Durante a conversa, mensagem nova
   * continua suave — ali é acompanhar, não chegar.
   */
  useLayoutEffect(() => {
    const lista = refLista.current;
    if (!lista) return;

    if (grudadoNoFim.current) rolarAteOFim(lista);
  }, [mensagens]);

  // Trocar de conversa volta a grudar no fim
  useLayoutEffect(() => {
    grudadoNoFim.current = true;
    const lista = refLista.current;
    if (lista) rolarAteOFim(lista);
  }, [conversa.id]);

  /**
   * A segunda causa, tratada na fonte: foto e áudio que terminam de carregar.
   *
   * O evento `load` de `<img>` não sobe pela árvore, então é preciso ouvir
   * na CAPTURA. Sem isto, abrir uma conversa cheia de fotos parava a rolagem
   * na altura que a lista tinha antes de as imagens existirem.
   */
  useEffect(() => {
    const lista = refLista.current;
    if (!lista) return;

    const aoCarregarAlgo = () => {
      if (grudadoNoFim.current) rolarAteOFim(lista);
    };

    lista.addEventListener('load', aoCarregarAlgo, true);
    return () => lista.removeEventListener('load', aoCarregarAlgo, true);
  }, [conversa.id]);

  // Envio de mensagem de texto normal
  const lidarEnvioTexto = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const textoLimpo = textoMensagem.trim();
    if (!textoLimpo) return;

    // A caixa esvazia antes da ida ao banco para a digitação não travar. Se o
    // envio falhar, o texto volta para a caixa em vez de se perder.
    setTextoMensagem('');
    // A citação sai da caixa junto com o texto. Se o envio falhar ela volta,
    // senão a resposta reenviada perderia justamente o contexto.
    const citada = respondendoId;
    setRespondendoId(null);

    const res = await bancoDados.enviarMensagem(conversa.id, {
      tipo: 'texto',
      texto: textoLimpo,
      respondendoA: citada || undefined,
    });
    if (!res.sucesso) {
      setTextoMensagem(textoLimpo);
      setRespondendoId(citada);
      exibirToast(res.erro || 'Não foi possível enviar a mensagem.');
    }
  };

  /**
   * Começa a responder: guarda a mensagem citada e põe o foco na caixa.
   *
   * O foco importa mais do que parece — no celular é o que abre o teclado.
   * Sem ele a pessoa toca em "Responder", a citação aparece e ela ainda
   * precisa de um segundo toque para começar a escrever.
   */
  /**
   * O relógio da gravação.
   *
   * Sem ele a pessoa não sabe se o microfone pegou — fala trinta segundos
   * para um botão parado e só descobre que não gravou ao soltar.
   */
  useEffect(() => {
    if (!gravandoVoz) return;
    const relogio = setInterval(() => setSegundosGravados((s) => s + 1), 1000);
    return () => clearInterval(relogio);
  }, [gravandoVoz]);

  const comecarAGravar = async () => {
    if (!gravacaoDisponivel()) {
      exibirToast('Este aparelho não grava áudio.');
      return;
    }
    const foi = await gravadorVoz.iniciar();
    if (!foi) {
      exibirToast('Libere o microfone para gravar um áudio.');
      return;
    }
    setSegundosGravados(0);
    setGravandoVoz(true);
  };

  /** Desiste e joga fora: cancelar não pode devolver áudio nenhum. */
  const desistirDaGravacao = () => {
    gravadorVoz.cancelar();
    setGravandoVoz(false);
    setSegundosGravados(0);
  };

  const enviarGravacao = async () => {
    const audio = await gravadorVoz.parar();
    setGravandoVoz(false);
    setSegundosGravados(0);

    if (!audio) {
      exibirToast('Não deu para gravar. Tente de novo.');
      return;
    }

    /**
     * Vai em data URL: um endereço `blob:` morre ao recarregar a página, e
     * o áudio ficaria mudo para sempre na conversa de todo mundo.
     */
    const url = await blobParaDataUrl(audio.blob);
    if (!url) {
      exibirToast('Não deu para preparar o áudio.');
      return;
    }

    const enviado = await bancoDados.enviarMensagem(conversa.id, {
      tipo: 'recado_voz',
      audioUrl: url,
      audioDuracao: audio.duracaoSegundos,
      respondendoA: respondendoId || undefined,
    });

    if (enviado.sucesso) setRespondendoId(null);
    else exibirToast(enviado.erro || 'Não foi possível enviar o áudio.');
  };

  const responderMensagem = (msg: Mensagem) => {
    setRespondendoId(msg.id);
    fecharMenuMensagem();
    setTimeout(() => {
      document.getElementById('campo-mensagem-texto')?.focus();
    }, 0);
  };

  /**
   * Leva a conversa até a mensagem citada e a destaca por um instante.
   *
   * Citação que não leva a lugar nenhum obriga a rolar procurando — que é
   * exatamente o trabalho que responder deveria poupar.
   */
  const irAteMensagem = (id: string) => {
    const alvo = document.getElementById(`mensagem-${id}`);
    if (!alvo) return;
    alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alvo.classList.add('destaque-citacao');
    setTimeout(() => alvo.classList.remove('destaque-citacao'), 1600);
  };

  /**
   * Envio de arquivo anexado. O conteúdo vai junto em data URL — antes só o
   * nome e o tamanho eram guardados, e o download entregava um texto no lugar
   * do arquivo original.
   */
  const LIMITE_ANEXO_BYTES = 2 * 1024 * 1024; // 2 MB

  /**
   * Manda um arquivo de imagem para a conversa como FOTO.
   *
   * Existe separado porque agora tem dois caminhos até aqui: o clipe de
   * anexo e o Ctrl+V. Devolve false quando o navegador não conseguiu abrir
   * a imagem — aí quem chamou decide se tenta como anexo comum.
   */
  const enviarComoImagem = async (arquivo: File): Promise<boolean> => {
    const imagem = await comprimirImagem(arquivo);
    if (!imagem) return false;

    const resultado = await bancoDados.enviarMensagem(conversa.id, {
      tipo: 'imagem',
      imagemUrl: imagem,
    });
    if (!resultado.sucesso) {
      exibirToast(resultado.erro || 'Não foi possível enviar a foto.');
    }
    return true;
  };

  /**
   * Manda UM arquivo para a conversa. É o caminho do clipe de anexo e de
   * quem arrasta arquivos do computador para a conversa — os dois iguais.
   */
  const enviarArquivo = async (arquivo: File): Promise<void> => {
    // Foto anexada é foto: entra na conversa como imagem, não como documento
    // para baixar. Vai reduzida, porque foto de celular estoura o navegador.
    if (ehArquivoDeImagem(arquivo)) {
      if (await enviarComoImagem(arquivo)) return;
      // Formato de imagem que o navegador não abriu: segue como anexo comum
    }

    if (arquivo.size > LIMITE_ANEXO_BYTES) {
      exibirToast(`"${arquivo.name}" passa de 2 MB. Envie um menor ou compartilhe o link.`);
      return;
    }

    const tamanhoKb = Math.round(arquivo.size / 1024);
    const tamanhoFormatado =
      tamanhoKb > 1024 ? `${(tamanhoKb / 1024).toFixed(1)} MB` : `${tamanhoKb} KB`;

    const conteudo = await new Promise<string | null>((resolver) => {
      const leitor = new FileReader();
      leitor.onload = () => resolver(typeof leitor.result === 'string' ? leitor.result : null);
      leitor.onerror = () => resolver(null);
      leitor.readAsDataURL(arquivo);
    });
    if (!conteudo) {
      exibirToast(`Não foi possível ler "${arquivo.name}".`);
      return;
    }

    const resultado = await bancoDados.enviarMensagem(conversa.id, {
      tipo: 'arquivo',
      arquivoNome: arquivo.name,
      arquivoTamanho: tamanhoFormatado,
      arquivoUrl: conteudo,
    });
    if (!resultado.sucesso) {
      exibirToast(resultado.erro || 'Não foi possível enviar o arquivo.');
    }
  };

  const lidarEnvioArquivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;
    await enviarArquivo(arquivo);
    if (refInputArquivo.current) refInputArquivo.current.value = '';
  };

  /**
   * ARRASTAR DO COMPUTADOR PARA A CONVERSA, como no WhatsApp Web e no Teams.
   *
   * Antes, o navegador abria o arquivo solto em outra janela. Agora a
   * conversa inteira vira área de soltar enquanto o arquivo passa por ela,
   * e cada arquivo vai pelo mesmo caminho do clipe, na ordem em que veio.
   *
   * O contador existe porque o navegador avisa "saiu" a cada filho da tela
   * que o cursor atravessa; sem ele o aviso piscaria a cada balão.
   */
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false);
  const refEntradasDoArraste = useRef(0);

  const aoEntrarArrastando = (e: React.DragEvent) => {
    if (!podePublicar || !trazArquivos(e.dataTransfer)) return;
    e.preventDefault();
    refEntradasDoArraste.current += 1;
    setArrastandoArquivo(true);
  };
  const aoPassarArrastando = (e: React.DragEvent) => {
    if (!podePublicar || !trazArquivos(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };
  const aoSairArrastando = (e: React.DragEvent) => {
    if (!trazArquivos(e.dataTransfer)) return;
    refEntradasDoArraste.current = Math.max(0, refEntradasDoArraste.current - 1);
    if (refEntradasDoArraste.current === 0) setArrastandoArquivo(false);
  };
  const aoSoltarArquivos = async (e: React.DragEvent) => {
    refEntradasDoArraste.current = 0;
    setArrastandoArquivo(false);
    if (!podePublicar || !trazArquivos(e.dataTransfer)) return;
    e.preventDefault();

    const arquivos = Array.from(e.dataTransfer.files);
    if (arquivos.length === 0) {
      // Pasta, ou imagem arrastada de outro site: não chega como arquivo
      exibirToast('Não deu para ler o que foi solto. Arraste arquivos do computador.');
      return;
    }
    if (arquivos.length > MAXIMO_DE_ARQUIVOS_POR_VEZ) {
      exibirToast(`Solte até ${MAXIMO_DE_ARQUIVOS_POR_VEZ} arquivos por vez.`);
      return;
    }
    for (const arquivo of arquivos) await enviarArquivo(arquivo);
  };

  // Ação de segurar a BARRA DO RÁDIO
  // Tocar / pausar mensagem de recado de voz
  const alternarReproducaoAudio = (mensagem: Mensagem) => {
    if (audioTocandoId === mensagem.id) {
      refAudioElemento.current?.pause();
      setAudioTocandoId(null);
    } else {
      if (refAudioElemento.current) {
        refAudioElemento.current.pause();
      }

      if (mensagem.audioUrl) {
        const audio = new Audio(mensagem.audioUrl);
        refAudioElemento.current = audio;
        // Recados gravados antes da correção usavam blob: e não tocam mais
        audio.onerror = () => {
          setAudioTocandoId(null);
          exibirToast('Este recado foi gravado antes da correção e não pode mais ser reproduzido.');
        };
        audio.play().catch(() => {
          setAudioTocandoId(null);
          exibirToast('Não foi possível reproduzir este recado de voz.');
        });
        setAudioTocandoId(mensagem.id);

        audio.ontimeupdate = () => {
          setTempoAudioAtual((prev) => ({
            ...prev,
            [mensagem.id]: Math.floor(audio.currentTime),
          }));
        };

        audio.onended = () => {
          setAudioTocandoId(null);
          setTempoAudioAtual((prev) => ({
            ...prev,
            [mensagem.id]: 0,
          }));
        };
      } else {
        /**
         * Áudio sem conteúdo: a mensagem existe e o som não.
         *
         * Acontecia com recado gravado numa versão antiga. Dizer isso é
         * melhor do que fingir que está tocando por três segundos — a
         * pessoa esperava o áudio e ficava achando que o fone estava mudo.
         */
        exibirToast('Este áudio não está mais disponível.');
      }
    }
  };

  // Download de arquivo com Blob simulado
  /** Baixa o anexo de verdade. Sem conteúdo guardado, avisa em vez de entregar
   *  um arquivo falso com o nome certo. */
  const lidarDownloadArquivo = (nome: string, arquivoUrl?: string) => {
    if (!arquivoUrl) {
      exibirToast('Este anexo foi enviado antes do sistema guardar arquivos e não pode ser baixado.');
      return;
    }

    const link = document.createElement('a');
    link.href = arquivoUrl;
    link.download = nome;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const lidarReagirMensagem = (msgId: string, emoji: string) => {
    bancoDados.adicionarReacaoMensagem(conversa.id, msgId, emoji);
    fecharPainelReacao();
  };

  const lidarConfirmarFoto = async (fotoDataUrl: string, legenda?: string) => {
    const res = await bancoDados.enviarMensagem(conversa.id, {
      tipo: 'imagem',
      imagemUrl: fotoDataUrl,
      legenda: legenda,
    });
    if (!res.sucesso) {
      exibirToast(res.erro || 'Não foi possível enviar a foto.');
    }
  };

  // Mensagens filtradas se busca estiver ativa
  /**
   * As fixadas desta conversa, a mais recente primeiro.
   *
   * Sai de `mensagens`, que já é o estado sincronizado — assim fixar num
   * aparelho aparece no outro sem tratamento à parte.
   */
  const mensagensFixadas = mensagens
    .filter((m) => !!m.fixadaEm)
    .sort((a, b) => (b.fixadaEm || '').localeCompare(a.fixadaEm || ''));

  /** Rola até a mensagem e a pisca, para o clique na faixa levar a algum lugar. */
  const irParaMensagem = (id: string) => {
    const alvo = document.getElementById(`mensagem-${id}`);
    if (!alvo) return;
    alvo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    alvo.classList.add('ring-2', 'ring-[var(--c-acento)]', 'rounded-xl');
    setTimeout(
      () => alvo.classList.remove('ring-2', 'ring-[var(--c-acento)]', 'rounded-xl'),
      1600
    );
  };

  /* A mesma regra da busca da lista de conversas (buscaNasConversas.ts) */
  const mensagensExibidas = mensagens.filter((m) => mensagemCasaComBusca(m, termoBusca));

  /**
   * CHEGANDO PELA BUSCA DA LISTA, a conversa abre NA mensagem encontrada —
   * rolada até ela e piscando, como no WhatsApp. Depois do primeiro
   * desenho, porque a conversa abre rolada para a última mensagem.
   */
  const jaFoiAoAlvo = useRef<string | null>(null);
  useEffect(() => {
    if (!mensagemAlvoId || jaFoiAoAlvo.current === mensagemAlvoId) return;
    if (!mensagens.some((m) => m.id === mensagemAlvoId)) return;
    jaFoiAoAlvo.current = mensagemAlvoId;
    const temporizador = setTimeout(() => irParaMensagem(mensagemAlvoId), 450);
    return () => clearTimeout(temporizador);
  }, [mensagemAlvoId, mensagens]);

  // Regra no banco: apenas pessoas com permissão veem os botões de envio
  const podePublicar = bancoDados.podePublicarNaConversa(conversa.id);
  /**
   * A SEGUNDA LINHA DO TOPO DO GRUPO, como no WhatsApp: QUEM está ("Ana,
   * Bia, Caio, Você") — e não só quantos. É também a pista de que o topo é
   * tocável: dali se abre "Dados do grupo".
   */
  const resumoDoGrupo = (() => {
    if (conversa.tipo !== 'grupo') return '';
    if (conversa.euSaiEm) return 'Você não participa mais · toque para ver os dados';
    const outros = bancoDados
      .obterColaboradores()
      .filter((c) => c.id !== colaboradorAtual.id && conversa.participantesIds.includes(c.id))
      .map((c) => c.nome.split(' ')[0])
      .sort((a, b) => a.localeCompare(b));
    return outros.length ? `${outros.join(', ')}, Você` : 'Só você · toque para adicionar pessoas';
  })();

  /**
   * CTRL+V MANDA O PRINT.
   *
   * Tirar print e colar é como se manda uma tela de sistema, um pedido ou um
   * código de peça no computador. Sem isto era preciso salvar o arquivo,
   * achar a pasta e anexar — três passos para o que devia ser um atalho.
   *
   * O ouvinte fica na JANELA, não no campo de texto: quem acaba de apertar
   * PrintScreen não clicou em lugar nenhum, e exigir foco no campo faria o
   * Ctrl+V parecer quebrado metade das vezes.
   *
   * Colar texto continua sendo colar texto: só imagem é interceptada, e só
   * quando não se está digitando dentro de outro campo.
   */
  useEffect(() => {
    if (!podePublicar) return;

    const aoColar = (evento: ClipboardEvent) => {
      const itens = evento.clipboardData?.items;
      if (!itens) return;

      // Colar dentro de outro campo de texto é do campo, não da conversa
      const alvo = evento.target as HTMLElement | null;
      const etiqueta = alvo?.tagName;
      const digitandoEmOutroLugar =
        (etiqueta === 'INPUT' && alvo?.id !== 'campo-mensagem-texto') ||
        etiqueta === 'TEXTAREA' ||
        alvo?.isContentEditable === true;
      if (digitandoEmOutroLugar) return;

      const daImagem = Array.from(itens).find((i) => i.type.startsWith('image/'));
      if (!daImagem) return;

      const arquivo = daImagem.getAsFile();
      if (!arquivo) return;

      // Só agora: até aqui podia ser texto, e texto colado é do campo
      evento.preventDefault();

      void enviarComoImagem(arquivo).then((foi) => {
        if (!foi) exibirToast('Não foi possível ler a imagem colada.');
      });
    };

    window.addEventListener('paste', aoColar);
    return () => window.removeEventListener('paste', aoColar);
  }, [podePublicar, conversa.id]);

  // Funções de Seleção e Encaminhamento de Mensagens
  const alternarSelecaoMensagem = (msgId: string) => {
    setMensagensSelecionadasIds((prev) => {
      if (prev.includes(msgId)) {
        const novo = prev.filter((id) => id !== msgId);
        if (novo.length === 0) setModoSelecao(false);
        return novo;
      } else {
        return [...prev, msgId];
      }
    });
  };

  const cancelarSelecao = () => {
    setMensagensSelecionadasIds([]);
    setModoSelecao(false);
  };

  const abrirModalEncaminhar = (ids: string[]) => {
    setMensagensParaEncaminhar(ids);
    setModalEncaminharAberto(true);
  };

  const copiarMensagensSelecionadas = () => {
    const selecionadas = mensagens.filter((m) => mensagensSelecionadasIds.includes(m.id));
    const textos = selecionadas
      .map((m) => {
        if (m.tipo === 'texto') return m.texto;
        if (m.tipo === 'arquivo') return `[Arquivo: ${m.arquivoNome}]`;
        if (m.tipo === 'imagem') return `[Foto${m.legenda ? `: ${m.legenda}` : ''}]`;
        if (m.tipo === 'recado_voz') return '[Áudio]';
        return '';
      })
      .filter(Boolean)
      .join('\n\n');

    if (textos) {
      navigator.clipboard.writeText(textos).then(() => {
        setToastFeedback('Mensagem(ns) copiada(s) para a área de transferência');
        setTimeout(() => setToastFeedback(null), 3000);
      }).catch(() => {});
    }
  };

  const lidarSucessoEncaminhamento = (total: number, destinoNome: string) => {
    cancelarSelecao();
    setToastFeedback(`Encaminhada com sucesso para ${destinoNome}`);
    setTimeout(() => setToastFeedback(null), 3500);
  };

  return (
    <div
      id="tela-conversa-ativa"
      className="relative flex flex-col w-full h-[100dvh] bg-[var(--c-canvas)] overflow-hidden"
      onDragEnter={aoEntrarArrastando}
      onDragOver={aoPassarArrastando}
      onDragLeave={aoSairArrastando}
      onDrop={aoSoltarArquivos}
    >
      {/* O arquivo arrastado sobre a conversa: solte e ele vai para ela */}
      {arrastandoArquivo && (
        <div
          id="area-soltar-arquivos"
          className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-[var(--c-acento)] bg-[var(--c-canvas)]/90 backdrop-blur-sm text-center animate-in fade-in"
        >
          <div className="w-16 h-16 rounded-full bg-[var(--c-acento)] text-white flex items-center justify-center shadow-lg">
            <UploadCloud className="w-8 h-8" />
          </div>
          <div>
            <p className="text-base font-bold text-[var(--c-texto)]">Solte para enviar</p>
            <p className="text-sm text-[var(--c-texto-3)]">
              para {conversa.nome}
            </p>
          </div>
        </div>
      )}

      {/* 1. Cabeçalho: alterna entre a barra normal e a barra de seleção */}
      {mensagensSelecionadasIds.length > 0 ? (
        <header
          id="cabecalho-selecao-mensagens"
          className="w-full bg-[var(--c-superficie)] border-b border-[var(--c-borda)] px-3 py-2 flex items-center justify-between gap-2 z-20 min-h-[58px] animate-in fade-in"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              id="botao-cancelar-selecao"
              onClick={cancelarSelecao}
              className="w-9 h-9 flex items-center justify-center text-[var(--c-texto)] rounded-full hover:bg-[var(--c-superficie-2)] active:bg-[var(--c-superficie-2)]"
              title="Cancelar seleção"
            >
              <X className="w-5 h-5" />
            </button>
            <span className="font-semibold text-sm text-[var(--c-texto)]">
              {mensagensSelecionadasIds.length} selecionada(s)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="botao-copiar-selecionadas"
              onClick={copiarMensagensSelecionadas}
              className="w-9 h-9 flex items-center justify-center text-[var(--c-texto-2)] hover:text-[var(--c-texto)] rounded-full hover:bg-[var(--c-superficie-2)] transition-colors"
              title="Copiar texto das mensagens selecionadas"
            >
              <Copy className="w-4 h-4" />
            </button>

            <button
              type="button"
              id="botao-encaminhar-selecionadas"
              onClick={() => abrirModalEncaminhar(mensagensSelecionadasIds)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-semibold flex items-center gap-1.5 shadow-xs hover:brightness-105 active:scale-95 transition-all"
              title="Encaminhar mensagens selecionadas para outros colaboradores"
            >
              <Forward className="w-3.5 h-3.5" />
              <span>Encaminhar</span>
            </button>
          </div>
        </header>
      ) : (
        <header className="w-full bg-[var(--c-superficie)] border-b border-[var(--c-borda)] px-3 py-2 flex items-center justify-between gap-2 z-20 min-h-[58px]">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              id="botao-voltar-conversa"
              onClick={aoVoltar}
              className={`${voltarSoNoCelular ? 'md:hidden ' : ''}w-9 h-9 flex items-center justify-center text-[var(--c-texto)] rounded-full hover:bg-[var(--c-superficie-2)] active:bg-[var(--c-superficie-2)] -ml-1 flex-shrink-0`}
              aria-label="Voltar"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            {/* Foto clicável para abrir detalhes. Em grupo não há presença. */}
            <FotoPresenca
              foto={conversa.foto || colegaDestinatario?.foto}
              nome={conversa.nome}
              presenca={colegaDestinatario?.presenca}
              conversaId={conversa.id}
              tamanho="w-10 h-10"
              aoClicar={() => setModalDetalhesAberto(true)}
              titulo="Ver detalhes"
            />

            {/* Nome em destaque e cargo · loja em cinza pequeno - Clicável */}
            <div
              onClick={() => setModalDetalhesAberto(true)}
              className="min-w-0 flex-1 cursor-pointer hover:opacity-90 transition-opacity"
            >
              <h1 className="text-base font-semibold text-[var(--c-texto)] truncate leading-tight">
                {conversa.nome}
              </h1>
              <p className="text-xs text-[var(--c-texto-3)] truncate leading-tight">
                {conversa.tipo === 'individual' && colegaDestinatario ? (
                  `${colegaDestinatario.cargo} · ${colegaDestinatario.loja}`
                ) : conversa.tipo === 'grupo' ? (
                  conversa.ehSistemaPadrao ? 'Grupo da rede · toque para ver quem está' : resumoDoGrupo
                ) : (
                  'Malachias Autopeças'
                )}
              </p>
            </div>
          </div>

          {/*
            AÇÕES DA DIREITA: só a lupa.

            Havia um menu ⋮ com "Ver perfil" e "Buscar na conversa" — os
            dois já estavam à vista: o perfil abre tocando no nome, e a
            busca é esta lupa. O Elias pediu para tirar; um menu que só
            repete o que está na tela ensina a pessoa a procurar em dois
            lugares.
          */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {/* Lupa de busca */}
            <button
              type="button"
              id="botao-abrir-busca-chat"
              onClick={() => {
                setBuscaAberta(!buscaAberta);
                if (buscaAberta) setTermoBusca('');
              }}
              className={`w-9 h-9 flex items-center justify-center rounded-full transition-colors ${
                buscaAberta
                  ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                  : 'text-[var(--c-texto-2)] hover:bg-[var(--c-superficie-2)]'
              }`}
              title="Buscar mensagens nesta conversa"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </header>
      )}

      {/* Barra de Busca de Mensagens Interna */}
      {buscaAberta && (
        <div className="bg-[var(--c-superficie-2)] p-2 px-3 border-b border-[var(--c-borda)] flex items-center gap-2 animate-in slide-in-from-top duration-150 z-10">
          <Search className="w-4 h-4 text-[var(--c-texto-3)] flex-shrink-0" />
          <input
            type="text"
            id="campo-busca-conversa-texto"
            value={termoBusca}
            onChange={(e) => setTermoBusca(e.target.value)}
            placeholder="Buscar por peça, código ou mensagem..."
            className="flex-1 bg-transparent text-xs text-[var(--c-texto)] outline-none"
            autoFocus
          />
          {termoBusca && (
            <span className="text-[11px] text-[var(--c-texto-3)] tabular-nums">
              {mensagensExibidas.length === 0
                ? 'Nenhuma'
                : `${mensagensExibidas.length} ${mensagensExibidas.length === 1 ? 'resultado' : 'resultados'}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setBuscaAberta(false);
              setTermoBusca('');
            }}
            className="p-1 text-[var(--c-texto-3)] hover:text-[var(--c-texto)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 2. Área de Mensagens (balões) */}
      {/*
        A faixa da mensagem fixada.

        Fica FORA da rolagem, colada no alto: uma mensagem fixada que rolasse
        junto com o resto some na primeira tela de conversa, e aí não fixa
        nada. Mostra a mais recente e diz quantas outras existem.
      */}
      {mensagensFixadas.length > 0 && (
        <div className="flex-shrink-0 px-3 py-2 bg-[var(--c-acento)]/8 border-b border-[var(--c-acento)]/25 flex items-start gap-2">
          <Pin className="w-3.5 h-3.5 text-[var(--c-acento)] flex-shrink-0 mt-0.5" />

          <button
            type="button"
            onClick={() => irParaMensagem(mensagensFixadas[0].id)}
            className="flex-1 min-w-0 text-left"
            title="Ir até a mensagem"
          >
            <span className="text-[10px] font-bold text-[var(--c-acento)] uppercase tracking-wider block">
              Fixada
              {mensagensFixadas.length > 1 && ` · e mais ${mensagensFixadas.length - 1}`}
              {(() => {
                // Quem fixou, para o grupo saber a quem pedir para tirar
                const quem = mensagensFixadas[0].fixadaPorId
                  ? bancoDados.obterColaboradorPorId(mensagensFixadas[0].fixadaPorId)
                  : null;
                return quem ? ` · por ${quem.nome}` : '';
              })()}
            </span>
            <span className="text-xs text-[var(--c-texto)] block truncate">
              {montarPreviaDaMensagem(mensagensFixadas[0])}
            </span>
          </button>

          {bancoDados.podeFixarMensagem(mensagensFixadas[0]) && (
            <button
              type="button"
              onClick={async () => {
                const res = await bancoDados.alternarFixarMensagem(mensagensFixadas[0].id);
                if (!res.sucesso) exibirToast(res.erro || 'Não foi possível desafixar.');
              }}
              className="p-1 rounded-lg text-[var(--c-texto-3)] hover:text-red-600 flex-shrink-0"
              title="Desafixar"
              aria-label="Desafixar"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div
        ref={refLista}
        /**
         * `overflow-x-hidden` é a garantia final do "sempre alinhado".
         *
         * O conserto de verdade está nos `min-w-0` acima. Isto aqui existe
         * para o dia em que alguém acrescentar um conteúdo novo ao balão e
         * esquecer: em vez de a conversa inteira ganhar barra de rolagem
         * horizontal, só aquele conteúdo fica cortado.
         */
        className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden p-4 space-y-3"
        onScroll={(e) => {
          /**
           * Quem subiu para ler o passado não pode ser arrancado de lá pela
           * próxima mensagem. A folga de 80px é para o caso comum de estar
           * "quase" no fim — ali ainda vale acompanhar.
           */
          const el = e.currentTarget;
          grudadoNoFim.current =
            el.scrollHeight - el.scrollTop - el.clientHeight <= 80;

          /*
            A ROLAGEM NÃO FECHA O MENU DA MENSAGEM (Elias, 03/10/2026: "o
            duplo clique para fixar ou excluir continua").

            Com o menu aberto, a camada por baixo dele cobre a tela: o dedo
            nunca rola esta lista. Toda rolagem que chegava aqui era da
            TELA — a mensagem nova levando ao fim, e sobretudo o teclado
            fechando ao tocar nos três pontinhos: a lista cresce, o
            navegador acerta a posição e dispara a rolagem. O menu abria e
            fechava no mesmo toque. Quem fecha agora é a camada, ao toque ou
            ao arrastar (CamadaDoMenu).
          */
        }}
      >
        {/*
          CONVERSA CURTA FICA EMBAIXO, junto do campo de escrever — como no
          WhatsApp. Ela começava no alto, com a tela vazia entre a última
          mensagem e o teclado (S10, 02/10/2026). O calço com `mt-auto`
          absorve a sobra; `justify-end` no contêiner rolável impediria de
          rolar até o começo de uma conversa longa.
        */}
        <div className="mt-auto" aria-hidden />
        {mensagensExibidas.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-[var(--c-texto-3)] text-sm">
            {termoBusca ? 'Nenhuma mensagem encontrada.' : 'Nenhuma mensagem ainda.'}
          </div>
        ) : (
          comSeparadoresDeDia(mensagensExibidas, (msg, indiceDaMensagem) => {
            /*
              O REGISTRO DO GRUPO ("Ana adicionou Bia", "Caio saiu") não é
              balão de ninguém: uma linha centralizada, como no WhatsApp,
              sem menu, sem reação, sem resposta.
            */
            if (msg.tipo === 'sistema') {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="max-w-[85%] px-3 py-1 rounded-lg bg-[var(--c-superficie-2)] text-[11px] text-[var(--c-texto-2)] text-center">
                    {msg.texto}
                  </span>
                </div>
              );
            }
            const ehMinha = msg.remetenteId === colaboradorAtual.id;
            const remetenteInfo = !ehMinha ? bancoDados.obterColaboradorPorId(msg.remetenteId) : null;

            /*
              APAGADA (mensagem-apagada.sql, 21/10/2026): fica o lugar, como no
              WhatsApp — o balão de quem mandou, em cinza e itálico, com a
              hora. Sem menu, sem reação, sem resposta: não há mais o que ler.
            */
            if (msg.apagadaEm) {
              return (
                <div key={msg.id} id={`mensagem-${msg.id}`} className={`flex flex-col ${ehMinha ? 'items-end' : 'items-start'}`}>
                  {!ehMinha && conversa.tipo === 'grupo' && remetenteInfo && (
                    <span className="text-xs text-[var(--c-texto-3)] mb-1 px-2">
                      {remetenteInfo.nome} · {remetenteInfo.cargo}
                    </span>
                  )}
                  <div
                    className={`flex items-center gap-1.5 max-w-[85%] px-3 py-2 rounded-2xl text-sm italic select-none text-[var(--c-texto-3)] bg-[var(--c-superficie)] border border-[var(--c-borda)] ${
                      ehMinha ? 'rounded-br-xs' : 'rounded-bl-xs'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
                    <span>{ehMinha ? 'Você apagou esta mensagem' : 'Esta mensagem foi apagada'}</span>
                    <span className="ml-1.5 text-[10px] not-italic font-mono">{msg.horaFormatada}</span>
                  </div>
                </div>
              );
            }

            // reacoes é gravado como { emoji: [idsDeQuemReagiu] }; aqui vira lista para exibir
            const reacoes = Object.entries(msg.reacoes || {})
              .filter(([, ids]) => ids.length > 0)
              .map(([emoji, ids]) => ({
                emoji,
                quantidade: ids.length,
                euReagi: ids.includes(colaboradorAtual.id),
              }));
            const estaSelecionada = mensagensSelecionadasIds.includes(msg.id);

            /**
             * Nas últimas mensagens o menu abre para CIMA.
             *
             * Abrindo para baixo, ele passaria do fim da conversa e ficaria
             * fora da tela — e é justamente nas mensagens recentes que as
             * pessoas apagam e encaminham.
             */

            // Fotos anexadas antes desta correção foram gravadas como arquivo.
            // Se o conteúdo é uma imagem, mostra como foto em vez de download.
            const ehFoto =
              msg.tipo === 'imagem' ||
              (msg.tipo === 'arquivo' &&
                (ehDataUrlDeImagem(msg.arquivoUrl) || ehNomeDeImagem(msg.arquivoNome)));
            const urlDaFoto = msg.tipo === 'imagem' ? msg.imagemUrl : msg.arquivoUrl;

            /**
             * BALÃO DE FOTO É QUASE SÓ A FOTO.
             *
             * O balão tinha o mesmo respiro para tudo: 14px nos lados, 10px
             * em cima e embaixo. Num balão de texto isso é o certo; numa
             * foto vira uma moldura grossa em volta da imagem, que foi o que
             * o Elias apontou comparando com o WhatsApp.
             *
             * Aqui a foto encosta na borda — 3px, só o bastante para o canto
             * arredondado do balão aparecer por fora do canto da foto. O
             * respiro volta para a legenda e para a hora, que são texto e
             * precisam dele.
             */
            const balaoDeFoto = ehFoto && !!urlDaFoto;

            /*
              A HORA DIVIDE A ÚLTIMA LINHA DO TEXTO, como no WhatsApp e no
              Teams (Elias, 03/10/2026). Ela tinha uma linha só dela, e "ok"
              virava um balão de duas linhas. No fim do texto vai um espaço
              do tamanho da hora, e a hora fica presa no canto de baixo: se a
              última linha tem lugar, o espaço cabe nela e a hora divide a
              linha; se não tem, o espaço desce sozinho para uma linha nova.
              Só no texto puro — foto, arquivo, áudio e o recado da Central
              têm o que fazer embaixo.
            */
            const horaNaLinha = msg.tipo === 'texto' && editandoId !== msg.id && !msg.publicacaoId && !msg.cotacaoCodigo && !msg.encomendaId;

            return (
              <div
                key={msg.id}
                id={`mensagem-${msg.id}`}
                onClick={modoSelecao ? () => alternarSelecaoMensagem(msg.id) : undefined}
                className={`flex flex-col group relative transition-colors ${
                  ehMinha ? 'items-end' : 'items-start'
                } ${modoSelecao ? 'cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 py-1 px-1 rounded-xl' : ''} ${
                  estaSelecionada ? 'bg-blue-500/10 dark:bg-blue-500/20 py-1 px-1 rounded-xl' : ''
                }`}
              >
                {/* Em GRUPO, acima da mensagem do outro aparece "Nome · Cargo" em cinza pequeno */}
                {!ehMinha && conversa.tipo === 'grupo' && remetenteInfo && (
                  <span className="text-xs text-[var(--c-texto-3)] mb-1 px-2">
                    {remetenteInfo.nome} · {remetenteInfo.cargo}
                  </span>
                )}

                {/* Linha da Mensagem com Checkbox (se em modo seleção) e Ações Rápidas (se hover) */}
                {/*
                  O `min-w-0` aqui e no balão é o que segura o layout.

                  Item de flex não encolhe abaixo do conteúdo dele por
                  padrão (`min-width: auto`). Então uma foto larga fazia o
                  balão ignorar o próprio `max-w`, esticar além da conversa
                  e criar barra de rolagem horizontal na lista inteira —
                  foi o que aconteceu com a foto do cadastro da peça.

                  Com `min-w-0`, o `max-w` do balão volta a valer e a foto
                  se ajusta a ele.

                  E a linha ocupa a LARGURA DA CONVERSA (`w-full`). Sem isso
                  ela tinha só a largura do conteúdo, e o "70%" do balão era
                  70% DELA: a conta era circular, e "OPA AI ME AGRADA"
                  quebrava num balão de 132px com mil livres ao lado (Elias,
                  03/10/2026). A regra de chat: o balão tem a largura do texto
                  e só quebra quando passa do limite, que é uma fração da
                  conversa — a minha mensagem encosta à direita pelo
                  `flex-row-reverse`, a dos outros à esquerda.
                */}
                <div
                  className={`flex items-center gap-2 w-full min-w-0 ${
                    ehMinha ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {/* Checkbox em Modo de Seleção */}
                  {modoSelecao && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        alternarSelecaoMensagem(msg.id);
                      }}
                      className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all flex-shrink-0 ${
                        estaSelecionada
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-[var(--c-borda)] bg-[var(--c-superficie)] text-transparent hover:border-blue-400'
                      }`}
                      aria-label="Selecionar mensagem"
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </button>
                  )}

                  {/*
                    Balão de Mensagem. SEGURAR abre as ações, como no WhatsApp
                    — no celular, segurar selecionava o texto e abria a barra
                    do Android ("Traduzir/Copiar"), que ninguém procura ali
                    (S10, 02/10/2026). Copiar virou ação do menu; no
                    computador o texto continua selecionável com o mouse.
                  */}
                  <div
                    onContextMenu={(e) => {
                      if (modoSelecao || editandoId === msg.id) return;
                      e.preventDefault();
                      abrirMenuDaMensagem(msg, e.currentTarget);
                    }}
                    className={`relative max-w-[85%] sm:max-w-[70%] lg:max-w-[min(70%,42rem)] min-w-0 rounded-2xl text-sm shadow-[var(--s-1)] ${
                      editandoId === msg.id ? '' : 'select-none md:select-text [-webkit-touch-callout:none]'
                    } ${
                      balaoDeFoto ? 'p-[3px]' : 'px-3.5 py-2.5'
                    } ${
                      ehMinha
                        ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] rounded-br-xs'
                        : 'bg-[var(--c-superficie)] text-[var(--c-texto)] border border-[var(--c-borda)] rounded-bl-xs'
                    }`}
                  >
                    {/*
                      A CITAÇÃO DA MENSAGEM RESPONDIDA.

                      Fica DENTRO do balão, no alto, e leva até a original ao
                      ser tocada. Citação que não leva a lugar nenhum obriga
                      a rolar procurando — que é o trabalho que responder
                      deveria poupar.

                      O texto é montado na hora a partir da mensagem
                      original. Copiá-lo junto pareceria mais simples e
                      criaria uma segunda verdade: original editado, e a
                      citação continuaria mostrando o que já não existe.
                    */}
                    {msg.respondendoA && (() => {
                      const citada = mensagens.find((m) => m.id === msg.respondendoA);
                      const autor = citada
                        ? bancoDados.obterColaboradorPorId(citada.remetenteId)
                        : undefined;

                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (citada) irAteMensagem(citada.id);
                          }}
                          disabled={!citada}
                          className={`w-full text-left mb-1.5 pl-2 py-1 border-l-[3px] rounded-r-md text-[11px] leading-snug ${
                            balaoDeFoto ? 'mt-1 mx-1' : ''
                          } ${
                            ehMinha
                              ? 'border-white/60 bg-white/15'
                              : 'border-[var(--c-acento)] bg-[var(--c-acento-suave)]'
                          } ${citada ? 'cursor-pointer' : 'cursor-default opacity-70'}`}
                        >
                          <span
                            className={`block font-bold ${
                              ehMinha ? 'text-white/90' : 'text-[var(--c-acento)]'
                            }`}
                          >
                            {citada
                              ? autor?.nome || 'Colaborador'
                              : 'Mensagem apagada'}
                          </span>
                          <span
                            className={`block truncate ${
                              ehMinha ? 'text-white/75' : 'text-[var(--c-texto-2)]'
                            }`}
                          >
                            {citada
                              ? montarPreviaDaMensagem(citada)
                              : 'A mensagem original não está mais na conversa.'}
                          </span>
                        </button>
                      );
                    })()}

                    {/* Indicador de Mensagem Encaminhada */}
                    {msg.ehEncaminhada && (
                      <div
                        className={`flex items-center gap-1 text-[11px] mb-1 italic select-none font-medium ${
                          balaoDeFoto ? 'px-2 pt-1' : ''
                        } ${ehMinha ? 'text-white/80' : 'text-[var(--c-texto-3)]'}`}
                      >
                        <Forward className="w-3 h-3 flex-shrink-0" />
                        <span>Encaminhada</span>
                      </div>
                    )}

                    {/*
                      A COTAÇÃO RESPONDIDA É UM CARTÃO (Elias, 21/10/2026):
                      o selo diz o que é, o texto traz a peça e o valor (nunca
                      o custo), e o botão abre a cotação já respondida — sem
                      pesquisar de novo nem procurar a peça na aba.
                    */}
                    {msg.cotacaoCodigo && editandoId !== msg.id && (
                      <span
                        className={`mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider ${
                          ehMinha ? 'text-white/80' : 'text-[var(--c-acento)]'
                        }`}
                      >
                        <ShoppingCart className="w-3.5 h-3.5" /> Cotação de peças · {msg.cotacaoCodigo}
                      </span>
                    )}

                    {/* A encomenda (pedidos-compras): o cabeçalho; o Recebi vem embaixo */}
                    {msg.encomendaId && editandoId !== msg.id && <CabecalhoDaEncomenda texto={msg.texto} aviso={msg.avisoEncomenda} ehMinha={ehMinha} />}

                    {/* Tipo: Texto */}
                    {msg.tipo === 'texto' && editandoId !== msg.id && (
                      <p className="whitespace-pre-wrap break-words leading-relaxed text-base sm:text-sm">
                        {msg.texto}
                        {/* O lugar da hora no fim do texto (ver horaNaLinha) */}
                        {horaNaLinha && (
                          <span
                            aria-hidden
                            className="inline-block align-bottom h-3"
                            style={{ width: larguraDaHora(ehMinha, !!msg.editadaEm) }}
                          />
                        )}
                      </p>
                    )}

                    {/*
                      O RECADO DA CENTRAL VEM COM BOTÃO.

                      Sem ele, a mensagem diz "abra a aba Central" e a
                      pessoa tem de sair da conversa, trocar de aba e
                      procurar qual das publicações era. Com dez avisos
                      na semana, isso é procurar — e um recado que
                      obriga a procurar não chega.

                      O botão leva o ID da publicação, então abre ELA, e
                      não a Central inteira.
                    */}
                    {/* O convite (convite.ts): os botões de resposta no próprio chat */}
                    {msg.publicacaoId && (() => {
                      const convite = bancoDados.obterAvisosRede().find((a) => a.id === msg.publicacaoId);
                      return convite && ehConvite(convite) ? (
                        <CartaoDoConvite
                          publicacao={convite}
                          colaboradorAtual={colaboradorAtual}
                          colaboradores={bancoDados.obterColaboradores()}
                          noMeuBalao={ehMinha}
                        />
                      ) : null;
                    })()}

                    {msg.publicacaoId && aoAbrirPublicacao && (
                      <button
                        type="button"
                        onClick={() => aoAbrirPublicacao(msg.publicacaoId!)}
                        className="mt-2 w-full px-3 py-2 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-110 transition-all"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        Abrir publicação
                      </button>
                    )}

                    {/* Só para quem cota, e não no próprio recado: quem não cota não tem a aba Cotar */}
                    {msg.cotacaoCodigo && aoAbrirCotacao && !ehMinha && podeCotar(colaboradorAtual) && (
                      <button
                        type="button"
                        onClick={() => aoAbrirCotacao(msg.cotacaoCodigo!)}
                        className={`mt-2 w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 hover:brightness-110 transition-all ${
                          ehMinha ? 'bg-white/20 text-white' : 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                        }`}
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        Abrir cotação
                      </button>
                    )}

                    {msg.encomendaId && (
                      <RecebimentoNaMensagem
                        ids={msg.encomendaIds ?? [msg.encomendaId]}
                        aviso={msg.avisoEncomenda}
                        texto={msg.texto}
                        ehMinha={ehMinha}
                        eu={colaboradorAtual.id}
                        recadoId={msg.id}
                      />
                    )}

                    {/* Edição acontece no próprio balão, para a pessoa ver o
                        texto no contexto da conversa enquanto reescreve. */}
                    {msg.tipo === 'texto' && editandoId === msg.id && (
                      <div className="flex flex-col gap-2 w-full min-w-0">
                        <textarea
                          id={`campo-edicao-${msg.id}`}
                          value={textoEditado}
                          onChange={(e) => setTextoEditado(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') cancelarEdicao();
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              salvarEdicao(msg.id);
                            }
                          }}
                          rows={Math.min(6, textoEditado.split('\n').length + 1)}
                          autoFocus
                          className={`w-full rounded-lg px-2.5 py-2 text-sm resize-none outline-none border ${
                            ehMinha
                              ? 'bg-white/15 border-white/30 text-[var(--c-sobre-acento)] placeholder-white/50'
                              : 'bg-[var(--c-canvas)] border-[var(--c-borda)] text-[var(--c-texto)]'
                          }`}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={cancelarEdicao}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                              ehMinha
                                ? 'text-white/80 hover:text-white hover:bg-white/15'
                                : 'text-[var(--c-texto-3)] hover:text-[var(--c-texto)] hover:bg-[var(--c-superficie-2)]'
                            }`}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            id={`botao-salvar-edicao-${msg.id}`}
                            onClick={() => salvarEdicao(msg.id)}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all active:scale-95 ${
                              ehMinha
                                ? 'bg-white text-[var(--c-acento)]'
                                : 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                            }`}
                          >
                            Salvar
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Tipo: Recado de Voz */}
                    {msg.tipo === 'recado_voz' && (
                      <div className="flex items-center gap-3 w-[220px] max-w-full py-1">
                        <button
                          type="button"
                          id={`botao-play-recado-${msg.id}`}
                          onClick={() => alternarReproducaoAudio(msg)}
                          className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                            ehMinha
                              ? 'bg-white/20 text-[var(--c-sobre-acento)] hover:bg-white/30'
                              : 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                          }`}
                          aria-label="Reproduzir recado de voz"
                        >
                          {audioTocandoId === msg.id ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs mb-1">
                            <span className="font-medium flex items-center gap-1 min-w-0">
                              <Volume2 className="w-3.5 h-3.5 flex-shrink-0" />
                              <span className="truncate">Recado de voz</span>
                            </span>
                            {/* Antes era montado como `0:0${segundos}`, que virava
                                "0:015" em qualquer recado de 10 segundos ou mais */}
                            <span className="font-mono tabular-nums flex-shrink-0">
                              {formatarSegundos(
                                audioTocandoId === msg.id && tempoAudioAtual[msg.id] !== undefined
                                  ? tempoAudioAtual[msg.id]
                                  : msg.audioDuracao || 0
                              )}
                            </span>
                          </div>

                          {/* Linha de progresso acompanhando a reprodução */}
                          <div
                            className={`h-1.5 rounded-full overflow-hidden ${
                              ehMinha ? 'bg-white/30' : 'bg-[var(--c-superficie-2)]'
                            }`}
                          >
                            <div
                              className={`h-full transition-all duration-200 ${
                                ehMinha ? 'bg-white' : 'bg-[var(--c-acento)]'
                              }`}
                              style={{
                                width: `${
                                  audioTocandoId === msg.id && msg.audioDuracao
                                    ? Math.min(
                                        100,
                                        ((tempoAudioAtual[msg.id] || 0) / msg.audioDuracao) * 100
                                      )
                                    : 0
                                }%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Tipo: Arquivo (documentos; fotos caem no bloco de imagem) */}
                    {msg.tipo === 'arquivo' && !ehFoto && (
                      <div className="flex items-center gap-3 py-1 w-full min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                            ehMinha ? 'bg-white/20' : 'bg-[var(--c-acento-suave)] text-[var(--c-acento)]'
                          }`}
                        >
                          <FileText className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">{msg.arquivoNome}</p>
                          <span className="text-xs opacity-75">{msg.arquivoTamanho}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            lidarDownloadArquivo(msg.arquivoNome || 'documento', msg.arquivoUrl)
                          }
                          className="p-1.5 opacity-80 hover:opacity-100 rounded-lg hover:bg-black/10 transition-colors"
                          title="Baixar arquivo"
                          aria-label="Baixar"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Foto enviada antes do sistema guardar o conteúdo: a
                        imagem não existe, mas continua sendo uma foto — melhor
                        dizer isso do que oferecer um download que não entrega
                        nada. */}
                    {ehFoto && !urlDaFoto && (
                      <div className="flex items-center gap-3 w-[220px] max-w-full py-1">
                        <div
                          className={`w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            ehMinha ? 'bg-white/20' : 'bg-[var(--c-superficie-2)]'
                          }`}
                        >
                          <ImageOff className="w-5 h-5 opacity-70" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {msg.legenda || msg.arquivoNome || 'Foto'}
                          </p>
                          <span
                            className={`text-[11px] leading-snug block ${
                              ehMinha ? 'text-white/75' : 'text-[var(--c-texto-3)]'
                            }`}
                          >
                            Foto indisponível · peça para reenviar
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Tipo: Imagem — foto da câmera ou anexada pelo clipe */}
                    {ehFoto && urlDaFoto && (
                      <div
                        /**
                         * Largura em PORCENTAGEM do balão, não em rem.
                         *
                         * Era `max-w-xs sm:max-w-sm` — 384px a partir do
                         * `sm:`. E `sm:` responde ao tamanho da JANELA, não
                         * ao do balão: numa conversa flutuante de 420px a
                         * foto pedia 384px dentro de um balão de 270px, e o
                         * `min-w-[180px]` ainda impedia o encolhimento.
                         */
                        className="flex flex-col gap-1 w-full max-w-full min-w-0"
                      >
                        <div
                          onClick={() =>
                            setImagemAmpliada({
                              url: urlDaFoto,
                              legenda: msg.legenda,
                            })
                          }
                          className="relative rounded-[13px] overflow-hidden cursor-pointer group/foto max-h-72 bg-black/10"
                          title="Clique para ampliar a foto"
                        >
                          <img
                            src={urlDaFoto}
                            alt={msg.legenda || 'Foto'}
                            className="w-full max-w-full h-auto max-h-72 object-cover transition-transform duration-200 group-hover/foto:scale-[1.02]"
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-0 bg-black/0 group-hover/foto:bg-black/30 transition-colors flex items-center justify-center opacity-0 group-hover/foto:opacity-100">
                            <span className="bg-black/75 text-white text-xs px-2.5 py-1 rounded-full backdrop-blur-xs flex items-center gap-1 font-medium shadow-md">
                              <ZoomIn className="w-3.5 h-3.5" />
                              Ampliar Foto
                            </span>
                          </div>
                        </div>

                        {msg.legenda && (
                          <p
                            className={`text-xs sm:text-sm font-medium px-2 pt-0.5 leading-snug break-words ${
                              ehMinha ? 'text-white' : 'text-[var(--c-texto)]'
                            }`}
                          >
                            {msg.legenda}
                          </p>
                        )}
                      </div>
                    )}

                    {/*
                      A LINHA DE BAIXO DO BALÃO É SÓ INFORMAÇÃO: edição, hora
                      e selo de envio. Nada de botão.

                      O botão de reagir ficava aqui, e era o que deformava o
                      balão. O balão tem a largura do maior filho — com
                      "Editada" no meio, esta linha passava a ser mais larga
                      que o próprio texto, o balão esticava e o emoji ficava
                      colado na borda de dentro, com cara de defeito. Foi
                      exatamente o que apareceu em "Essa já chegou ?".

                      Só texto miúdo aqui, e a linha volta a caber embaixo de
                      quase qualquer mensagem. Reagir virou ação, e ação mora
                      no menu — como as outras seis.

                      O `flex-wrap` é a garantia do "sempre": numa janela
                      estreita, com "Editada" e o selo de visto juntos, a
                      linha passa para baixo em vez de transbordar o balão.
                      Transbordar é o que produz a aparência de defeito.
                    */}
                    <div
                      className={`flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 select-none ${
                        horaNaLinha ? 'absolute right-3 bottom-1.5' : 'mt-1'
                      } ${balaoDeFoto ? 'px-2 pb-0.5' : ''}`}
                    >
                      {/* Marca de edição: quem lê precisa saber que o texto
                          mudou depois de enviado. */}
                      {msg.editadaEm && (
                        <span
                          title={`Editada às ${new Date(msg.editadaEm).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`}
                          className={`text-[10px] italic ${
                            ehMinha ? 'text-white/70' : 'text-[var(--c-texto-3)]'
                          }`}
                        >
                          Editada
                        </span>
                      )}

                      <span
                        className={`text-[10px] font-mono ${
                          ehMinha ? 'text-white/80' : 'text-[var(--c-texto-3)]'
                        }`}
                      >
                        {msg.horaFormatada}
                      </span>

                      {/*
                        O SELO DO ENVIO.

                        A mensagem aparece na tela antes de o banco confirmar,
                        para a caixa não ficar parada. O relógio diz que ainda
                        está subindo, e o triângulo diz que não subiu — sem
                        ele, "apareceu" pareceria "enviado", que é pior do
                        que a espera. Se o banco recusar, a mensagem some — e
                        o aviso de erro explica por quê.
                      */}
                      {ehMinha && msg.envio === 'enviando' && (
                        <span className="inline-flex items-center ml-0.5" title="Enviando…">
                          <Clock className="w-3.5 h-3.5 text-white/70 animate-pulse" />
                        </span>
                      )}

                      {/* Confirmação de Visualização (Visto / Lido) */}
                      {ehMinha && !msg.envio && (
                        <span
                          className="inline-flex items-center ml-0.5"
                          title={
                            msg.lida
                              ? `Visualizada${
                                  msg.visualizadaEm
                                    ? ` em ${new Date(msg.visualizadaEm).toLocaleTimeString('pt-BR', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}`
                                    : ''
                                }`
                              : 'Entregue'
                          }
                        >
                          <CheckCheck
                            className={`w-3.5 h-3.5 ${
                              msg.lida
                                ? 'text-sky-300 dark:text-sky-400'
                                : 'text-white/60'
                            }`}
                          />
                        </span>
                      )}
                    </div>

                  </div>

                  {/*
                    AS AÇÕES DA MENSAGEM FICAM ATRÁS DE UM BOTÃO SÓ.

                    Antes o computador mostrava as seis de uma vez — responder,
                    fixar, encaminhar, selecionar, editar, apagar — numa
                    fileira de ícones sem rótulo que aparecia a cada passada
                    de mouse. Seis alvos pequenos e parecidos ao lado de cada
                    balão: a conversa virava painel de controle, e escolher
                    exigia parar para decifrar qual desenho era qual.

                    E havia DOIS menus para o mesmo conjunto: a fileira do
                    computador e este painel, escrito para o celular. Duas
                    listas da mesma coisa é como funções passam a divergir —
                    já aconteceu aqui com setor, ficha e alçada.

                    Agora é um só, com rótulo em texto, nos dois aparelhos. No
                    computador ele aparece ao passar o mouse; no celular fica
                    sempre à mão, porque `group-hover` nunca dispara em toque.
                  */}
                  {!modoSelecao && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (menuMensagem?.msg.id === msg.id) {
                          fecharMenuMensagem();
                          return;
                        }
                        // O canto do botão é a âncora; quem decide de que
                        // lado o menu cabe é o cálculo na hora de desenhar
                        abrirMenuDaMensagem(msg, e.currentTarget);
                      }}
                      className="w-7 h-7 rounded-full bg-[var(--c-superficie)] border border-[var(--c-borda)] text-[var(--c-texto-2)] flex items-center justify-center flex-shrink-0 active:scale-95 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100 transition-all"
                      title="Opções da mensagem"
                      aria-label="Opções da mensagem"
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}

                </div>

                {/* Badges de Reações Exibidas */}
                {reacoes.length > 0 && (
                  <div
                    className={`flex items-center gap-1 mt-1 ${
                      ehMinha ? 'justify-end pr-1' : 'justify-start pl-1'
                    }`}
                  >
                    {reacoes.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => lidarReagirMensagem(msg.id, r.emoji)}
                        title={r.euReagi ? 'Remover sua reação' : 'Reagir'}
                        className={`inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-full shadow-xs hover:scale-105 transition-transform ${
                          r.euReagi
                            ? 'bg-[var(--c-acento-suave)] border border-[var(--c-acento)]'
                            : 'bg-[var(--c-superficie)] border border-[var(--c-borda)]'
                        }`}
                      >
                        <span>{r.emoji}</span>
                        <span className="font-semibold text-[10px] text-[var(--c-texto-2)]">
                          {r.quantidade}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={refFimMensagens} />
      </div>

      {/*
        O MENU DAS AÇÕES — um só, para computador e celular, e FORA da lista.

        Ele morava dentro da lista de mensagens, posicionado em relação ao
        balão. Duas consequências, as duas relatadas por quem usa: perto do
        topo da conversa ele saía CORTADO ao meio pela borda da lista, que
        tem `overflow`; e abrir um menu alto atrapalhava a rolagem.

        Aqui fora, ancorado na janela pelo canto do botão, não há borda que o
        corte. O cálculo abaixo só garante que ele não passe do rodapé nem da
        lateral: se não couber embaixo, abre para cima.

        A rolagem FECHA o menu — a âncora é um ponto da tela, e rolar move o
        botão para longe dela.
      */}
      {menuMensagem && (() => {
        const msg = menuMensagem.msg;

        const itens: React.ReactNode[] = [];

        /**
         * Reagir vem PRIMEIRO e é a ação mais leve das sete: não escreve
         * nada, não move nada, e é a que se usa para dizer "recebi" sem
         * ocupar a conversa com mais uma mensagem.
         *
         * Ela morava no rodapé do balão, e era de lá que vinha a deformação
         * do layout. Aqui dentro não disputa largura com o texto.
         */
        itens.push(
          <ItemDoMenu
            key="reagir"
            icone={<Smile className="w-3.5 h-3.5" />}
            rotulo="Reagir"
            aoClicar={() => {
              const ancora = { msg, x: menuMensagem.x, y: menuMensagem.y };
              fecharMenuMensagem();
              setPainelReacao(ancora);
            }}
          />
        );

        if (podePublicar) {
          itens.push(
            <ItemDoMenu
              key="responder"
              icone={<Reply className="w-3.5 h-3.5" />}
              rotulo="Responder"
              aoClicar={() => responderMensagem(msg)}
            />
          );
        }
        if (bancoDados.podeFixarMensagem(msg)) {
          itens.push(
            <ItemDoMenu
              key="fixar"
              icone={
                msg.fixadaEm ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />
              }
              rotulo={msg.fixadaEm ? 'Desafixar' : 'Fixar para todos'}
              aoClicar={async () => {
                fecharMenuMensagem();
                const res = await bancoDados.alternarFixarMensagem(msg.id);
                if (!res.sucesso) exibirToast(res.erro || 'Não foi possível fixar.');
                else
                  exibirToast(
                    res.fixada ? 'Fixada no alto da conversa, para todos.' : 'Desafixada.'
                  );
              }}
            />
          );
        }
        itens.push(
          <ItemDoMenu
            key="encaminhar"
            icone={<Forward className="w-3.5 h-3.5" />}
            rotulo="Encaminhar"
            aoClicar={() => {
              fecharMenuMensagem();
              abrirModalEncaminhar([msg.id]);
            }}
          />
        );
        /*
          COPIAR. Segurar a mensagem abre este menu (como no WhatsApp), e o
          balão não seleciona mais texto no celular — então copiar mora aqui.
          Antes, a única cópia era a seleção do Android ("Traduzir/Copiar").
        */
        const textoParaCopiar = msg.tipo === 'texto' ? msg.texto : msg.tipo === 'imagem' ? msg.legenda : '';
        if (textoParaCopiar) {
          itens.push(
            <ItemDoMenu
              key="copiar"
              icone={<Copy className="w-3.5 h-3.5" />}
              rotulo="Copiar"
              aoClicar={() => {
                fecharMenuMensagem();
                navigator.clipboard
                  .writeText(textoParaCopiar)
                  .then(() => exibirToast('Mensagem copiada.'))
                  .catch(() => exibirToast('Não foi possível copiar.'));
              }}
            />
          );
        }
        itens.push(
          <ItemDoMenu
            key="selecionar"
            icone={<CheckSquare className="w-3.5 h-3.5" />}
            rotulo="Selecionar"
            aoClicar={() => {
              fecharMenuMensagem();
              setModoSelecao(true);
              setMensagensSelecionadasIds([msg.id]);
            }}
          />
        );
        if (bancoDados.podeEditarMensagem(msg)) {
          itens.push(
            <ItemDoMenu
              key="editar"
              icone={<Pencil className="w-3.5 h-3.5" />}
              rotulo="Editar"
              aoClicar={() => {
                fecharMenuMensagem();
                iniciarEdicao(msg);
              }}
            />
          );
        }
        if (bancoDados.podeExcluirMensagem(msg)) {
          itens.push(
            <ItemDoMenu
              key="apagar"
              icone={<Trash2 className="w-3.5 h-3.5" />}
              rotulo="Apagar"
              perigo
              aoClicar={() => {
                fecharMenuMensagem();
                setMensagemParaExcluir(msg);
              }}
            />
          );
        }

        // Cabe embaixo? Senão abre para cima. E nunca passa da lateral.
        const altura = itens.length * MENU_ALTURA_ITEM + 8;
        const cabeAbaixo = menuMensagem.y + altura + 12 <= window.innerHeight;
        const topo = cabeAbaixo ? menuMensagem.y + 6 : Math.max(8, menuMensagem.y - altura - 40);
        const esquerda = Math.min(
          Math.max(8, menuMensagem.x),
          window.innerWidth - MENU_LARGURA - 8
        );

        return (
          <>
            <CamadaDoMenu aoFechar={fecharMenuMensagem} />
            <div
              id="menu-acoes-mensagem"
              style={{ top: topo, left: esquerda, width: MENU_LARGURA }}
              className="fixed z-[61] py-1 rounded-lg bg-[var(--c-superficie)] border border-[var(--c-borda)] shadow-[var(--s-3)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {itens}
            </div>
          </>
        );
      })()}

      {/*
        O PAINEL DE EMOJI — fora da lista, igual ao menu de ações.

        O seletor antigo era `absolute -top-9` dentro da mensagem: na
        primeira mensagem da conversa ele abria para cima e a borda da lista
        o cortava. Mesmo defeito do menu, mesma correção — e o mesmo cálculo,
        para não haver duas contas de "cabe embaixo?" discordando.
      */}
      {painelReacao && (() => {
        const cabeAbaixo =
          painelReacao.y + PAINEL_EMOJI_ALTURA + 12 <= window.innerHeight;
        const topo = cabeAbaixo
          ? painelReacao.y + 6
          : Math.max(8, painelReacao.y - PAINEL_EMOJI_ALTURA - 40);
        const esquerda = Math.min(
          Math.max(8, painelReacao.x),
          window.innerWidth - PAINEL_EMOJI_LARGURA - 8
        );

        return (
          <>
            <CamadaDoMenu aoFechar={fecharPainelReacao} />
            <div
              id="painel-emoji-reacao"
              style={{ top: topo, left: esquerda, width: PAINEL_EMOJI_LARGURA }}
              className="fixed z-[61] p-2 rounded-xl bg-[var(--c-superficie)] border border-[var(--c-borda)] shadow-[var(--s-3)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="grid grid-cols-8 gap-0.5">
                {EMOJIS_DE_REACAO.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      lidarReagirMensagem(painelReacao.msg.id, emoji);
                      fecharPainelReacao();
                    }}
                    className="h-[30px] text-lg leading-none rounded-md hover:bg-[var(--c-superficie-2)] active:scale-90 transition-transform"
                    title={`Reagir com ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </>
        );
      })()}

      {/*
        3. Rodapé: a cápsula de digitação sobre o fundo da própria conversa,
        sem faixa nem borda em volta — a faixa de 12px de cada lado era
        altura tirada das mensagens.
      */}
      {podePublicar ? (
        <footer className="w-full px-2 pt-1.5 flex flex-col gap-1.5 pb-[max(8px,env(safe-area-inset-bottom))]">
          {/*
            A CITAÇÃO ENQUANTO A RESPOSTA É ESCRITA.

            Fica acima da caixa, e não dentro dela: a caixa é o lugar do que
            se está escrevendo, e misturar as duas coisas faria a citação
            parecer texto a ser apagado.

            O X sai da resposta sem apagar o que já foi digitado — desistir
            de citar não é desistir de escrever.
          */}
          {respondendoId && (() => {
            const citada = mensagens.find((m) => m.id === respondendoId);
            if (!citada) return null;
            const autor = bancoDados.obterColaboradorPorId(citada.remetenteId);

            return (
              <div className="flex items-center gap-2 bg-[var(--c-superficie-2)] border-l-[3px] border-[var(--c-acento)] rounded-r-lg px-2.5 py-1.5">
                <div className="flex-1 min-w-0">
                  <span className="block text-[11px] font-bold text-[var(--c-acento)]">
                    Respondendo {autor?.nome || 'Colaborador'}
                  </span>
                  <span className="block text-xs text-[var(--c-texto-2)] truncate">
                    {montarPreviaDaMensagem(citada)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRespondendoId(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-[var(--c-texto-2)] hover:text-[var(--c-texto)] hover:bg-[var(--c-canvas)] flex-shrink-0"
                  title="Deixar de responder"
                  aria-label="Deixar de responder"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })()}

          {/*
            GRAVANDO, A BARRA INTEIRA VIRA A GRAVAÇÃO.

            Não é enfeite: enquanto o microfone está aberto, câmera, clipe e
            caixa de texto não fazem sentido — e deixá-los ali convida a
            pessoa a tocar num deles no meio da frase. Três coisas à vista:
            quanto tempo já gravou, desistir, e enviar.
          */}
          {gravandoVoz ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={desistirDaGravacao}
                className="w-11 h-11 flex items-center justify-center text-[var(--c-texto-2)] hover:text-red-600 rounded-full hover:bg-[var(--c-superficie-2)] flex-shrink-0 transition-colors"
                title="Descartar o áudio"
                aria-label="Descartar áudio"
              >
                <Trash2 className="w-5 h-5" />
              </button>

              <div className="flex-1 min-w-0 flex items-center gap-2 px-4 py-2.5 rounded-full bg-red-500/10 border border-red-500/25">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                <span className="text-sm font-bold tabular-nums text-[var(--c-texto)]">
                  {formatarSegundos(segundosGravados)}
                </span>
                <span className="text-xs text-[var(--c-texto-3)] truncate">
                  gravando…
                </span>
              </div>

              <button
                type="button"
                id="botao-enviar-audio"
                onClick={enviarGravacao}
                className="w-11 h-11 flex items-center justify-center bg-[var(--c-acento)] text-[var(--c-sobre-acento)] rounded-full flex-shrink-0 hover:brightness-110 active:scale-95 transition-all"
                title="Enviar o áudio"
                aria-label="Enviar áudio"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          ) : (
          /*
            A LINHA DE DIGITAÇÃO, no desenho do WhatsApp — pedido do Elias,
            com o print dele como modelo.

            Uma cápsula só com o texto, o clipe e a câmera DENTRO dela, e
            ao lado um botão redondo na cor do sistema: microfone com a
            caixa vazia, enviar com texto. Eram quatro botões soltos de
            44px lado a lado, que achatavam a caixa de texto justamente
            no celular, onde ela é mais estreita.

            A câmera some enquanto se digita, como lá: o espaço vai para
            o texto, e foto no meio de uma frase é raro.
          */
          <div className="flex items-end gap-1.5">
            <div className="flex-1 min-w-0 flex items-center gap-0.5 bg-[var(--c-superficie)] border border-[var(--c-borda)] focus-within:border-[var(--c-acento)] rounded-[22px] pl-4 pr-1 min-h-[44px] shadow-[var(--s-1)] transition-colors">
            <form
              onSubmit={lidarEnvioTexto}
              autoComplete="off"
              className="flex-1 flex items-center min-w-0"
            >
              <input
                id="campo-mensagem-texto"
                type="text"
                value={textoMensagem}
                onChange={(e) => setTextoMensagem(e.target.value)}
                placeholder="Mensagem"
                /**
                 * O navegador abria uma lista com tudo que já foi digitado
                 * aqui, por cima da conversa. É o histórico de formulário
                 * dele, não uma função nossa — e num campo de conversa não
                 * serve para nada: ninguém quer reenviar a mensagem de
                 * ontem, e a lista tapa justamente o que se está lendo.
                 */
                autoComplete="off"
                className="w-full bg-transparent text-[var(--c-texto)] text-base sm:text-sm py-2.5 outline-none placeholder:text-[var(--c-texto-3)]"
              />
            </form>

            <input
              type="file"
              ref={refInputArquivo}
              onChange={lidarEnvioArquivo}
              className="hidden"
              id="input-anexo-arquivo"
            />
            <button
              type="button"
              id="botao-anexo"
              onClick={() => refInputArquivo.current?.click()}
              className="w-9 h-9 flex items-center justify-center text-[var(--c-texto-3)] hover:text-[var(--c-texto)] rounded-full flex-shrink-0 transition-colors"
              title="Enviar arquivo ou documento"
              aria-label="Enviar arquivo"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            {!textoMensagem.trim() && (
              <button
                type="button"
                id="botao-abrir-camera-chat"
                onClick={() => setModalCameraAberto(true)}
                className="w-9 h-9 flex items-center justify-center text-[var(--c-texto-3)] hover:text-[var(--c-texto)] rounded-full flex-shrink-0 transition-colors"
                title="Tirar foto da peça com a câmera"
                aria-label="Tirar foto com a câmera"
              >
                <Camera className="w-5 h-5" />
              </button>
            )}
            </div>

            {/*
              O MICROFONE SÓ APARECE COM A CAIXA VAZIA.

              Com texto digitado, o lugar é do botão de enviar: dois botões
              disputando o mesmo canto é como se manda um áudio no meio de
              uma frase escrita — e perde as duas coisas.
            */}
            {!textoMensagem.trim() && (
              <button
                type="button"
                id="botao-gravar-audio"
                onClick={comecarAGravar}
                className="w-11 h-11 flex items-center justify-center bg-[var(--c-acento)] text-[var(--c-sobre-acento)] rounded-full flex-shrink-0 shadow-[var(--s-1)] hover:brightness-110 active:scale-95 transition-all"
                title="Gravar um áudio"
                aria-label="Gravar áudio"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}

            {/* Botão de Enviar (visível quando há texto digitado) */}
            {textoMensagem.trim() && (
              <button
                type="button"
                onClick={lidarEnvioTexto}
                id="botao-enviar-mensagem"
                className="w-11 h-11 rounded-full bg-[var(--c-acento)] text-[var(--c-sobre-acento)] flex items-center justify-center flex-shrink-0 shadow-[var(--s-1)] active:scale-95 transition-all"
                aria-label="Enviar mensagem"
              >
                <Send className="w-5 h-5 ml-0.5" />
              </button>
            )}
          </div>
          )}
        </footer>
      ) : conversa.euSaiEm ? (
        /* QUEM SAIU DO GRUPO: lê o que veio antes, e pode apagar o grupo da lista */
        <footer className="w-full bg-[var(--c-superficie)] border-t border-[var(--c-borda)] p-3 flex items-center justify-center gap-3 text-xs text-[var(--c-texto-3)] pb-[max(12px,env(safe-area-inset-bottom))]">
          <span>Você não participa mais deste grupo.</span>
          <button
            type="button"
            id="abrir-detalhes-para-apagar"
            onClick={() => setModalDetalhesAberto(true)}
            className="font-semibold text-red-600 hover:underline"
          >
            Apagar grupo
          </button>
        </footer>
      ) : (
        /* Se não pode publicar (ex: Avisos da Rede para operador), respeita: sem cadeado, sem aviso */
        <footer className="w-full bg-[var(--c-superficie)] border-t border-[var(--c-borda)] p-3 text-center text-xs text-[var(--c-texto-3)] pb-[max(12px,env(safe-area-inset-bottom))]">
          {bancoDados.ehGrupoDePessoas(conversa)
            ? 'Só os administradores do grupo enviam mensagens.'
            : 'Somente a gestão pode publicar avisos.'}
        </footer>
      )}

      {/* Modal de Detalhes da Conversa / Grupo / Contato */}
      {/* DADOS DO GRUPO: tela cheia sobre a conversa, no padrão do WhatsApp */}
      {modalDetalhesAberto && conversa.tipo === 'grupo' && (
        <DadosDoGrupo
          conversa={conversa}
          colaboradorAtual={colaboradorAtual}
          aoFechar={() => setModalDetalhesAberto(false)}
          aoApagar={() => {
            setModalDetalhesAberto(false);
            aoVoltar();
          }}
          aoConversarCom={aoConversarCom}
        />
      )}

      {modalDetalhesAberto && conversa.tipo !== 'grupo' && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in"
          onClick={() => setModalDetalhesAberto(false)}
        >
          <div
            className="bg-[var(--c-superficie)] w-full max-w-md rounded-2xl border border-[var(--c-borda)] shadow-xl overflow-hidden animate-in zoom-in-95 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Topo do Modal */}
            <div className="relative bg-gradient-to-r from-blue-700 to-indigo-800 p-6 text-white flex flex-col items-center text-center flex-shrink-0">
              <button
                type="button"
                onClick={() => setModalDetalhesAberto(false)}
                className="absolute right-4 top-4 p-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-20 h-20 rounded-full border-4 border-white overflow-hidden shadow-lg mb-3 bg-white/10 flex items-center justify-center">
                <Avatar foto={conversa.foto || colegaDestinatario?.foto} nome={conversa.nome} id={conversa.id} letra="text-2xl" />
              </div>

              <h3 className="text-lg font-bold">{conversa.nome}</h3>
              <p className="text-xs text-blue-200">
                {colegaDestinatario
                  ? `${colegaDestinatario.cargo} · Loja ${colegaDestinatario.loja}`
                  : 'Malachias Autopeças'}
              </p>
            </div>

            {/* Conteúdo do Modal */}
            <div className="p-5 flex-1 overflow-y-auto flex flex-col gap-4 text-xs sm:text-sm">
              {conversa.tipo === 'individual' && colegaDestinatario ? (
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)]">
                      <span className="text-[11px] text-[var(--c-texto-3)] block font-medium">
                        Loja / Unidade
                      </span>
                      <strong className="text-[var(--c-texto)]">{colegaDestinatario.loja}</strong>
                    </div>
                    <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)]">
                      <span className="text-[11px] text-[var(--c-texto-3)] block font-medium">
                        Setor
                      </span>
                      <strong className="text-[var(--c-texto)]">{colegaDestinatario.setor}</strong>
                    </div>
                    <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)]">
                      <span className="text-[11px] text-[var(--c-texto-3)] block font-medium">
                        Ramal Telefônico
                      </span>
                      <strong className="text-blue-600 dark:text-blue-400 font-mono">
                        {colegaDestinatario.ramal || 'Sem ramal'}
                      </strong>
                    </div>
                    <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)]">
                      <span className="text-[11px] text-[var(--c-texto-3)] block font-medium">
                        Presença Agora
                      </span>
                      <strong className="capitalize text-[var(--c-texto)]">
                        {colegaDestinatario.presenca}
                      </strong>
                    </div>
                  </div>

                  <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] text-xs">
                    Visto por último: {colegaDestinatario.vistoPorUltimo}
                  </div>
                </div>
              ) : null}

              {conversa.tipo === 'individual' && (
                <button
                  type="button"
                  onClick={() => setModalDetalhesAberto(false)}
                  className="w-full py-2.5 rounded-xl bg-[var(--c-superficie-2)] hover:bg-[var(--c-borda)] font-semibold text-xs text-[var(--c-texto)] transition-colors mt-2"
                >
                  Fechar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal da Câmera ao Vivo para Tirar Foto */}
      <ModalCamera
        aberto={modalCameraAberto}
        aoFechar={() => setModalCameraAberto(false)}
        aoConfirmarFoto={lidarConfirmarFoto}
      />

      {/* Modal Visualizador / Lightbox de Imagem Ampliada */}
      <ModalVisualizadorImagem
        imagemUrl={imagemAmpliada?.url || null}
        legenda={imagemAmpliada?.legenda}
        aoFechar={() => setImagemAmpliada(null)}
      />

      {/* Modal de Encaminhamento de Mensagens */}
      <ModalEncaminharMensagem
        aberto={modalEncaminharAberto}
        mensagensIds={mensagensParaEncaminhar}
        aoFechar={() => setModalEncaminharAberto(false)}
        aoSucesso={lidarSucessoEncaminhamento}
      />

      {/* Confirmação de exclusão de mensagem */}
      {mensagemParaExcluir && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setMensagemParaExcluir(null)}
        >
          <div
            className="bg-[var(--c-superficie)] w-full max-w-sm rounded-2xl border border-[var(--c-borda)] shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 flex flex-col items-center text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-600 border border-red-500/20 flex items-center justify-center">
                <Trash2 className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-[var(--c-texto)]">Apagar mensagem?</h3>
              <p className="text-xs text-[var(--c-texto-3)] leading-relaxed">
                {mensagemParaExcluir.remetenteId === colaboradorAtual.id
                  ? 'A mensagem sai da conversa para todos os participantes e não pode ser recuperada.'
                  : 'Você está apagando a mensagem de outro colaborador. A ação fica registrada na auditoria.'}
              </p>
            </div>

            <div className="p-4 pt-0 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMensagemParaExcluir(null)}
                className="py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-borda-forte)] transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="botao-confirmar-exclusao-mensagem"
                onClick={async () => {
                  const res = await bancoDados.excluirMensagem(mensagemParaExcluir.id);
                  setMensagemParaExcluir(null);
                  exibirToast(res.sucesso ? 'Mensagem apagada.' : res.erro || 'Falha ao apagar.');
                }}
                className="py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold active:scale-[0.99] transition-all"
              >
                Apagar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast de Feedback Notificando Ação Realizada */}
      {toastFeedback && (
        <div
          id="toast-feedback-chat"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[var(--c-superficie)] text-[var(--c-texto)] border border-[var(--c-borda)] shadow-xl px-4 py-2.5 rounded-full text-xs font-medium flex items-center gap-2 animate-in slide-in-from-bottom-3 fade-in duration-200"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>{toastFeedback}</span>
        </div>
      )}
    </div>
  );
};
