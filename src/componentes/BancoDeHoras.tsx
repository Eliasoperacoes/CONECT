/**
 * Banco de Horas — seção do painel de RH / Malachias Autopeças
 *
 * Renderizada como uma aba dentro do painel de RH, junto de Visão & Lojas,
 * Quadro de Equipe e Avisos. Reúne o espelho de ponto por colaborador, saldo
 * do período e acumulado, correção de marcações com justificativa e os QRs de
 * ponto de cada loja, prontos para imprimir e afixar.
 *
 * Acesso: setor RH e Administrador (nível 4).
 */

import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { useVoltar } from '../servicos/voltar';
import {
  X,
  Users,
  CalendarRange,
  QrCode,
  Download,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  Pencil,
  Trash2,
  Printer,
  TrendingUp,
  TrendingDown,
  Clock,
  Building2,
  MapPin,
  ArrowRight,
  UserCog,
  Loader2,
  FileSpreadsheet,
} from 'lucide-react';
import { exportarSaldos } from '../servicos/planilhaDeSaldos';
import {
  Colaborador,
  JornadaDia,
  Loja,
  ResumoPontoColaborador,
  TipoMarcacao,
  ORDEM_MARCACOES,
  ROTULO_MARCACAO,
  turnoDe,
  minutosDeDiaUtilDe,
  compensacaoDoSabadoDe,
  INFORMACOES_LOJAS,
  ehMarcacaoCorrigida,
  ehMarcacaoPreenchida,
  cuidaDePessoas,
  preenchePeloTurno,
} from '../tipos';
import { ArquivoFonteDeDados } from './ArquivoFonteDeDados';
import { bancoDados, obterFotoColaborador } from '../servicos/bancoDados';
import { SeletorDeMes, periodoDoMesNaLista } from './SeletorDeMes';
import { useTelaEmbutida } from './TelaEmbutida';
import { CartaoNumero, classeDoBotao, type TomDoNumero } from './PadraoWeb';
import { periodoDosPontosIncompletos } from './PontosIncompletos';
import { EspelhosIncompletos } from './EspelhosIncompletos';
import { mostrarDocumento } from '../servicos/visorDeDocumento';
import { carregarDocumentosDoEspelho } from '../servicos/estabelecimentos';
import { ModalCadastroColaborador } from './ModalCadastroColaborador';
import { FotoPresenca } from './FotoPresenca';
import {
  servicoPonto,
  LOJAS_COM_PONTO,
  dataDeHoje,
  formatarDataBR,
  formatarDiaCurto,
  motivoSemMarcacao,
  linhaDoEspelho,
  totaisDoEspelho,
  linhasDoRodape,
  aceitaMarcacaoNoDia,
  RECUSA_DE_DOMINGO,
  formatarMinutos,
  formatarSaldo,
  primeiroDiaDoMes,
  descreverBatidasQueFaltam,
  EspelhoIncompleto,
  AssinaturaNoEspelho,
} from '../servicos/ponto';
import { assinaturasDoEspelho } from '../servicos/assinatura';
import { periodoDoMes } from '../servicos/meuRH';
import { dataHoraDeBrasilia } from '../servicos/comprovanteDeHolerite';
import { podeUsar } from '../servicos/permissoes';
import { nuvem } from '../servicos/nuvem';
import { usandoNuvem } from '../servicos/supabase';
import { enderecoDoInstalar, montarCartazDoPonto } from '../servicos/cartazDoPonto';

interface PropsBancoDeHoras {
  colaboradorAtual: Colaborador;
  /**
   * Mostra UMA vista só, sem a barra de abas própria.
   *
   * Existe porque esta tela deixou de ser uma aba de topo: ela agora mora
   * dentro de "Gerenciar", numa barra única junto das vistas de equipe. Com
   * a barra própria ali dentro seriam duas barras empilhadas, e a pessoa
   * teria de descobrir qual das duas manda.
   *
   * Sem a prop, a tela continua inteira e com a barra — é assim que ela
   * funciona em qualquer outro lugar que venha a usá-la.
   */
  abaFixa?: 'banco_horas' | 'qrcodes';
  /**
   * O ESPELHO DE UMA PESSOA SÓ, aberto pela busca (FichaRapida, 16/10/2026).
   * Sem passar por lojas e lista: o Elias corrigia dia a dia pela fila de
   * pontos incompletos, e o espelho editável já estava aqui. "Voltar" fecha.
   */
  soDe?: { colaboradorId: string; aoFechar: () => void };
}

type AbaRH = 'banco_horas' | 'qrcodes';

/** Se a pessoa assinou o espelho do mês — e se ele mudou depois. */
const AssinaturaDoMes: React.FC<{ assinada?: AssinaturaNoEspelho }> = ({ assinada }) =>
  !assinada ? (
    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Colaborador ainda não assinou</span>
  ) : assinada.confere ? (
    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
      Assinado pelo colaborador em {dataHoraDeBrasilia(assinada.assinadoEm)}
    </span>
  ) : (
    <span className="text-[11px] font-semibold text-red-600">
      Assinado em {dataHoraDeBrasilia(assinada.assinadoEm)} · alterado depois da assinatura
    </span>
  );

export const BancoDeHoras: React.FC<PropsBancoDeHoras> = ({
  colaboradorAtual,
  abaFixa,
  soDe,
}) => {
  /** No computador: o período numa linha, as ações junto da busca e os números no cartão padrão. */
  const embutida = useTelaEmbutida();
  const [abaAtiva, setAbaAtiva] = useState<AbaRH>('banco_horas');
  const [dataInicio, setDataInicio] = useState(primeiroDiaDoMes());
  const [dataFim, setDataFim] = useState(dataDeHoje());
  const [busca, setBusca] = useState('');
  // Navegação em três níveis: lojas -> equipe da loja -> espelho da pessoa.
  // Com mais de 40 colaboradores, a lista única fica impraticável.
  const [lojaSelecionada, setLojaSelecionada] = useState<Loja | null>(null);
  const [detalheId, setDetalheId] = useState<string | null>(soDe?.colaboradorId ?? null);
  const [colaboradorEmCadastro, setColaboradorEmCadastro] = useState<Colaborador | null>(null);

  // Quem pode abrir o painel de RH também cuida da ficha das pessoas
  const podeEditarCadastros = bancoDados.podeGerenciarPessoas(colaboradorAtual);
  const [versaoDados, setVersaoDados] = useState(0);
  const [toast, setToast] = useState<{ texto: string; erro: boolean } | null>(null);

  /**
   * QUEM ESTÁ COM O ESPELHO INCOMPLETO, no mês passado e no atual —
   * qualquer que seja o mês escolhido na tela. O Elias abriu Espelhos no
   * dia 1º de outubro e não achou ninguém: o mês aberto era outubro, e os
   * dias sem fechar eram de setembro. Conta os dias sem fechar e os dias
   * de trabalho sem batida nenhuma (`buscarEspelhosIncompletos`).
   */
  const [espelhosIncompletos, setEspelhosIncompletos] = useState<EspelhoIncompleto[]>([]);
  useEffect(() => {
    let vivo = true;
    const { inicio, fim } = periodoDosPontosIncompletos(dataDeHoje());
    servicoPonto
      .buscarEspelhosIncompletos(inicio, fim)
      .then((lista) => vivo && setEspelhosIncompletos(lista));
    return () => {
      vivo = false;
    };
  }, [versaoDados]);

  // Ajuste de marcação
  /**
   * A reapuração do período.
   *
   * Quem corrige marcação reapura — é a mesma autoridade, e o serviço
   * confere de novo do lado dele. Aqui a checagem só evita oferecer um
   * botão que vai ser recusado.
   */
  const podeReapurar = podeUsar('banco_horas_rh', colaboradorAtual);
  /** "Preencher dias vazios": só RH e TI (`preenchePeloTurno`), não a permissão acima */
  const podePreencher = preenchePeloTurno(colaboradorAtual);
  const [reapurando, setReapurando] = useState(false);

  const reapurar = async () => {
    if (!detalheId) return;
    setReapurando(true);
    const res = await servicoPonto.reapurarPeriodo(detalheId, dataInicio, dataFim);
    setReapurando(false);

    if (!res.sucesso) {
      exibirToast(res.erro || 'Não foi possível reapurar.', true);
      return;
    }
    exibirToast(
      res.dias === 0
        ? 'Nada mudou: as contas já estavam com a regra de hoje.'
        : `${res.dias} dia(s) reapurado(s).`
    );
  };

  /**
   * O preenchimento do espelho pelo turno.
   *
   * Pede justificativa antes de rodar, como qualquer lançamento manual —
   * isto CRIA registro trabalhista por dedução, e o motivo fica na
   * Auditoria junto de quem mandou.
   */
  const [preenchimento, setPreenchimento] = useState<string | null>(null);
  const [preenchendo, setPreenchendo] = useState(false);

  const preencherEspelho = async () => {
    if (!detalheId || preenchimento === null) return;
    setPreenchendo(true);
    const res = await servicoPonto.preencherEspelhoPeloTurno({
      colaboradorId: detalheId,
      dataInicio,
      dataFim,
      justificativa: preenchimento,
    });
    setPreenchendo(false);

    if (!res.sucesso) {
      exibirToast(res.erro || 'Não foi possível preencher.', true);
      return;
    }
    setPreenchimento(null);
    exibirToast(
      res.dias === 0
        ? 'Nenhum dia vazio para preencher no período.'
        : `${res.dias} dia(s) preenchido(s) com o horário do turno.`
    );
  };

  const [ajuste, setAjuste] = useState<{
    colaboradorId: string;
    data: string;
    tipo: TipoMarcacao;
    hora: string;
    justificativa: string;
  } | null>(null);

  /* O voltar do Android fecha a janela de preencher e a de ajuste */
  useVoltar(preenchimento !== null, () => setPreenchimento(null));
  useVoltar(!!ajuste, () => setAjuste(null));

  const [qrcodes, setQrcodes] = useState<Array<{ loja: Loja; codigo: string; imagem: string }>>([]);
  /** O QR pequeno do rodapé do cartaz, que abre o tutorial de instalação */
  const [qrDoInstalar, setQrDoInstalar] = useState<string | null>(null);

  /**
   * O endereço quando ele só existe nesta máquina.
   *
   * O QR leva o endereço de onde o cartaz foi gerado. Gerado em
   * desenvolvimento, ele aponta para "localhost" — e o erro só apareceria
   * no dia em que a loja tentasse bater ponto, com o papel já na parede.
   */
  const enderecoLocal =
    typeof window !== 'undefined' &&
    /^(localhost|127\.|192\.168\.|10\.)/.test(window.location.hostname)
      ? window.location.origin
      : null;

  useEffect(() => {
    const cancelar = servicoPonto.assinarAlteracoes(() => setVersaoDados((v) => v + 1));
    return () => cancelar();
  }, []);

  /**
   * O APARELHO SÓ GUARDA A JANELA QUE ALGUÉM ESTÁ OLHANDO.
   *
   * O cache de ponto cobre o mês corrente e o anterior por padrão —
   * baixar a rede inteira desde sempre estoura o limite do navegador no
   * terceiro mês de uso, e aí o aparelho do RH deixa de bater ponto.
   * A conta está em `nuvem.ts`.
   *
   * Então quando o RH escolhe outro período, o período é pedido ao
   * banco. Sem isto o espelho de um mês antigo abriria VAZIO — e
   * espelho vazio se lê como "esta pessoa não bateu ponto", que é a
   * pior coisa que um documento de ponto pode dizer por engano.
   *
   * `sucesso` falso quer dizer que o período não coube no aparelho. A
   * tela avisa em vez de mostrar um espelho pela metade.
   */
  const [carregandoPeriodo, setCarregandoPeriodo] = useState(false);

  useEffect(() => {
    if (!usandoNuvem()) return;

    let vivo = true;
    setCarregandoPeriodo(true);

    nuvem
      .sincronizarPonto({ inicio: dataInicio, fim: dataFim })
      .then((coube) => {
        if (!vivo) return;
        setCarregandoPeriodo(false);
        if (coube) return setVersaoDados((v) => v + 1);

        exibirToast(
          'O período escolhido é grande demais para caber neste aparelho. ' +
            'Escolha um intervalo menor para o espelho sair completo.',
          true
        );
      })
      .catch(() => vivo && setCarregandoPeriodo(false));

    return () => {
      vivo = false;
    };
  }, [dataInicio, dataFim]);

  const exibirToast = (texto: string, erro = false) => {
    setToast({ texto, erro });
    setTimeout(() => setToast(null), 3500);
  };

  /**
   * Quem VÊ esta tela é decidido no painel de Permissões, e só lá.
   *
   * Antes havia dois guardiões: a permissão e um `podeAcessarPainelRH`
   * escrito aqui. Ligar a ferramenta para o gerente no painel não adiantava
   * nada — o segundo guardião continuava recusando, sem dizer por quê.
   *
   * O que continua restrito ao RH não é a TELA, são as AÇÕES: corrigir
   * marcação e publicar código de ponto seguem barrados dentro do serviço,
   * que é onde a trava sobrevive a qualquer configuração.
   */
  /**
   * Duas ferramentas distintas moram nesta tela:
   *
   *   banco_horas_rh -> espelho de ponto, saldo, correção de marcação
   *   qr_ponto       -> só o cartaz da loja
   *
   * Separadas porque o gerente precisa do cartaz e NÃO precisa do painel de
   * RH. Enquanto era tudo uma coisa só, dar o cartaz a ele significava dar
   * junto a folha de ponto.
   */
  /**
   * Duas portas para a MESMA tela, e é de propósito.
   *
   *   banco_horas_rh  -> a rede inteira (RH, Diretoria, TI)
   *   espelho_equipe  -> só a equipe de quem abre (líder, gerente)
   *
   * O CONTEÚDO não muda entre as duas: `obterResumoDoPeriodo` já devolve
   * apenas quem a pessoa alcança pela cadeia. Uma tela separada para o
   * líder seria uma segunda cópia do espelho para manter em dia.
   */
  const veBancoDeHoras =
    podeUsar('banco_horas_rh', colaboradorAtual) ||
    podeUsar('espelho_equipe', colaboradorAtual);
  const veQr = podeUsar('qr_ponto', colaboradorAtual);
  const temAcesso = veBancoDeHoras || veQr;

  /** As lojas cujo cartaz esta pessoa cuida. O gerente tem uma; o RH, cinco. */
  const lojasDoQr = servicoPonto.lojasComQrQuePosso(colaboradorAtual);

  /**
   * Quem só tem o cartaz não pode cair na aba do banco de horas, que é a
   * primeira do estado — abriria numa tela que ele não enxerga.
   */
  /**
   * A vista fixa manda quando vem de fora; senão vale a escolha de dentro.
   *
   * A permissão continua por último de propósito: quem não vê banco de
   * horas cai no cartaz, mesmo que alguém peça a vista errada.
   */
  const abaEfetiva: AbaRH = !veBancoDeHoras
    ? 'qrcodes'
    : abaFixa ?? abaAtiva;

  // Gera as imagens dos QRs sempre que a aba é aberta ou um código muda
  useEffect(() => {
    if (!temAcesso || abaEfetiva !== 'qrcodes') return;

    let cancelado = false;
    const gerar = async () => {
      // O código do cartaz é publicado pelo RH e vale para a rede inteira.
      // Quem bate ponto não cria código nenhum no próprio aparelho.
      await servicoPonto.garantirCodigosDasLojas();

      // Só as lojas dela: o gerente não imprime o cartaz de outra unidade
      const gerados = await Promise.all(
        lojasDoQr.map(async (loja) => {
          const conteudo = servicoPonto.montarConteudoQr(loja);
          const registroCodigo = servicoPonto.obterCodigoDaLoja(loja);
          if (!conteudo || !registroCodigo) return null;

          const imagem = await QRCode.toDataURL(conteudo, {
            width: 420,
            margin: 1,
            errorCorrectionLevel: 'M',
            color: { dark: '#0E1216', light: '#FFFFFF' },
          });
          return { loja, codigo: registroCodigo.codigo, imagem };
        })
      );
      const instalar = await QRCode.toDataURL(enderecoDoInstalar(window.location.origin), {
        width: 200,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#0E1216', light: '#FFFFFF' },
      });
      if (!cancelado) {
        setQrcodes(gerados.filter((q): q is NonNullable<typeof q> => !!q));
        setQrDoInstalar(instalar);
      }
    };

    gerar().catch(() => exibirToast('Falha ao gerar os QR Codes.', true));
    return () => {
      cancelado = true;
    };
  }, [abaEfetiva, versaoDados, temAcesso]);

  const resumos: ResumoPontoColaborador[] = useMemo(() => {
    if (!temAcesso) return [];
    return servicoPonto.obterResumoDoPeriodo(dataInicio, dataFim);
  }, [dataInicio, dataFim, versaoDados, temAcesso]);

  /**
   * QUEM JÁ ASSINOU O ESPELHO DO MÊS (05/10/2026). Só existe para o mês
   * fechado e inteiro — é o que a pessoa assina. Vem antes de imprimir:
   * a janela de impressão precisa abrir no toque, sem esperar o banco.
   */
  const mesAssinavel = useMemo(() => {
    const mes = dataInicio.slice(0, 7);
    const inteiro = periodoDoMes(mes);
    return inteiro.inicio === dataInicio && inteiro.fim === dataFim && mes < dataDeHoje().slice(0, 7)
      ? mes
      : null;
  }, [dataInicio, dataFim]);
  const [assinaturasDoMes, setAssinaturasDoMes] = useState<Map<string, AssinaturaNoEspelho>>(new Map());

  useEffect(() => {
    if (!mesAssinavel || resumos.length === 0) {
      setAssinaturasDoMes(new Map());
      return;
    }
    let vivo = true;
    assinaturasDoEspelho(
      resumos.map((r) => r.colaborador.id),
      mesAssinavel,
      resumos
    ).then((mapa) => vivo && setAssinaturasDoMes(mapa));
    return () => {
      vivo = false;
    };
  }, [mesAssinavel, resumos]);

  const termoBusca = busca.trim().toLowerCase();

  /** Busca atravessa as lojas: quem procura um nome não quer navegar até ele. */
  const buscando = termoBusca.length > 0;

  const atendeBusca = (r: ResumoPontoColaborador) =>
    r.colaborador.nome.toLowerCase().includes(termoBusca) ||
    r.colaborador.cargo.toLowerCase().includes(termoBusca) ||
    r.colaborador.setor.toLowerCase().includes(termoBusca);

  /** Totaliza um conjunto de colaboradores para os cartões de indicador. */
  const totalizar = (lista: ResumoPontoColaborador[]) =>
    lista.reduce(
      (acc, r) => ({
        pessoas: acc.pessoas + 1,
        presentesHoje: acc.presentesHoje + (r.registrouHoje ? 1 : 0),
        pendencias: acc.pendencias + r.diasComPendencia,
        saldo: acc.saldo + r.saldoPeriodoMinutos,
      }),
      { pessoas: 0, presentesHoje: 0, pendencias: 0, saldo: 0 }
    );

  /** Uma linha por unidade, com os números consolidados da equipe dela. */
  const unidades = useMemo(() => {
    return INFORMACOES_LOJAS.filter((info) => LOJAS_COM_PONTO.includes(info.nome))
      .map((info) => {
        const equipe = resumos.filter((r) => r.colaborador.loja === info.nome);
        return { info, equipe, ...totalizar(equipe) };
      })
      .filter((u) => u.pessoas > 0);
  }, [resumos]);

  /** Colaboradores sem loja física cadastrada não podem sumir do painel. */
  const semUnidade = useMemo(
    () => resumos.filter((r) => !LOJAS_COM_PONTO.includes(r.colaborador.loja)),
    [resumos]
  );

  /** Lista exibida no nível de equipe: por busca ou pela loja escolhida. */
  const equipeExibida = useMemo(() => {
    if (buscando) return resumos.filter(atendeBusca);
    if (lojaSelecionada === 'Rede') return semUnidade;
    if (lojaSelecionada) return resumos.filter((r) => r.colaborador.loja === lojaSelecionada);
    return [];
  }, [resumos, buscando, termoBusca, lojaSelecionada, semUnidade]);

  const totaisRede = useMemo(() => totalizar(resumos), [resumos]);
  const totaisEquipe = useMemo(() => totalizar(equipeExibida), [equipeExibida]);

  const detalhe = useMemo(
    () => resumos.find((r) => r.colaborador.id === detalheId) || null,
    [resumos, detalheId]
  );

  /**
   * QUEM CORRIGE, PESSOA A PESSOA.
   *
   * Era `podeAcessarPainelRH` — uma resposta só para a tela inteira, que
   * ficou para trás quando o responsável passou a corrigir a marcação da
   * equipe. O serviço e o banco já deixavam; só esta tela continuava
   * barrando, e o líder via o espelho com as células mortas.
   *
   * A pergunta certa é sobre a PESSOA aberta, não sobre a tela: o RH
   * corrige qualquer um, o líder corrige quem responde a ele. É a mesma
   * regra do aprovar jornada, e ela decide célula por célula.
   *
   * Precisa ficar DEPOIS de `detalhe`: é dele que sai a pessoa.
   */
  const podeCorrigirMarcacao = detalhe
    ? servicoPonto.podeAcessarPainelRH(colaboradorAtual) ||
      servicoPonto.podeDecidirSobre(detalhe.colaborador)
    : false;

  /** Em que nível a aba está: lojas, equipe de uma loja ou espelho individual. */
  const nivelVisao: 'unidades' | 'equipe' | 'espelho' = detalhe
    ? 'espelho'
    : buscando || lojaSelecionada
    ? 'equipe'
    : 'unidades';

  // Barreira de acesso
  if (!temAcesso) {
    return (
      <div className="p-10 flex flex-col items-center justify-center text-center gap-3">
        <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center border border-red-500/20">
          <AlertTriangle className="w-7 h-7" />
        </div>
        <h2 className="text-base font-bold text-[var(--c-texto)]">Acesso Restrito</h2>
        <p className="text-xs text-[var(--c-texto-3)] max-w-md leading-relaxed">
          O banco de horas da rede é acessível apenas ao setor de RH e ao Administrador de TI.
        </p>
      </div>
    );
  }

  const baixarCsv = () => {
    // Exporta o que está em tela: a rede toda, a loja aberta ou a busca
    const emTela = nivelVisao === 'unidades' ? resumos : equipeExibida;
    const csv = servicoPonto.gerarCsvDoPeriodo(
      dataInicio,
      dataFim,
      emTela.map((r) => r.colaborador.id)
    );

    const sufixo =
      nivelVisao === 'unidades'
        ? 'rede'
        : buscando
        ? 'busca'
        : String(lojaSelecionada).toLowerCase().replace(/\s+/g, '-');

    // BOM para o Excel abrir os acentos corretamente
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ponto-${sufixo}-${dataInicio}-a-${dataFim}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    exibirToast('Espelho de ponto exportado.');
  };

  /**
   * Os saldos de todos em Excel (Elias, 10/12/2026): nome completo, filial e
   * o saldo total. Sempre a rede inteira — o saldo não depende do período nem
   * da loja aberta.
   */
  const baixarSaldos = () => {
    exportarSaldos(resumos, dataDeHoje())
      .then(() => exibirToast('Saldos de horas exportados.'))
      .catch(() => exibirToast('Não foi possível gerar a planilha de saldos.', true));
  };

  /** CSV de uma pessoa só, usado no espelho individual. */
  const baixarCsvDe = (colaboradorId: string, nome: string) => {
    const csv = servicoPonto.gerarCsvDoPeriodo(dataInicio, dataFim, [colaboradorId]);
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ponto-${nome.toLowerCase().replace(/\s+/g, '-')}-${dataInicio}-a-${dataFim}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    exibirToast(`Espelho de ${nome} exportado.`);
  };

  /**
   * Abre a folha de ponto formatada numa janela e dispara a impressão.
   * `ids` vazio imprime o que está em tela; passando um id, imprime só ele.
   */
  const imprimirEspelho = async (ids?: string[]) => {
    const alvos =
      ids ?? (nivelVisao === 'unidades' ? resumos : equipeExibida).map((r) => r.colaborador.id);

    if (alvos.length === 0) {
      exibirToast('Nenhum colaborador para imprimir.', true);
      return;
    }

    const documentos = await carregarDocumentosDoEspelho(alvos);
    // No celular, o visor (com Voltar); no computador, a janela de impressão
    if (
      !mostrarDocumento(servicoPonto.gerarHtmlEspelho(dataInicio, dataFim, alvos, assinaturasDoMes, documentos), {
        imprimir: true,
      })
    ) {
      exibirToast('Permita as janelas pop-up para imprimir o espelho.', true);
    }
  };

  const regenerarCodigo = async (loja: Loja) => {
    const res = await servicoPonto.regenerarCodigoDaLoja(loja);
    if (res.sucesso) {
      exibirToast(`Novo código gerado para ${loja}. Reimprima o cartaz.`);
    } else {
      exibirToast(res.erro || 'Falha ao gerar novo código.', true);
    }
  };

  const salvarAjuste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ajuste) return;

    const res = await servicoPonto.ajustarMarcacao({
      colaboradorId: ajuste.colaboradorId,
      data: ajuste.data,
      tipo: ajuste.tipo,
      hora: ajuste.hora,
      justificativa: ajuste.justificativa,
    });

    if (res.sucesso) {
      exibirToast('Marcação ajustada e registrada na auditoria.');
      setAjuste(null);
    } else {
      exibirToast(res.erro || 'Falha ao ajustar marcação.', true);
    }
  };

  const removerMarcacao = async (registroId: string) => {
    const motivo = window.prompt('Justifique a remoção desta marcação:');
    if (motivo === null) return;
    const res = await servicoPonto.removerMarcacao(registroId, motivo);
    if (res.sucesso) {
      exibirToast('Marcação removida.');
    } else {
      exibirToast(res.erro || 'Falha ao remover.', true);
    }
  };

  return (
    <div className="w-full flex flex-col text-[var(--c-texto)]">
      {/*
        A barra própria só aparece quando esta tela é dona de si.

        Dentro de "Gerenciar" ela é uma vista entre outras, e a barra de lá
        já escolhe qual. Duas barras empilhadas fariam a pessoa descobrir
        qual das duas manda.
      */}
      <nav
        className={`px-4 sm:px-6 pt-4 gap-1.5 overflow-x-auto ${
          abaFixa ? 'hidden' : 'flex'
        }`}
      >
        {([
          ...(veBancoDeHoras
            ? [{ id: 'banco_horas' as const, rotulo: 'Banco de Horas', icone: Clock }]
            : []),
          ...(veQr
            ? [{ id: 'qrcodes' as const, rotulo: 'QR do Ponto', icone: QrCode }]
            : []),
        ]).map((aba) => (
          <button
            key={aba.id}
            type="button"
            id={`aba-rh-${aba.id}`}
            onClick={() => {
              setAbaAtiva(aba.id);
              setDetalheId(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors border ${
              abaEfetiva === aba.id
                ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] border-[var(--c-acento)] shadow-xs'
                : 'bg-[var(--c-superficie)] text-[var(--c-texto-3)] border-[var(--c-borda)] hover:text-[var(--c-texto-2)]'
            }`}
          >
            <aba.icone className="w-3.5 h-3.5" />
            {aba.rotulo}
          </button>
        ))}
      </nav>

      <div className="px-0 sm:px-2">
        {/* ---------- BANCO DE HORAS ---------- */}
        {abaEfetiva === 'banco_horas' && !detalhe && (
          <div className="p-4 flex flex-col gap-4">
            {/*
              QUEM TEM ESPELHO INCOMPLETO, no alto e fora do período
              escolhido: cada nome abre o espelho da pessoa já no mês do dia
              que não fechou.
            */}
            <EspelhosIncompletos
              espelhos={espelhosIncompletos}
              aoAbrir={(e) => {
                const { inicio, fim } = periodoDoMesNaLista(e.maisRecente.slice(0, 7), dataDeHoje());
                setDataInicio(inicio);
                setDataFim(fim);
                setDetalheId(e.colaborador.id);
              }}
            />

            {/* Período e filtros */}
            <div
              className={
                embutida
                  ? 'rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 shadow-[var(--s-1)] grid gap-3 lg:grid-cols-3 lg:items-end'
                  : 'rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3.5 flex flex-col gap-3'
              }
            >
              <div
                className={`flex items-center gap-2 text-xs font-bold text-[var(--c-texto-3)] uppercase tracking-wider ${
                  embutida ? 'lg:col-span-3' : ''
                }`}
              >
                <CalendarRange className="w-3.5 h-3.5" />
                Período apurado
              </div>

              {/*
                O aviso de que o período está sendo buscado.

                O cache do aparelho cobre uma janela, e trocar a data vai
                ao banco. Sem este sinal, quem muda o mês vê por um
                instante os números do mês anterior e acredita neles —
                num documento de ponto isso é pior do que esperar.
              */}
              {carregandoPeriodo && (
                <p
                  className={`text-[11px] text-[var(--c-texto-3)] mb-1.5 flex items-center gap-1.5 ${
                    embutida ? 'lg:col-span-3' : ''
                  }`}
                >
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Buscando as marcações deste período...
                </p>
              )}

              {/* O mês primeiro: as datas ficam para o período fora do mês cheio */}
              <SeletorDeMes
                id="rh-mes-do-espelho"
                className={embutida ? '' : 'mb-2.5'}
                dataInicio={dataInicio}
                dataFim={dataFim}
                aoEscolher={(inicio, fim) => {
                  setDataInicio(inicio);
                  setDataFim(fim);
                }}
              />

              <div className={`grid grid-cols-2 gap-2.5 ${embutida ? 'lg:col-span-2' : ''}`}>
                <div>
                  <label htmlFor="rh-data-inicio" className="text-[11px] font-semibold text-[var(--c-texto-3)] block mb-1">
                    De
                  </label>
                  <input
                    id="rh-data-inicio"
                    type="date"
                    value={dataInicio}
                    max={dataFim}
                    onChange={(e) => setDataInicio(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  />
                </div>
                <div>
                  <label htmlFor="rh-data-fim" className="text-[11px] font-semibold text-[var(--c-texto-3)] block mb-1">
                    Até
                  </label>
                  <input
                    id="rh-data-fim"
                    type="date"
                    value={dataFim}
                    min={dataInicio}
                    onChange={(e) => setDataFim(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  />
                </div>
              </div>

              {/* No computador, a busca e as duas ações dividem uma linha; no celular, empilham como sempre */}
              <div className={embutida ? 'lg:col-span-3 flex flex-col sm:flex-row gap-2' : 'contents'}>
              {/* A busca atravessa as lojas: quem procura um nome específico
                  não deveria ter que adivinhar em qual unidade a pessoa está. */}
              <div className={embutida ? 'relative flex-1' : 'relative'}>
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--c-texto-3)] pointer-events-none" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar pessoa em toda a rede"
                  className="w-full pl-8 pr-8 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] placeholder-[var(--c-texto-3)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                />
                {buscando && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--c-texto-3)] hover:text-[var(--c-texto)]"
                    aria-label="Limpar busca"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                id="botao-exportar-ponto"
                onClick={baixarCsv}
                className={
                  embutida
                    ? classeDoBotao.secundario
                    : 'w-full py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-acento)] flex items-center justify-center gap-1.5 transition-all'
                }
              >
                <Download className="w-3.5 h-3.5" />
                {nivelVisao === 'unidades'
                  ? 'Exportar espelho da rede em CSV'
                  : buscando
                  ? 'Exportar resultado da busca em CSV'
                  : `Exportar espelho de ${lojaSelecionada} em CSV`}
              </button>

              <button
                type="button"
                id="botao-exportar-saldos"
                onClick={baixarSaldos}
                className={
                  embutida
                    ? classeDoBotao.secundario
                    : 'w-full py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-acento)] flex items-center justify-center gap-1.5 transition-all'
                }
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Saldos de todos em Excel
              </button>

              <button
                type="button"
                id="botao-imprimir-espelho"
                onClick={() => imprimirEspelho()}
                className={
                  embutida
                    ? classeDoBotao.principal
                    : 'w-full py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-acento)] flex items-center justify-center gap-1.5 transition-all'
                }
              >
                <Printer className="w-3.5 h-3.5" />
                {nivelVisao === 'unidades'
                  ? 'Imprimir espelhos da rede'
                  : buscando
                  ? 'Imprimir espelhos do resultado'
                  : `Imprimir espelhos de ${lojaSelecionada}`}
              </button>
              </div>
            </div>

            {/* O AFD do período escolhido acima (Portaria 671): só para quem cuida de pessoas */}
            {cuidaDePessoas(colaboradorAtual) && usandoNuvem() && (
              <ArquivoFonteDeDados inicio={dataInicio} fim={dataFim} />
            )}

            {/* Indicadores: da rede no nível das lojas, da equipe ao entrar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {(() => {
                const t = nivelVisao === 'unidades' ? totaisRede : totaisEquipe;
                return [
                  {
                    rotulo: 'Colaboradores',
                    valor: String(t.pessoas),
                    cor: 'text-[var(--c-texto)]',
                    tom: 'neutro' as TomDoNumero,
                  },
                  {
                    rotulo: 'Bateram hoje',
                    valor: String(t.presentesHoje),
                    cor: 'text-emerald-600',
                    tom: (t.presentesHoje > 0 ? 'ok' : 'neutro') as TomDoNumero,
                  },
                  {
                    rotulo: 'Dias sem fechar',
                    valor: String(t.pendencias),
                    cor: t.pendencias > 0 ? 'text-amber-600' : 'text-[var(--c-texto)]',
                    tom: (t.pendencias > 0 ? 'atencao' : 'neutro') as TomDoNumero,
                  },
                  {
                    rotulo: 'Saldo do período',
                    valor: formatarSaldo(t.saldo),
                    cor: t.saldo >= 0 ? 'text-emerald-600' : 'text-red-600',
                    tom: (t.saldo > 0 ? 'ok' : t.saldo < 0 ? 'erro' : 'neutro') as TomDoNumero,
                  },
                ];
              })().map((ind) =>
                embutida ? (
                  <CartaoNumero key={ind.rotulo} rotulo={ind.rotulo} valor={ind.valor} tom={ind.tom} />
                ) : (
                <div
                  key={ind.rotulo}
                  className="rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3"
                >
                  <span className="text-[10px] font-bold text-[var(--c-texto-3)] uppercase tracking-wider block">
                    {ind.rotulo}
                  </span>
                  <span className={`text-lg font-black tabular-nums ${ind.cor}`}>{ind.valor}</span>
                </div>
                )
              )}
            </div>

            {/* NÍVEL 1: cartões por unidade */}
            {nivelVisao === 'unidades' && (
              <section className="flex flex-col gap-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--c-texto)] flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[var(--c-acento)]" />
                    Banco de horas por unidade
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Escolha a loja para ver a equipe e os espelhos de ponto
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {unidades.map((unidade) => (
                    <button
                      key={unidade.info.nome}
                      type="button"
                      id={`unidade-rh-${unidade.info.nome}`}
                      onClick={() => setLojaSelecionada(unidade.info.nome)}
                      className="text-left bg-[var(--c-superficie)] rounded-xl border border-[var(--c-borda)] p-4 shadow-xs hover:shadow-sm hover:border-[var(--c-acento)] transition-all flex flex-col gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="font-bold text-sm text-[var(--c-texto)] truncate">
                              Loja {unidade.info.nome}
                            </h3>
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold rounded-md uppercase tracking-wider flex-shrink-0 ${
                                unidade.info.tipo === 'Matriz'
                                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              {unidade.info.tipo}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--c-texto-3)] flex items-center gap-1 mt-0.5 truncate">
                            <MapPin className="w-3 h-3 flex-shrink-0" /> {unidade.info.cidade}
                          </p>
                        </div>

                        <span
                          className={`text-sm font-black tabular-nums flex-shrink-0 ${
                            unidade.saldo >= 0 ? 'text-emerald-600' : 'text-red-600'
                          }`}
                          title="Saldo da equipe no período"
                        >
                          {formatarSaldo(unidade.saldo)}
                        </span>
                      </div>

                      <div className="text-xs bg-[var(--c-canvas)] p-2.5 rounded-lg border border-[var(--c-borda)] flex flex-col gap-1">
                        <div className="flex justify-between">
                          <span className="text-[var(--c-texto-3)]">Equipe:</span>
                          <strong className="text-[var(--c-texto)]">
                            {unidade.pessoas} colaboradores
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--c-texto-3)]">Bateram hoje:</span>
                          <span className="font-semibold text-emerald-600">
                            {unidade.presentesHoje} de {unidade.pessoas}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--c-texto-3)]">Dias sem fechar:</span>
                          <span
                            className={
                              unidade.pendencias > 0
                                ? 'font-bold text-amber-600'
                                : 'text-[var(--c-texto-2)]'
                            }
                          >
                            {unidade.pendencias === 0 ? 'Nenhuma' : unidade.pendencias}
                          </span>
                        </div>
                      </div>

                      <span className="px-2.5 py-1.5 rounded-lg bg-[var(--c-acento)] text-[var(--c-sobre-acento)] font-semibold text-xs flex items-center justify-center gap-1">
                        Ver equipe <ArrowRight className="w-3 h-3" />
                      </span>
                    </button>
                  ))}

                  {/* Pessoal sem loja física (operações centrais) */}
                  {semUnidade.length > 0 && (
                    <button
                      type="button"
                      id="unidade-rh-central"
                      onClick={() => setLojaSelecionada('Rede')}
                      className="text-left bg-[var(--c-superficie)] rounded-xl border border-dashed border-[var(--c-borda-forte)] p-4 hover:border-[var(--c-acento)] transition-all flex flex-col gap-3"
                    >
                      <div>
                        <h3 className="font-bold text-sm text-[var(--c-texto)]">
                          Operações Centrais
                        </h3>
                        <p className="text-xs text-[var(--c-texto-3)]">
                          Colaboradores sem loja física cadastrada
                        </p>
                      </div>
                      <div className="text-xs bg-[var(--c-canvas)] p-2.5 rounded-lg border border-[var(--c-borda)] flex justify-between">
                        <span className="text-[var(--c-texto-3)]">Equipe:</span>
                        <strong className="text-[var(--c-texto)]">
                          {semUnidade.length} colaboradores
                        </strong>
                      </div>
                      <span className="px-2.5 py-1.5 rounded-lg bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-[var(--c-texto)] font-semibold text-xs flex items-center justify-center gap-1">
                        Ver equipe <ArrowRight className="w-3 h-3" />
                      </span>
                    </button>
                  )}
                </div>

                {unidades.length === 0 && semUnidade.length === 0 && (
                  <p className="py-10 text-center text-xs text-[var(--c-texto-3)]">
                    Nenhum colaborador ativo cadastrado.
                  </p>
                )}
              </section>
            )}

            {/* NÍVEL 2: equipe da unidade escolhida (ou resultado da busca) */}
            {nivelVisao === 'equipe' && (
              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[var(--c-texto)] truncate">
                      {buscando
                        ? `Resultados para "${busca.trim()}"`
                        : lojaSelecionada === 'Rede'
                        ? 'Operações Centrais'
                        : `Loja ${lojaSelecionada}`}
                    </h2>
                    <p className="text-xs text-[var(--c-texto-3)]">
                      {equipeExibida.length} colaborador
                      {equipeExibida.length === 1 ? '' : 'es'}
                    </p>
                  </div>

                  {!buscando && (
                    <button
                      type="button"
                      onClick={() => setLojaSelecionada(null)}
                      className="flex-shrink-0 text-xs font-bold text-[var(--c-acento)] flex items-center gap-1 hover:underline"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Todas as lojas
                    </button>
                  )}
                </div>

                {equipeExibida.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[var(--c-texto-3)]">
                    Nenhum colaborador encontrado.
                  </p>
                ) : (
                  /* Cartões no mesmo formato do Quadro de Equipe, trocando os
                     dados de contato pelos números do banco de horas. */
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {equipeExibida.map((resumo) => (
                      <div
                        key={resumo.colaborador.id}
                        id={`cartao-rh-${resumo.colaborador.id}`}
                        className="bg-[var(--c-superficie)] rounded-xl border border-[var(--c-borda)] p-4 shadow-xs hover:shadow-sm transition-all flex flex-col gap-3"
                      >
                        {/* Identificação */}
                        <div className="flex items-start gap-3">
                          <FotoPresenca
                            foto={obterFotoColaborador(resumo.colaborador)}
                            nome={resumo.colaborador.nome}
                            presenca={resumo.colaborador.presenca}
                            tamanho="w-12 h-12"
                          />

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h4 className="text-sm font-bold text-[var(--c-texto)] truncate">
                                {resumo.colaborador.nome}
                              </h4>
                              {/* "Bateu hoje" é informação de ponto, não de
                                  presença: fica ao lado do nome, não na foto */}
                              {resumo.registrouHoje && (
                                <span
                                  title="Registrou ponto hoje"
                                  className="flex-shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 border border-emerald-500/30"
                                >
                                  Hoje
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[var(--c-texto-2)] truncate font-medium">
                              {resumo.colaborador.cargo}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="px-1.5 py-0.5 rounded text-[11px] bg-[var(--c-canvas)] text-[var(--c-texto-2)] border border-[var(--c-borda)]">
                                {resumo.colaborador.loja}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[11px] bg-[var(--c-canvas)] text-[var(--c-texto-3)] border border-[var(--c-borda)]">
                                {resumo.colaborador.setor}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Números do banco de horas */}
                        <div className="grid grid-cols-2 gap-2 text-center">
                          <div className="rounded-lg bg-[var(--c-canvas)] border border-[var(--c-borda)] p-2">
                            <span className="text-[10px] font-bold text-[var(--c-texto-3)] uppercase tracking-wider block">
                              Período
                            </span>
                            <span
                              className={`text-base font-black tabular-nums ${
                                resumo.saldoPeriodoMinutos >= 0
                                  ? 'text-emerald-600'
                                  : 'text-red-600'
                              }`}
                            >
                              {formatarSaldo(resumo.saldoPeriodoMinutos)}
                            </span>
                          </div>
                          <div className="rounded-lg bg-[var(--c-canvas)] border border-[var(--c-borda)] p-2">
                            <span className="text-[10px] font-bold text-[var(--c-texto-3)] uppercase tracking-wider block">
                              Acumulado
                            </span>
                            <span
                              className={`text-base font-black tabular-nums ${
                                resumo.saldoAcumuladoMinutos >= 0
                                  ? 'text-emerald-600'
                                  : 'text-red-600'
                              }`}
                            >
                              {formatarSaldo(resumo.saldoAcumuladoMinutos)}
                            </span>
                          </div>
                        </div>

                        {/* Situação do período */}
                        <div className="flex items-center justify-between text-[11px] pt-2 border-t border-[var(--c-borda)]">
                          <span className="text-[var(--c-texto-3)] font-medium">
                            {resumo.diasCompletos} dia
                            {resumo.diasCompletos === 1 ? '' : 's'} completo
                            {resumo.diasCompletos === 1 ? '' : 's'}
                          </span>
                          {resumo.diasComPendencia > 0 ? (
                            <span className="font-bold text-amber-600 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              {resumo.diasComPendencia}{' '}
                              {resumo.diasComPendencia > 1 ? 'dias sem fechar' : 'dia sem fechar'}
                            </span>
                          ) : (
                            <span className="text-emerald-600 font-semibold">Espelho completo</span>
                          )}
                        </div>

                        {/* Ações */}
                        <div
                          className={`grid gap-2 ${podeEditarCadastros ? 'grid-cols-2' : 'grid-cols-1'}`}
                        >
                          <button
                            type="button"
                            id={`botao-espelho-${resumo.colaborador.id}`}
                            onClick={() => setDetalheId(resumo.colaborador.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--c-acento)] hover:brightness-110 text-[var(--c-sobre-acento)] font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                          >
                            <CalendarRange className="w-3.5 h-3.5" />
                            <span>Espelho</span>
                          </button>

                          {podeEditarCadastros && (
                            <button
                              type="button"
                              id={`botao-cadastro-rh-${resumo.colaborador.id}`}
                              onClick={() => setColaboradorEmCadastro(resumo.colaborador)}
                              className="px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-xs"
                            >
                              <UserCog className="w-3.5 h-3.5" />
                              <span>Cadastro</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* ---------- ESPELHO INDIVIDUAL ---------- */}
        {abaEfetiva === 'banco_horas' && detalhe && (
          <div className="p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => (soDe ? soDe.aoFechar() : setDetalheId(null))}
                className="text-xs font-bold text-[var(--c-acento)] flex items-center gap-1 hover:underline"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                {soDe ? 'Fechar' : 'Voltar para a lista'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  id="botao-csv-individual"
                  onClick={() => baixarCsvDe(detalhe.colaborador.id, detalhe.colaborador.nome)}
                  className="py-2 px-3 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-acento)] flex items-center gap-1.5 transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  id="botao-imprimir-espelho-individual"
                  onClick={() => imprimirEspelho([detalhe.colaborador.id])}
                  className="py-2 px-3 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110 active:scale-[0.99] flex items-center gap-1.5 transition-all shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir espelho
                </button>
              </div>
            </div>

            {/* Identificação */}
            <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 flex items-center gap-3">
              <img
                src={obterFotoColaborador(detalhe.colaborador)}
                alt={detalhe.colaborador.nome}
                className="w-14 h-14 rounded-full object-cover border border-[var(--c-borda)] bg-[var(--c-canvas)] flex-shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-black text-[var(--c-texto)] truncate">
                  {detalhe.colaborador.nome}
                </h2>
                <p className="text-xs text-[var(--c-texto-3)] truncate">
                  {detalhe.colaborador.cargo} · {detalhe.colaborador.setor} ·{' '}
                  {detalhe.colaborador.loja}
                </p>
                <p className="text-[11px] text-[var(--c-texto-3)] mt-0.5">
                  {/*
                    O MESMO NÚMERO QUE O ESPELHO USA — agora de verdade.

                    Este comentário já dizia isso, e o código dizia outra
                    coisa: mostrava `minutosDoTurno(turnoDe(...))`, o
                    TURNO, enquanto as linhas embaixo cobravam a FICHA.
                    Para a estagiária de 4h45 na ficha com turno de 5h, o
                    cabeçalho dizia 5h00 e a tabela previa 4h45.

                    Cabeçalho que discorda da tabela embaixo dele é pior
                    do que cabeçalho nenhum. Quem responde é
                    `minutosDeDiaUtilDe`, a mesma função que o espelho
                    consulta.
                  */}
                  {/* Do PERÍODO aberto: até 30/11/2026 o turno tinha os 10 min (FIM_DOS_10_MINUTOS) */}
                  Jornada diária: {formatarMinutos(minutosDeDiaUtilDe(detalhe.colaborador, dataInicio))}
                  {/* Os 10 min do turno integral: a compensação do sábado, e não jornada */}
                  {compensacaoDoSabadoDe(detalhe.colaborador, dataInicio) > 0 &&
                    ` + ${formatarMinutos(compensacaoDoSabadoDe(detalhe.colaborador, dataInicio))} de compensação do sábado`}
                  {' · '}
                  {turnoDe(detalhe.colaborador, dataInicio).nome}
                </p>
              </div>
              <div className="text-right flex-shrink-0">
                {detalhe.saldoAcumuladoMinutos >= 0 ? (
                  <TrendingUp className="w-4 h-4 text-emerald-600 inline" />
                ) : (
                  <TrendingDown className="w-4 h-4 text-red-600 inline" />
                )}
                <span
                  className={`block text-lg font-black tabular-nums ${
                    detalhe.saldoAcumuladoMinutos >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatarSaldo(detalhe.saldoAcumuladoMinutos)}
                </span>
                <span className="text-[10px] text-[var(--c-texto-3)]">acumulado</span>
              </div>
            </div>

            {/*
              O MÊS TAMBÉM AQUI, no espelho da pessoa.

              O seletor só existia no quadro da lista, que some ao abrir
              alguém — e no dia 1º o espelho individual ficava preso a um
              período de um dia. O Elias abriu a Fernanda e não achou como
              ver setembro. É o mesmo período da lista: mudar aqui muda lá.
            */}
            <SeletorDeMes
              id="rh-mes-do-espelho-individual"
              className="sm:max-w-xs"
              dataInicio={dataInicio}
              dataFim={dataFim}
              aoEscolher={(inicio, fim) => {
                setDataInicio(inicio);
                setDataFim(fim);
              }}
            />

            {/*
              O ESPELHO NÃO FECHA INCOMPLETO — pedido do Elias: o
              responsável é avisado para conferir e editar. A regra é a de
              "Pontos incompletos" (`batidasQueFaltam`), e cada dia diz o
              que falta. O dia de trabalho sem batida nenhuma também conta
              (`ehDiaVazio`), mas em número: 28 datas em lista não se leem.
            */}
            {(() => {
              const incompletos = detalhe.jornadas
                .map((j) => ({ data: j.data, faltam: servicoPonto.batidasQueFaltam(detalhe.colaborador, j.data) }))
                .filter((d) => d.faltam.length > 0);
              const semBatida = detalhe.jornadas.filter((j) =>
                servicoPonto.ehDiaVazio(
                  detalhe.colaborador,
                  j.data,
                  servicoPonto.obterMarcacoesDoDia(detalhe.colaborador.id, j.data).length
                )
              ).length;
              const total = incompletos.length + semBatida;
              if (total === 0) return null;
              return (
                <div
                  id="aviso-espelho-incompleto"
                  role="alert"
                  className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex gap-3"
                >
                  <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="min-w-0 flex flex-col gap-1">
                    <span className="text-sm font-bold text-[var(--c-texto)]">
                      Este espelho tem {total} dia{total === 1 ? '' : 's'} incompleto{total === 1 ? '' : 's'}
                    </span>
                    <span className="text-xs text-[var(--c-texto-2)]">
                      Confira e acerte antes de fechar o mês — clique no horário vazio da linha.
                    </span>
                    <ul className="mt-1 flex flex-col gap-0.5">
                      {semBatida > 0 && (
                        <li className="text-xs text-[var(--c-texto)]">
                          <strong>
                            {semBatida} dia{semBatida === 1 ? '' : 's'} sem batida
                          </strong>
                          {podePreencher ? ' — "Preencher dias vazios" escreve neles o horário do turno' : ''}
                        </li>
                      )}
                      {incompletos.map((d) => (
                        <li key={d.data} className="text-xs text-[var(--c-texto)]">
                          <strong>{formatarDataBR(d.data)}</strong> — {descreverBatidasQueFaltam(d.faltam)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })()}

            {podePreencher && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPreenchimento('')}
                  className="px-3 py-1.5 rounded-lg bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-borda-forte)] transition-all flex items-center gap-1.5"
                  title="Escreve o horário do turno nos dias que ficaram sem nenhuma batida"
                >
                  <Clock className="w-3.5 h-3.5" />
                  Preencher dias vazios
                </button>
              </div>
            )}

            {/*
              O ACUMULADO DISCORDANDO DO PERÍODO.

              O acumulado vem das apurações GRAVADAS; o saldo do período é
              recalculado na hora. Enquanto a regra da jornada não mudava,
              os dois eram a mesma coisa. Quando ela muda — turno
              corrigido, carga acertada — os dias antigos guardam o número
              velho, e o espelho passa a mostrar dois números que não
              conversam. Foi o que o Elias viu: −47h50 em cima, −17h30 no
              período.

              A faixa só aparece quando eles de fato divergem: alarme que
              vive na tela deixa de ser lido.
            */}
            {podeReapurar &&
              detalhe.saldoAcumuladoMinutos !== detalhe.saldoPeriodoMinutos && (
                <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-[var(--c-texto-2)] leading-relaxed">
                      <strong className="text-[var(--c-texto)]">
                        O acumulado não bate com o período.
                      </strong>{' '}
                      As apurações gravadas usam a regra que valia no dia em que
                      foram feitas. Reapurar refaz as contas destes dias com a
                      regra de hoje — as batidas não mudam.
                    </p>
                    <button
                      type="button"
                      onClick={reapurar}
                      disabled={reapurando}
                      className="mt-2 px-3 py-1.5 rounded-lg bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110 disabled:opacity-50 transition-all flex items-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${reapurando ? 'animate-spin' : ''}`}
                      />
                      {reapurando
                        ? 'Reapurando…'
                        : `Reapurar ${formatarDataBR(dataInicio)} a ${formatarDataBR(dataFim)}`}
                    </button>
                  </div>
                </div>
              )}

            {/* Espelho do período */}
            <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--c-borda)] flex items-center justify-between">
                <span className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-xs font-bold text-[var(--c-texto)] uppercase tracking-wider">
                    Espelho de {formatarDataBR(dataInicio)} a {formatarDataBR(dataFim)}
                  </span>
                  {mesAssinavel && (
                    <AssinaturaDoMes assinada={assinaturasDoMes.get(detalhe.colaborador.id)} />
                  )}
                </span>
                <span
                  className={`text-xs font-black tabular-nums ${
                    detalhe.saldoPeriodoMinutos >= 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {formatarSaldo(detalhe.saldoPeriodoMinutos)}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[560px]">
                  <thead>
                    <tr className="bg-[var(--c-superficie-2)] text-[var(--c-texto-3)]">
                      <th className="text-left font-bold px-3 py-2">Dia</th>
                      {ORDEM_MARCACOES.map((tipo) => (
                        <th key={tipo} className="text-center font-bold px-2 py-2 whitespace-nowrap">
                          {ROTULO_MARCACAO[tipo].replace(' para almoço', ' alm.').replace(' do almoço', ' alm.')}
                        </th>
                      ))}
                      {/* As colunas do espelho impresso, na mesma ordem (linhaDoEspelho) */}
                      <th className="text-right font-bold px-3 py-2">Previsto</th>
                      <th className="text-right font-bold px-3 py-2">Trabalhado</th>
                      <th className="text-right font-bold px-3 py-2">Relógio</th>
                      <th className="text-right font-bold px-3 py-2">Saldo</th>
                      <th className="text-left font-bold px-3 py-2 whitespace-nowrap">
                        Origem
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--c-borda)]">
                    {/* Todos os dias, como no espelho impresso: domingo e feriado inclusive */}
                    {detalhe.jornadas
                      .map((jornada: JornadaDia) => {
                        const l = linhaDoEspelho(jornada, detalhe.colaborador);
                        const vazio = l.semMarcacao;
                        const lancavelNoDia = podeCorrigirMarcacao && aceitaMarcacaoNoDia(jornada.data);
                        return (
                          <tr
                            key={jornada.data}
                            className={vazio ? 'opacity-50' : 'hover:bg-[var(--c-superficie-2)]'}
                          >
                            <td className="px-3 py-2 font-semibold text-[var(--c-texto)] whitespace-nowrap">
                              {formatarDataBR(l.data)} <span className="capitalize">{l.semana}</span>
                            </td>

                            {/* O dia inteiro sem jornada é uma célula só, como no papel */}
                            {l.diaSemJornada ? (
                              <td colSpan={ORDEM_MARCACOES.length} className="px-2 py-2 text-center">
                                <button
                                  type="button"
                                  disabled={!lancavelNoDia}
                                  onClick={() =>
                                    lancavelNoDia &&
                                    setAjuste({
                                      colaboradorId: detalhe.colaborador.id,
                                      data: jornada.data,
                                      tipo: 'entrada',
                                      hora: '',
                                      justificativa: '',
                                    })
                                  }
                                  title={
                                    !aceitaMarcacaoNoDia(jornada.data)
                                      ? RECUSA_DE_DOMINGO
                                      : lancavelNoDia
                                      ? `${l.diaSemJornada}: o dia não prevê jornada. Clique para lançar assim mesmo — é hora extra.`
                                      : l.diaSemJornada
                                  }
                                  className="px-1.5 py-0.5 rounded text-[10px] italic text-[var(--c-texto-3)] hover:bg-[var(--c-acento-suave)] transition-colors"
                                >
                                  {l.diaSemJornada}
                                </button>
                              </td>
                            ) : ORDEM_MARCACOES.map((tipo) => {
                              const reg = jornada.marcacoes[tipo];

                              /**
                               * POR QUE A CÉLULA ESTÁ VAZIA.
                               *
                               * `--:--` quer dizer "deveria ter batido e não
                               * bateu". No sábado o almoço não existe, e no
                               * feriado a loja está fechada — escrever
                               * `--:--` ali acusa uma batida esquecida que
                               * nunca foi esperada.
                               *
                               * A célula SEGUE CLICÁVEL no feriado: feriado
                               * trabalhado existe, e é assim que a hora extra
                               * entra. O DOMINGO NÃO: decisão do Elias, o
                               * domingo não recebe horário (aceitaMarcacaoNoDia).
                               */
                              const motivo = reg
                                ? null
                                : motivoSemMarcacao(jornada.data, tipo, detalhe.colaborador);
                              /* Domingo não recebe horário: só a escrita "Domingo" */
                              const lancavel = podeCorrigirMarcacao && aceitaMarcacaoNoDia(jornada.data);

                              return (
                                <td key={tipo} className="px-2 py-2 text-center">
                                  <button
                                    type="button"
                                    disabled={!lancavel}
                                    onClick={() =>
                                      lancavel &&
                                      setAjuste({
                                        colaboradorId: detalhe.colaborador.id,
                                        data: jornada.data,
                                        tipo,
                                        hora: reg?.horaFormatada || '',
                                        justificativa: '',
                                      })
                                    }
                                    title={
                                      reg && ehMarcacaoPreenchida(reg.metodo)
                                        ? `Preenchido pelo horário do turno, por ${reg.ajustadoPorNome}: ${reg.justificativa}. NÃO foi batido pela pessoa.`
                                        : reg && ehMarcacaoCorrigida(reg.metodo)
                                        ? `Corrigido por ${reg.ajustadoPorNome}: ${reg.justificativa}`
                                        : !aceitaMarcacaoNoDia(jornada.data)
                                        ? RECUSA_DE_DOMINGO
                                        : motivo && podeCorrigirMarcacao
                                        ? `${motivo}: o dia não prevê esta marcação. Clique para lançar assim mesmo — é hora extra.`
                                        : podeCorrigirMarcacao
                                        ? 'Clique para lançar ou corrigir'
                                        : 'Corrigir marcação é de quem responde por esta pessoa, ou do RH.'
                                    }
                                    className={`px-1.5 py-0.5 rounded hover:bg-[var(--c-acento-suave)] transition-colors ${
                                      motivo
                                        ? 'text-[10px] italic text-[var(--c-texto-3)]'
                                        : 'font-mono tabular-nums'
                                    } ${
                                      /*
                                        TRÊS ORIGENS, TRÊS APARÊNCIAS.

                                        Âmbar: alguém corrigiu, e afirmou
                                        o horário. Azul em itálico: o
                                        sistema deduziu do turno, e
                                        ninguém bateu. Normal: batido
                                        pela pessoa.

                                        Quem confere o documento precisa
                                        separar as três sem perguntar a
                                        ninguém — é o que faz o espelho
                                        continuar honesto depois do
                                        preenchimento automático.
                                      */
                                      reg
                                        ? ehMarcacaoPreenchida(reg.metodo)
                                          ? 'text-sky-600 italic'
                                          : ehMarcacaoCorrigida(reg.metodo)
                                            ? 'text-amber-600 font-bold'
                                            : 'text-[var(--c-texto)]'
                                        : 'text-[var(--c-texto-3)]'
                                    }`}
                                  >
                                    {reg?.horaFormatada || motivo || '--:--'}
                                  </button>
                                  {reg && (
                                    <button
                                      type="button"
                                      onClick={() => removerMarcacao(reg.id)}
                                      title="Remover marcação"
                                      className="ml-0.5 text-[var(--c-texto-3)] hover:text-red-600 transition-colors align-middle"
                                    >
                                      <Trash2 className="w-3 h-3 inline" />
                                    </button>
                                  )}
                                </td>
                              );
                            })}

                            <td className="px-3 py-2 text-right tabular-nums text-[var(--c-texto-2)]">
                              {formatarMinutos(l.previsto)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-[var(--c-texto)]">
                              {formatarMinutos(l.trabalhado)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-[var(--c-texto-2)]">
                              {l.falta ? (
                                <span className="text-[11px] font-bold uppercase tracking-wide text-red-600">Falta</span>
                              ) : l.relogio === null ? '—' : formatarSaldo(l.relogio)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-bold tabular-nums ${
                                l.saldo === null
                                  ? 'text-[var(--c-texto-3)]'
                                  : l.saldo >= 0
                                  ? 'text-emerald-600'
                                  : 'text-red-600'
                              }`}
                              title={
                                l.dobroDoFeriado > 0
                                  ? `Feriado: ${formatarMinutos(l.dobroDoFeriado)} de hora extra × 2 = ${formatarSaldo(
                                      l.saldo!
                                    )} no banco de horas`
                                  : undefined
                              }
                            >
                              {l.saldo === null ? '—' : formatarSaldo(l.saldo)}
                            </td>

                            {/* Como cada ponto do dia foi comprovado */}
                            <td className="px-3 py-2 text-left">
                              <div className="flex flex-wrap gap-1">
                                {ORDEM_MARCACOES.map((tipo) => {
                                  const reg = jornada.marcacoes[tipo];
                                  if (!reg) return null;
                                  const ehAjuste = ehMarcacaoCorrigida(reg.metodo);
                                  return (
                                    <span
                                      key={tipo}
                                      title={
                                        ehAjuste
                                          ? `${ROTULO_MARCACAO[tipo]} · ajustada por ${reg.ajustadoPorNome}: ${reg.justificativa}`
                                          : `${ROTULO_MARCACAO[tipo]} · ${
                                              reg.metodo === 'qrcode'
                                                ? 'QR lido'
                                                : 'código digitado'
                                            } na loja ${reg.loja}`
                                      }
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                        ehAjuste
                                          ? 'bg-amber-500/10 text-amber-600 border-amber-500/30'
                                          : reg.metodo === 'codigo_manual'
                                          ? 'bg-[var(--c-superficie-2)] text-[var(--c-texto-2)] border-[var(--c-borda)]'
                                          : 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                      }`}
                                    >
                                      {ehAjuste
                                        ? 'RH'
                                        : reg.metodo === 'codigo_manual'
                                        ? 'Código'
                                        : 'QR'}
                                    </span>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                  {/* O mesmo rodapé do papel, com a conta fechando (linhasDoRodape) */}
                  <tfoot className="border-t-2 border-[var(--c-borda)]">
                    {linhasDoRodape(totaisDoEspelho(detalhe)).map((linha) => (
                      <tr
                        key={linha.rotulo}
                        className={`${linha.destaque ? 'font-bold' : ''} ${
                          linha.alerta ? 'bg-amber-500/10' : linha.destaque ? 'bg-[var(--c-superficie-2)]' : ''
                        }`}
                      >
                        <td
                          colSpan={ORDEM_MARCACOES.length + 4}
                          className={`px-3 py-1.5 ${
                            linha.alerta ? 'text-amber-700 dark:text-amber-400 font-semibold' : 'text-[var(--c-texto-2)]'
                          }`}
                        >
                          {linha.rotulo}
                        </td>
                        <td
                          className={`px-3 py-1.5 text-right tabular-nums ${
                            linha.alerta
                              ? 'text-amber-700 dark:text-amber-400'
                              : linha.comSinal && linha.minutos < 0
                                ? 'text-red-600'
                                : 'text-[var(--c-texto)]'
                          }`}
                        >
                          {linha.texto ??
                            (linha.comSinal ? formatarSaldo(linha.minutos) : formatarMinutos(linha.minutos))}
                        </td>
                        <td />
                      </tr>
                    ))}
                  </tfoot>
                </table>
              </div>

              <p className="px-3.5 py-2.5 text-[11px] text-[var(--c-texto-3)] border-t border-[var(--c-borda)] leading-relaxed">
                Clique em qualquer horário para lançar ou corrigir. Correções ficam em
                <span className="text-amber-600 font-semibold"> âmbar</span>, exigem justificativa e
                são gravadas na auditoria.
              </p>
            </div>
          </div>
        )}

        {/* ---------- QR CODES ---------- */}
        {abaEfetiva === 'qrcodes' && (
          <div className="p-4 flex flex-col gap-4">
            <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-3.5">
              <h2 className="text-sm font-bold text-[var(--c-texto)] mb-1">
                Cartazes de ponto das lojas
              </h2>
              <p className="text-xs text-[var(--c-texto-3)] leading-relaxed">
                Imprima o QR da loja e afixe no ponto de entrada. O funcionário aponta a câmera
                do próprio celular: o CONECTA abre já na batida, sem ele precisar procurar nada. O
                código de 6 caracteres serve quando a câmera falha — deixe ele visível no cartaz.
                Se o cartaz for fotografado ou copiado, gere um código novo: o anterior deixa de
                funcionar na hora.
              </p>
            </div>

            {/*
              O CARTAZ CARREGA O ENDEREÇO DE ONDE ELE FOI GERADO.
              
              Gerar o cartaz com o sistema rodando na própria máquina produz
              um QR apontando para "localhost", que não existe no celular de
              ninguém — e o erro só apareceria no dia em que a loja tentasse
              bater ponto, com o papel já pregado na parede.
            */}
            {enderecoLocal && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 flex gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                <p className="text-xs text-[var(--c-texto-2)] leading-relaxed">
                  <strong className="text-[var(--c-texto)]">Não imprima daqui.</strong> Este
                  sistema está rodando em <code>{enderecoLocal}</code>, um endereço que só existe
                  nesta máquina. O QR gerado agora não abriria no celular de ninguém — gere os
                  cartazes pelo endereço que a rede usa.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {qrcodes.map((item) => (
                <div
                  key={item.loja}
                  className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] p-4 flex flex-col items-center gap-2.5"
                >
                  <span className="text-sm font-black text-[var(--c-texto)]">{item.loja}</span>
                  <img
                    src={item.imagem}
                    alt={`QR de ponto da loja ${item.loja}`}
                    className="w-40 h-40 rounded-xl border border-[var(--c-borda)] bg-white"
                  />
                  <div className="text-center">
                    <span className="text-[10px] font-bold text-[var(--c-texto-3)] uppercase tracking-wider block">
                      Código manual
                    </span>
                    <span className="text-xl font-mono font-black tracking-[0.2em] text-[var(--c-texto)]">
                      {item.codigo}
                    </span>
                  </div>

                  <div className="w-full grid grid-cols-2 gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const cartaz = montarCartazDoPonto({
                          loja: item.loja,
                          codigo: item.codigo,
                          qrDoPonto: item.imagem,
                          qrDoInstalar,
                        });
                        // No celular, o visor (com Voltar); no computador, a janela de impressão
                        if (!mostrarDocumento(cartaz, { imprimir: true })) {
                          exibirToast('Permita as janelas pop-up para imprimir.', true);
                        }
                      }}
                      className="py-2 rounded-lg bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-[11px] font-bold text-[var(--c-texto)] hover:border-[var(--c-acento)] flex items-center justify-center gap-1 transition-all"
                    >
                      <Printer className="w-3 h-3" />
                      Imprimir
                    </button>
                    <button
                      type="button"
                      onClick={() => regenerarCodigo(item.loja)}
                      className="py-2 rounded-lg bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-[11px] font-bold text-amber-600 hover:border-amber-500 flex items-center justify-center gap-1 transition-all"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Novo código
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Ficha funcional do colaborador, aberta pelos cartões da equipe */}
      <ModalCadastroColaborador
        colaborador={colaboradorEmCadastro}
        aoFechar={() => setColaboradorEmCadastro(null)}
        aoSalvar={(nome) => {
          exibirToast(`Cadastro de ${nome} atualizado.`);
          setVersaoDados((v) => v + 1);
        }}
      />

      {/* Modal de ajuste de marcação */}
      {/*
        O PREENCHIMENTO PEDE JUSTIFICATIVA ANTES DE RODAR.

        Não é formalidade: isto escreve registro trabalhista por dedução,
        em lote, e o motivo é o que explica meses depois por que aqueles
        horários estão ali. Fica na Auditoria junto de quem mandou.
      */}
      {preenchimento !== null && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="bg-[var(--c-superficie)] w-full max-w-md rounded-2xl border border-[var(--c-borda)] shadow-[var(--s-3)] p-4 flex flex-col gap-3">
            <div>
              <h3 className="font-bold text-sm text-[var(--c-texto)]">
                Preencher dias vazios pelo turno
              </h3>
              <p className="text-[11px] text-[var(--c-texto-3)] mt-1 leading-relaxed">
                De {formatarDataBR(dataInicio)} a {formatarDataBR(dataFim)}. Só entram
                dias <strong>sem nenhuma batida</strong> — dia começado fica como está.
                Domingo, feriado, folga e atestado ficam de fora.
              </p>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-500/5 border border-amber-500/25">
              <p className="text-[11px] text-[var(--c-texto-2)] leading-relaxed">
                As marcações entram em <span className="text-sky-600 italic">azul</span>,
                marcadas como preenchidas pelo turno — elas não se confundem com batida
                da pessoa, e o motivo abaixo fica gravado na Auditoria.
              </p>
            </div>

            <div>
              <label htmlFor="preench-motivo" className="block text-[11px] font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                Motivo *
              </label>
              <input
                id="preench-motivo"
                type="text"
                autoFocus
                value={preenchimento}
                onChange={(e) => setPreenchimento(e.target.value)}
                placeholder="Ex.: relógio da loja fora do ar na semana"
                className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPreenchimento(null)}
                className="py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={preencherEspelho}
                disabled={preenchendo || !preenchimento.trim()}
                className="py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1.5"
              >
                <Clock className="w-3.5 h-3.5" />
                {preenchendo ? 'Preenchendo…' : 'Preencher'}
              </button>
            </div>
          </div>
        </div>
      )}

      {ajuste && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={salvarAjuste}
            className="bg-[var(--c-superficie)] w-full max-w-sm rounded-2xl border border-[var(--c-borda)] shadow-[var(--s-3)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--c-borda)] flex items-center gap-2">
              <Pencil className="w-4 h-4 text-amber-500" />
              <h3 className="font-bold text-sm text-[var(--c-texto)]">
                {ROTULO_MARCACAO[ajuste.tipo]} · {formatarDataBR(ajuste.data)}
              </h3>
            </div>

            <div className="p-4 flex flex-col gap-3">
              <div>
                <label
                  htmlFor="ajuste-hora"
                  className="text-[11px] font-bold text-[var(--c-texto-2)] uppercase tracking-wider block mb-1"
                >
                  Horário
                </label>
                <input
                  id="ajuste-hora"
                  type="time"
                  required
                  value={ajuste.hora}
                  onChange={(e) => setAjuste({ ...ajuste, hora: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                />
              </div>

              <div>
                <label
                  htmlFor="ajuste-justificativa"
                  className="text-[11px] font-bold text-[var(--c-texto-2)] uppercase tracking-wider block mb-1"
                >
                  Justificativa (obrigatória)
                </label>
                <textarea
                  id="ajuste-justificativa"
                  required
                  rows={3}
                  value={ajuste.justificativa}
                  onChange={(e) => setAjuste({ ...ajuste, justificativa: e.target.value })}
                  placeholder="Ex: esqueceu de bater na saída; confirmado com o gestor."
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] placeholder-[var(--c-texto-3)] text-xs resize-none focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAjuste(null)}
                  className="py-2.5 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] hover:border-[var(--c-borda-forte)] transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110 active:scale-[0.99] transition-all"
                >
                  Salvar ajuste
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2 shadow-xl border ${
            toast.erro
              ? 'bg-red-500/10 border-red-500/30 text-red-600'
              : 'bg-[var(--c-superficie)] border-[var(--c-borda)] text-[var(--c-texto)]'
          }`}
        >
          {toast.erro ? (
            <AlertTriangle className="w-4 h-4" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          )}
          {toast.texto}
        </div>
      )}
    </div>
  );
};
