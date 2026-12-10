/**
 * CENTRAL DA DIREÇÃO — CONECTA / Malachias Autopeças
 *
 * O QUE ESTA TELA É
 *
 * A prateleira da rede: comunicados, documentos e tutoriais das cinco
 * lojas. Era só uma lista de recados com filtro de loja; passou a ser o
 * lugar onde se PROCURA — e procurar exige três coisas que uma lista
 * simples não dá: gaveta (categoria), recorte (unidade) e busca que
 * entre no texto.
 *
 * O DESENHO, e por que assim
 *
 * Coluna da esquerda: busca, unidades e categorias, cada uma com o seu
 * número. O número é o que evita clicar para descobrir que está vazio —
 * numa tela que vai receber volume, cada clique em nada é um motivo para
 * não voltar.
 *
 * Direita: as abas de TIPO primeiro, porque é a divisão mais grossa
 * (quem vem buscar a tabela de preço não quer ver comunicado nenhum), e
 * dentro delas o recorte por prioridade.
 *
 * O que NÃO está aqui: a regra de quem vê o quê, quem leu e como
 * ordenar. Tudo isso é `mural.ts`. Esta tela mostra — e uma tela que
 * decide quem vê o quê é uma segunda cópia da regra que o banco já tem.
 */
import { TituloDaPagina } from './TituloDaPagina';
import { useTelaEmbutida, margemDaTela } from './TelaEmbutida';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Megaphone,
  Plus,
  Pin,
  AlertCircle,
  Info,
  AlertTriangle,
  Search,
  Building2,
  Paperclip,
  ChevronRight,
  ChevronDown,
  FileText,
  BookOpen,
  Eye,
  ShieldCheck,
  X,
  Upload,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import {
  Colaborador,
  AvisoRede,
  PrioridadeAviso,
  PRIORIDADES_AVISO,
  ROTULO_PRIORIDADE,
  TipoPublicacao,
  TIPOS_PUBLICACAO,
  ROTULO_TIPO_PUBLICACAO,
  CategoriaPublicacao,
  CATEGORIAS_PUBLICACAO,
  ROTULO_CATEGORIA,
  DestinoPublicacao,
  INFORMACOES_LOJAS,
  publicaComunicado,
} from '../tipos';
import { bancoDados } from '../servicos/bancoDados';
import {
  casaComBusca,
  descreverDestinos,
  ehDaUnidade,
  ordenarPublicacoes,
  podeEditarPublicacao,
  resumoDeLeitura,
  quandoFoiPublicada,
  publicacaoPedida,
  ESPERA_PELA_PUBLICACAO_MS,
} from '../servicos/mural';
import { enviarAnexo } from '../servicos/anexos';
import { resumoCurto } from '../servicos/textoRico';
import { NovaPublicacao } from './NovaPublicacao';
import { PainelPublicacao } from './PainelPublicacao';
import { CapaDaPublicacao } from './CapaDaPublicacao';
import { FotoPresenca } from './FotoPresenca';
import { FolhaInferior } from './FolhaInferior';

interface PropsCentralAvisos {
  colaboradorAtual: Colaborador;
  /**
   * A publicação a abrir assim que a tela montar.
   *
   * Vem do botão no recado do chat. Sem isto, o botão levaria à
   * Central e deixaria a pessoa procurar qual das publicações era.
   */
  publicacaoAAbrir?: string | null;
  aoConsumirPublicacao?: () => void;
  aoAbrirConversaAvisos?: () => void;
  aoAlternarParaGestor?: () => void;
}

const ICONE_TIPO: Record<TipoPublicacao, React.ReactNode> = {
  aviso: <Megaphone className="w-4 h-4" />,
  documento: <FileText className="w-4 h-4" />,
  tutorial: <BookOpen className="w-4 h-4" />,
};

const ICONE_PRIORIDADE: Record<PrioridadeAviso, React.ReactNode> = {
  urgente: <AlertCircle className="w-4 h-4" />,
  atencao: <AlertTriangle className="w-4 h-4" />,
  geral: <Info className="w-4 h-4" />,
};

const CORES_PRIORIDADE: Record<PrioridadeAviso, string> = {
  urgente: 'bg-red-500 text-white',
  atencao: 'bg-amber-500 text-white',
  geral: 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]',
};

const ETIQUETA_PRIORIDADE: Record<PrioridadeAviso, string> = {
  urgente: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30',
  atencao: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30',
  geral: 'bg-[var(--c-superficie-2)] text-[var(--c-texto-2)] border-[var(--c-borda)]',
};

/** Uma linha da coluna da esquerda, com o seu número. */
const LinhaFiltro: React.FC<{
  ligado: boolean;
  aoClicar: () => void;
  icone: React.ReactNode;
  rotulo: string;
  contagem: number;
}> = ({ ligado, aoClicar, icone, rotulo, contagem }) => (
  <button
    type="button"
    onClick={aoClicar}
    className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2 text-left transition-colors ${
      ligado
        ? 'bg-[var(--c-acento)]/10 text-[var(--c-acento)] font-bold'
        : 'text-[var(--c-texto-2)] hover:bg-[var(--c-superficie-2)]'
    }`}
  >
    <span className="shrink-0 opacity-70">{icone}</span>
    <span className="flex-1 min-w-0 text-xs truncate">{rotulo}</span>
    {/* O número evita clicar para descobrir que está vazio */}
    <span className="text-[11px] font-bold text-[var(--c-texto-3)] shrink-0">
      {contagem}
    </span>
  </button>
);

/** Um filtro ligado, à vista no celular, que sai com um toque. */
const EtiquetaFiltro: React.FC<{ rotulo: string; aoRemover: () => void }> = ({ rotulo, aoRemover }) => (
  <button
    type="button"
    onClick={aoRemover}
    className="h-8 pl-3 pr-2 rounded-full bg-[var(--c-acento-suave)] text-[var(--c-acento)] text-[13px] font-semibold flex items-center gap-1 whitespace-nowrap flex-shrink-0"
  >
    {rotulo}
    <X className="w-3.5 h-3.5" />
  </button>
);

/** Uma opção da folha de filtros: o nome, quantas há, e se está escolhida. */
const OpcaoFiltro: React.FC<{
  ligado: boolean;
  rotulo: string;
  contagem?: number;
  aoClicar: () => void;
}> = ({ ligado, rotulo, contagem, aoClicar }) => (
  <button
    type="button"
    onClick={aoClicar}
    className="w-full flex items-center gap-3 px-4 h-12 text-left active:bg-[var(--c-superficie-2)]"
  >
    <span className={`flex-1 text-[15px] ${ligado ? 'font-semibold text-[var(--c-texto)]' : 'text-[var(--c-texto-2)]'}`}>
      {rotulo}
    </span>
    {contagem !== undefined && (
      <span className="text-[13px] text-[var(--c-texto-3)] tabular-nums">{contagem}</span>
    )}
    <span
      className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
        ligado ? 'bg-[var(--c-acento)] border-[var(--c-acento)] text-[var(--c-sobre-acento)]' : 'border-[var(--c-borda-forte)]'
      }`}
    >
      {ligado && <Check className="w-3 h-3 stroke-[3]" />}
    </span>
  </button>
);

export const CentralAvisos: React.FC<PropsCentralAvisos> = ({
  colaboradorAtual,
  publicacaoAAbrir,
  aoConsumirPublicacao,
}) => {
  /** Dentro da estrutura do computador: sem o título próprio, na margem padrão. */
  const embutida = useTelaEmbutida();
  const [versao, setVersao] = useState(0);
  const [tipoAtivo, setTipoAtivo] = useState<TipoPublicacao>('aviso');
  const [busca, setBusca] = useState('');
  const [unidade, setUnidade] = useState<string>('todas');
  const [categoria, setCategoria] = useState<CategoriaPublicacao | 'todas'>('todas');
  const [prioridade, setPrioridade] = useState<PrioridadeAviso | 'todas'>('todas');
  const [aberta, setAberta] = useState<AvisoRede | null>(null);
  const [formularioAberto, setFormularioAberto] = useState(false);

  /**
   * A publicação aberta para EDITAR.
   *
   * A mesma tela de escrever serve para as duas coisas: os campos
   * são os mesmos, e duas telas iguais divergem no primeiro ajuste.
   */
  const [editando, setEditando] = useState<AvisoRede | null>(null);
  /** A folha de filtros do celular. */
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);

  /**
   * AS COLUNAS DA ESQUERDA RECOLHEM, uma a uma.
   *
   * Com os seis rótulos de categoria e as sete unidades, a coluna
   * chega a treze linhas — e quem já sabe em que unidade procura não
   * precisa das categorias à vista, nem o contrário.
   *
   * Guardamos as FECHADAS, e não as abertas: categoria nova entra
   * aberta, e não invisível.
   */
  const [colunasFechadas, setColunasFechadas] = useState<Set<string>>(() => new Set());

  const alternarColuna = (chave: string) =>
    setColunasFechadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });

  // Campos do formulário
  const [titulo, setTitulo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [tipoNovo, setTipoNovo] = useState<TipoPublicacao>('aviso');
  const [categoriaNova, setCategoriaNova] = useState<CategoriaPublicacao>('operacional');
  const [prioridadeNova, setPrioridadeNova] = useState<PrioridadeAviso>('geral');
  const [destinos, setDestinos] = useState<DestinoPublicacao[]>([
    { alcance: 'rede', valor: '' },
  ]);
  const [exigeConfirmacao, setExigeConfirmacao] = useState(false);
  const [fixar, setFixar] = useState(false);
  const [anexo, setAnexo] = useState<{ dataUrl: string; nome: string } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    const cancelar = bancoDados.assinarAlteracoes(() => setVersao((v) => v + 1));
    return () => cancelar();
  }, []);

  const colaboradores = useMemo(() => {
    void versao;
    return bancoDados.obterColaboradores();
  }, [versao]);

  const podeAdministrar = publicaComunicado(colaboradorAtual);

  /**
   * O que esta pessoa alcança.
   *
   * Vem pronto do serviço, que por sua vez chama `alcanca` — a MESMA
   * função que a política do banco espelha. Refazer o filtro aqui, com
   * o nível escrito à mão, é como a tela e o banco passaram a discordar
   * sobre quem enxerga o quê.
   */
  const minhas = useMemo(() => {
    void versao;
    return bancoDados.obterAvisosVisiveisParaUsuarioAtual();
  }, [versao, colaboradorAtual.id]);

  /**
   * ABRE A PUBLICAÇÃO QUE O CHAT PEDIU.
   *
   * Espera a lista existir: o pedido chega junto com a montagem da
   * tela, e procurar numa lista ainda vazia acharia nada.
   *
   * O alvo é CONSUMIDO assim que abre. Pedido que não se limpa reabre
   * a mesma publicação a cada desenho e prende a pessoa nela — foi o
   * que já aconteceu com o alvo do sino.
   *
   * Se ainda não está na lista, ESPERA a sincronização trazer: quem toca
   * no aviso do celular abre o app com a lista guardada, sem a
   * publicação nova (`publicacaoPedida`, mural.ts). Se não chegar no
   * limite — apagada, ou deixou de alcançar a pessoa — a tela segue
   * normal, e o alvo é limpo do mesmo jeito.
   */
  const pedido = useRef<{ id: string; em: number } | null>(null);
  const [, conferirDeNovo] = useState(0);
  useEffect(() => {
    if (!publicacaoAAbrir) {
      pedido.current = null;
      return;
    }
    if (pedido.current?.id !== publicacaoAAbrir) pedido.current = { id: publicacaoAAbrir, em: Date.now() };

    const resultado = publicacaoPedida(publicacaoAAbrir, minhas, pedido.current.em, Date.now());
    if (resultado === 'esperar') {
      // Sem novidade na lista até o limite, confere uma última vez para desistir
      const falta = pedido.current.em + ESPERA_PELA_PUBLICACAO_MS - Date.now();
      const relogio = setTimeout(() => conferirDeNovo((n) => n + 1), Math.max(0, falta) + 50);
      return () => clearTimeout(relogio);
    }
    if (resultado !== 'desistir') {
      setTipoAtivo(resultado.tipo);
      bancoDados.confirmarLeituraAviso(resultado.id);
      setAberta(resultado);
    }
    pedido.current = null;
    aoConsumirPublicacao?.();
  });

  /**
   * Os contadores da coluna da esquerda contam DENTRO DO TIPO ABERTO.
   *
   * Contar a prateleira inteira faria "RH 6" com a aba de Documentos
   * aberta e um só documento de RH — o número prometeria seis e
   * entregaria um.
   */
  const doTipo = useMemo(
    () => minhas.filter((p) => p.tipo === tipoAtivo),
    [minhas, tipoAtivo]
  );

  const contarUnidade = (nome: string) =>
    doTipo.filter((p) => nome === 'todas' || ehDaUnidade(p, nome, colaboradores))
      .length;

  const lista = useMemo(() => {
    const filtradas = doTipo
      .filter((p) => categoria === 'todas' || p.categoria === categoria)
      .filter((p) => prioridade === 'todas' || p.prioridade === prioridade)
      .filter((p) => unidade === 'todas' || ehDaUnidade(p, unidade, colaboradores))
      .filter((p) => casaComBusca(p, busca));

    return ordenarPublicacoes(filtradas);
  }, [doTipo, categoria, prioridade, unidade, busca, colaboradores]);

  /** Quantos filtros estão ligados: o número no botão de filtros. */
  const filtrosLigados =
    (unidade !== 'todas' ? 1 : 0) +
    (categoria !== 'todas' ? 1 : 0) +
    (prioridade !== 'todas' ? 1 : 0);

  const limparFormulario = () => {
    setTitulo('');
    setConteudo('');
    setTipoNovo('aviso');
    setCategoriaNova('operacional');
    setPrioridadeNova('geral');
    setDestinos([{ alcance: 'rede', valor: '' }]);
    setExigeConfirmacao(false);
    setFixar(false);
    setAnexo(null);
  };

  const escolherArquivo = (arquivo: File) => {
    const leitor = new FileReader();
    leitor.onload = () =>
      setAnexo({ dataUrl: String(leitor.result), nome: arquivo.name });
    leitor.readAsDataURL(arquivo);
  };

  const publicar = async () => {
    if (!titulo.trim() || !conteudo.trim()) {
      setAviso('Título e conteúdo são obrigatórios.');
      return;
    }
    if (destinos.length === 0) {
      setAviso('Escolha ao menos um destino — ninguém receberia.');
      return;
    }

    setSalvando(true);
    setAviso(null);

    /**
     * O anexo sobe ANTES da publicação existir.
     *
     * Se subir depois e falhar, fica uma publicação de tipo "documento"
     * sem documento nenhum — que é pior do que não publicar, porque
     * quem procurar vai achar e não vai levar nada.
     */
    let anexoCaminho: string | undefined;
    let anexoNome: string | undefined;

    if (anexo) {
      const id = `pub-${Date.now()}`;
      const enviado = await enviarAnexo(anexo.dataUrl, 'central', id, anexo.nome);
      if (!enviado) {
        setSalvando(false);
        setAviso('Não foi possível enviar o arquivo. A publicação não foi criada.');
        return;
      }
      anexoCaminho = enviado.caminho;
      anexoNome = anexo.nome;
    }

    const res = await bancoDados.criarAvisoRede({
      titulo,
      conteudo,
      prioridade: prioridadeNova,
      tipo: tipoNovo,
      categoria: categoriaNova,
      destinos,
      anexoCaminho,
      anexoNome,
      exigeConfirmacao,
      fixadoNoTopo: fixar,
      /**
       * `lojaDestino` sai dos destinos, e não de um campo próprio.
       *
       * Ele é o que as telas antigas leem. Dois campos preenchidos por
       * mãos diferentes é como um comunicado aparecia numa tela e não
       * em outra.
       */
      lojaDestino:
        destinos.length === 1 && destinos[0].alcance === 'loja'
          ? (destinos[0].valor as never)
          : 'Todas',
    });

    setSalvando(false);

    if (!res.sucesso) {
      setAviso(res.erro || 'Não foi possível publicar.');
      return;
    }

    limparFormulario();
    setFormularioAberto(false);
    setTipoAtivo(tipoNovo);
  };

  return (
    <div
      className={`${
        embutida ? margemDaTela(true) : 'p-4 sm:p-6 pb-28 lg:pb-6 md:max-w-7xl md:mx-auto'
      } flex flex-col gap-4 md:w-full`}
    >
      {/*
        NO CELULAR, A CENTRAL É UMA TELA DE APLICATIVO — pedido do Elias:
        "não só funções espalhadas pela tela". Título curto, busca e um
        botão de filtros; unidade, categoria e prioridade moram numa folha
        que sobe de baixo. Publicar é o botão redondo no canto, onde o
        polegar alcança. No computador a coluna de filtros continua.
      */}
      <div className="lg:hidden flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-black text-[var(--c-texto)] leading-tight">Central</h1>
          <p className="text-[13px] text-[var(--c-texto-3)]">
            Comunicados, documentos e tutoriais da rede
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex-1 flex items-center gap-2.5 h-11 px-4 rounded-full bg-[var(--c-superficie)] border border-[var(--c-borda)] focus-within:border-[var(--c-acento)] transition-colors">
            <Search className="w-4 h-4 text-[var(--c-texto-3)] flex-shrink-0" />
            <input
              id="central-busca"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar publicações"
              className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-[var(--c-texto)] placeholder:text-[var(--c-texto-3)] [&::-webkit-search-cancel-button]:hidden"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                aria-label="Limpar a busca"
                className="w-7 h-7 -mr-1.5 rounded-full flex items-center justify-center text-[var(--c-texto-3)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </label>
          <button
            type="button"
            id="central-filtros"
            onClick={() => setFiltrosAbertos(true)}
            aria-label="Filtros"
            className={`relative w-11 h-11 rounded-full border flex items-center justify-center flex-shrink-0 transition-colors ${
              filtrosLigados > 0
                ? 'bg-[var(--c-acento-suave)] border-[var(--c-acento)] text-[var(--c-acento)]'
                : 'bg-[var(--c-superficie)] border-[var(--c-borda)] text-[var(--c-texto-2)]'
            }`}
          >
            <SlidersHorizontal className="w-4.5 h-4.5" />
            {filtrosLigados > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-[10px] font-bold flex items-center justify-center">
                {filtrosLigados}
              </span>
            )}
          </button>
        </div>

        {/* Avisos · Documentos · Tutoriais: uma linha, três partes iguais */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[var(--c-superficie)] border border-[var(--c-borda)]">
          {TIPOS_PUBLICACAO.map((t) => {
            const quantos = minhas.filter((p) => p.tipo === t).length;
            const ativo = tipoAtivo === t;
            return (
              <button
                key={t}
                type="button"
                id={`central-tipo-${t}`}
                onClick={() => setTipoAtivo(t)}
                className={`h-10 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  ativo
                    ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                    : 'text-[var(--c-texto-2)] active:bg-[var(--c-superficie-2)]'
                }`}
              >
                {ROTULO_TIPO_PUBLICACAO[t]}
                {quantos > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      ativo ? 'bg-black/15' : 'bg-[var(--c-superficie-2)]'
                    }`}
                  >
                    {quantos}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Os filtros ligados, à vista e removíveis com um toque */}
        {filtrosLigados > 0 && (
          <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
            {unidade !== 'todas' && (
              <EtiquetaFiltro rotulo={unidade} aoRemover={() => setUnidade('todas')} />
            )}
            {categoria !== 'todas' && (
              <EtiquetaFiltro rotulo={ROTULO_CATEGORIA[categoria]} aoRemover={() => setCategoria('todas')} />
            )}
            {prioridade !== 'todas' && (
              <EtiquetaFiltro rotulo={ROTULO_PRIORIDADE[prioridade]} aoRemover={() => setPrioridade('todas')} />
            )}
          </div>
        )}
      </div>

      {/* Cabeçalho do computador: o mesmo título de todas as telas. Embutida
          na estrutura, o título é o dela — aqui fica só a ação. */}
      {embutida ? (
        podeAdministrar && (
          <div className="hidden lg:flex justify-end">
            <button
              type="button"
              onClick={() => setFormularioAberto(true)}
              className="px-4 py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 transition-all"
            >
              <Plus className="w-4 h-4" /> Nova publicação
            </button>
          </div>
        )
      ) : (
      <TituloDaPagina
        className="hidden lg:flex"
        titulo="Central da Direção"
        subtitulo={`Comunicados, documentos e tutoriais das ${INFORMACOES_LOJAS.length} lojas da Malachias`}
        acoes={
          podeAdministrar && (
            <button
              type="button"
              onClick={() => setFormularioAberto(true)}
              className="px-4 py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 transition-all"
            >
              <Plus className="w-4 h-4" /> Nova publicação
            </button>
          )
        }
      />
      )}

      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Coluna da esquerda */}
        <aside className="hidden lg:flex w-60 shrink-0 bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl p-3 flex-col gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--c-texto-3)]" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por assunto..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[var(--c-canvas)] border border-[var(--c-borda)] rounded-xl text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
            />
          </div>

          <div className="hidden lg:block">
            <button
              type="button"
              onClick={() => alternarColuna('unidades')}
              className="w-full px-2.5 mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)] hover:text-[var(--c-texto-2)] transition-colors"
            >
              {colunasFechadas.has('unidades') ? (
                <ChevronRight className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
              Unidades
            </button>

            {!colunasFechadas.has('unidades') && (
              <>
            <LinhaFiltro
              ligado={unidade === 'todas'}
              aoClicar={() => setUnidade('todas')}
              icone={<Building2 className="w-3.5 h-3.5" />}
              rotulo="Todas as unidades"
              contagem={doTipo.length}
            />
            {INFORMACOES_LOJAS.map((loja) => (
              <LinhaFiltro
                key={loja.nome}
                ligado={unidade === loja.nome}
                aoClicar={() => setUnidade(loja.nome)}
                icone={<Building2 className="w-3.5 h-3.5" />}
                rotulo={loja.nome}
                contagem={contarUnidade(loja.nome)}
              />
            ))}
              </>
            )}
          </div>

          <div className="hidden lg:block">
            <button
              type="button"
              onClick={() => alternarColuna('categorias')}
              className="w-full px-2.5 mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)] hover:text-[var(--c-texto-2)] transition-colors"
            >
              {colunasFechadas.has('categorias') ? (
                <ChevronRight className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
              Categorias
            </button>

            {!colunasFechadas.has('categorias') && (
              <>
            <LinhaFiltro
              ligado={categoria === 'todas'}
              aoClicar={() => setCategoria('todas')}
              icone={<FileText className="w-3.5 h-3.5" />}
              rotulo="Todas"
              contagem={doTipo.length}
            />
            {CATEGORIAS_PUBLICACAO.map((cat) => (
              <LinhaFiltro
                key={cat}
                ligado={categoria === cat}
                aoClicar={() => setCategoria(cat)}
                icone={<FileText className="w-3.5 h-3.5" />}
                rotulo={ROTULO_CATEGORIA[cat]}
                contagem={doTipo.filter((p) => p.categoria === cat).length}
              />
            ))}
              </>
            )}
          </div>
        </aside>

        {/* Lista */}
        <div className="flex-1 min-w-0 w-full flex flex-col gap-3">
          {/* Abas de tipo: a divisão mais grossa vem primeiro (no celular, no topo) */}
          <div className="hidden lg:flex items-center gap-1.5 flex-wrap">
            {TIPOS_PUBLICACAO.map((t) => {
              const quantos = minhas.filter((p) => p.tipo === t).length;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipoAtivo(t)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                    tipoAtivo === t
                      ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] border-[var(--c-acento)]'
                      : 'bg-[var(--c-superficie)] text-[var(--c-texto-2)] border-[var(--c-borda)]'
                  }`}
                >
                  {ICONE_TIPO[t]}
                  {ROTULO_TIPO_PUBLICACAO[t]}
                  <span
                    className={`px-1.5 rounded-full text-[10px] ${
                      tipoAtivo === t
                        ? 'bg-black/15'
                        : 'bg-[var(--c-superficie-2)]'
                    }`}
                  >
                    {quantos}
                  </span>
                </button>
              );
            })}

            <div className="flex-1" />

            {/* Prioridade só recorta AVISO: documento e tutorial não têm urgência */}
            {tipoAtivo === 'aviso' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPrioridade('todas')}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                    prioridade === 'todas'
                      ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] border-[var(--c-acento)]'
                      : 'bg-[var(--c-superficie)] text-[var(--c-texto-2)] border-[var(--c-borda)]'
                  }`}
                >
                  Todos
                </button>
                {PRIORIDADES_AVISO.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPrioridade(p)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                      prioridade === p
                        ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] border-[var(--c-acento)]'
                        : 'bg-[var(--c-superficie)] text-[var(--c-texto-2)] border-[var(--c-borda)]'
                    }`}
                  >
                    {ROTULO_PRIORIDADE[p]}{' '}
                    {doTipo.filter((x) => x.prioridade === p).length}
                  </button>
                ))}
              </div>
            )}
          </div>

          {lista.length === 0 ? (
            <div className="p-10 text-center text-xs text-[var(--c-texto-3)] bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl flex flex-col items-center gap-2">
              {ICONE_TIPO[tipoAtivo]}
              {/* "com estes filtros" só quando há filtro ou busca: sem nenhum,
                  a frase mandava procurar um filtro que não existe (S10, 02/10/2026) */}
              <span>
                {filtrosLigados > 0 || busca.trim()
                  ? `Nada em ${ROTULO_TIPO_PUBLICACAO[tipoAtivo].toLowerCase()} com estes filtros.`
                  : `Nenhuma publicação em ${ROTULO_TIPO_PUBLICACAO[tipoAtivo].toLowerCase()} para você por enquanto.`}
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {lista.map((p) => {
                const resumo = resumoDeLeitura(p, colaboradores);
                const vejoLeitura =
                  podeAdministrar || p.autorId === colaboradorAtual.id;

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      bancoDados.confirmarLeituraAviso(p.id);
                      setAberta(p);
                    }}
                    className="w-full text-left p-3.5 rounded-2xl bg-[var(--c-superficie)] border border-[var(--c-borda)] hover:border-[var(--c-acento)]/40 transition-colors flex gap-3"
                  >
                    <span
                      className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                        CORES_PRIORIDADE[p.prioridade]
                      }`}
                    >
                      {p.tipo === 'aviso'
                        ? ICONE_PRIORIDADE[p.prioridade]
                        : ICONE_TIPO[p.tipo]}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                            ETIQUETA_PRIORIDADE[p.prioridade]
                          }`}
                        >
                          {ROTULO_CATEGORIA[p.categoria]}
                        </span>
                        {p.fixadoNoTopo && (
                          <Pin className="w-3 h-3 text-[var(--c-acento)]" />
                        )}
                        {p.exigeConfirmacao && (
                          <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        )}
                      </div>

                      {/* Não lida: um ponto e o título em destaque, como numa caixa de entrada */}
                      <span className="flex items-center gap-1.5 min-w-0">
                        {!(p.lidoPorIds || []).includes(colaboradorAtual.id) && (
                          <span className="w-2 h-2 rounded-full bg-[var(--c-acento)] flex-shrink-0" aria-label="Não lida" />
                        )}
                        <span className="block text-[15px] font-bold text-[var(--c-texto)] leading-snug line-clamp-2">
                          {p.titulo}
                        </span>
                      </span>
                      {/*
                        O RESUMO É CORTADO NO TEXTO, e não só no CSS.

                        Tinha `block` junto de `line-clamp-2`: as duas
                        definem `display`, e o `block` ganhou. O clamp
                        virou enfeite, e um procedimento de dez páginas
                        saiu inteiro dentro do cartão — a tela ficou com
                        cara de site que não carregou.

                        Cortar por caractere não depende de folha de
                        estilo nenhuma. O clamp continua, para o caso de
                        o corte cair no meio de uma linha larga.

                        Sem marcação, também: com ela a linha sairia
                        "## Inventário **sexta**", e o cartão existe
                        justamente para se ler de relance.
                      */}
                      <span className="text-xs text-[var(--c-texto-3)] leading-snug line-clamp-2 mt-0.5">
                        {resumoCurto(p.conteudo)}
                      </span>

                      <div className="flex items-center gap-3 flex-wrap mt-1.5 text-[10px] text-[var(--c-texto-3)]">
                        {/* Os rostos de quem leu: é o "quem viu" de relance */}
                        {vejoLeitura && resumo.leram.length > 0 && (
                          <span className="flex items-center -space-x-1.5">
                            {resumo.leram.slice(0, 3).map((c) => (
                              <FotoPresenca
                                key={c.id}
                                foto={c.foto}
                                nome={c.nome}
                                presenca={c.presenca}
                                tamanho="w-5 h-5"
                              />
                            ))}
                            {resumo.leram.length > 3 && (
                              <span className="w-5 h-5 rounded-full bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-[9px] font-bold flex items-center justify-center text-[var(--c-texto-2)]">
                                +{resumo.leram.length - 3}
                              </span>
                            )}
                          </span>
                        )}

                        {vejoLeitura && (
                          <span className="flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            {resumo.leram.length} de {resumo.alvo.length}
                          </span>
                        )}

                        <span className="flex items-center gap-1 truncate">
                          <Building2 className="w-3 h-3" />
                          {descreverDestinos(p, colaboradores)}
                        </span>

                        {p.anexoCaminho && (
                          <span className="flex items-center gap-1">
                            <Paperclip className="w-3 h-3" /> 1 anexo
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[10px] text-[var(--c-texto-3)] whitespace-nowrap">
                        {quandoFoiPublicada(p)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[var(--c-texto-3)]" />
                    </div>
                    {/* A capa, se a publicação tiver (03/10/2026) */}
                    <CapaDaPublicacao conteudo={p.conteudo} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Publicar, no celular: o botão redondo no canto, acima da barra de baixo */}
      {podeAdministrar && (
        <button
          type="button"
          id="central-nova-publicacao"
          onClick={() => setFormularioAberto(true)}
          aria-label="Nova publicação"
          className="lg:hidden fixed right-4 bottom-20 z-30 w-14 h-14 rounded-full bg-[var(--c-acento)] text-[var(--c-sobre-acento)] flex items-center justify-center shadow-[var(--s-3)] active:scale-95 transition-transform"
        >
          <Plus className="w-6 h-6" />
        </button>
      )}

      <FolhaInferior
        aberto={filtrosAbertos}
        titulo="Filtros"
        subtitulo={`${ROTULO_TIPO_PUBLICACAO[tipoAtivo]} · ${lista.length} ${lista.length === 1 ? 'resultado' : 'resultados'}`}
        aoFechar={() => setFiltrosAbertos(false)}
        rodape={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                setUnidade('todas');
                setCategoria('todas');
                setPrioridade('todas');
              }}
              disabled={filtrosLigados === 0}
              className="h-12 px-5 rounded-xl border border-[var(--c-borda)] text-[15px] font-semibold text-[var(--c-texto-2)] disabled:opacity-40"
            >
              Limpar
            </button>
            <button
              type="button"
              onClick={() => setFiltrosAbertos(false)}
              className="flex-1 h-12 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-[15px] font-bold"
            >
              Ver {lista.length} {lista.length === 1 ? 'resultado' : 'resultados'}
            </button>
          </div>
        }
      >
        {/* Prioridade só recorta AVISO: documento e tutorial não têm urgência */}
        {tipoAtivo === 'aviso' && (
          <section className="py-2 border-b border-[var(--c-borda)]">
            <h3 className="px-4 pt-2 pb-1 text-[12px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">
              Prioridade
            </h3>
            <OpcaoFiltro ligado={prioridade === 'todas'} rotulo="Todas" contagem={doTipo.length} aoClicar={() => setPrioridade('todas')} />
            {PRIORIDADES_AVISO.map((p) => (
              <OpcaoFiltro
                key={p}
                ligado={prioridade === p}
                rotulo={ROTULO_PRIORIDADE[p]}
                contagem={doTipo.filter((x) => x.prioridade === p).length}
                aoClicar={() => setPrioridade(p)}
              />
            ))}
          </section>
        )}
        <section className="py-2 border-b border-[var(--c-borda)]">
          <h3 className="px-4 pt-2 pb-1 text-[12px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">
            Unidade
          </h3>
          <OpcaoFiltro ligado={unidade === 'todas'} rotulo="Todas as unidades" contagem={doTipo.length} aoClicar={() => setUnidade('todas')} />
          {INFORMACOES_LOJAS.map((loja) => (
            <OpcaoFiltro
              key={loja.nome}
              ligado={unidade === loja.nome}
              rotulo={loja.nome}
              contagem={contarUnidade(loja.nome)}
              aoClicar={() => setUnidade(loja.nome)}
            />
          ))}
        </section>
        <section className="py-2">
          <h3 className="px-4 pt-2 pb-1 text-[12px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">
            Categoria
          </h3>
          <OpcaoFiltro ligado={categoria === 'todas'} rotulo="Todas as categorias" contagem={doTipo.length} aoClicar={() => setCategoria('todas')} />
          {CATEGORIAS_PUBLICACAO.map((cat) => (
            <OpcaoFiltro
              key={cat}
              ligado={categoria === cat}
              rotulo={ROTULO_CATEGORIA[cat]}
              contagem={doTipo.filter((p) => p.categoria === cat).length}
              aoClicar={() => setCategoria(cat)}
            />
          ))}
        </section>
      </FolhaInferior>

      {aberta && (
        <PainelPublicacao
          // A versão de agora, e não a da hora em que abriu: a resposta ao
          // convite que acabou de chegar aparece sem fechar e abrir
          publicacao={minhas.find((p) => p.id === aberta.id) ?? aberta}
          colaboradorAtual={colaboradorAtual}
          colaboradores={colaboradores}
          podeAdministrar={podeAdministrar}
          aoConfirmar={() => {
            bancoDados.alternarConfirmacaoAviso(aberta.id);
            setAberta(null);
          }}
          aoFixar={() => {
            bancoDados.alternarFixadoAviso(aberta.id);
            setAberta(null);
          }}
          aoExcluir={() => {
            bancoDados.removerAviso(aberta.id);
            setAberta(null);
          }}
          /**
           * Só o autor e o TI recebem o botão. A trava de verdade está
           * em `editarAviso` — botão escondido se contorna pelo
           * console, e é lá que a regra tem de morar.
           */
          aoEditar={
            podeEditarPublicacao(aberta, colaboradorAtual)
              ? () => {
                  setEditando(aberta);
                  setAberta(null);
                }
              : undefined
          }
          aoFechar={() => setAberta(null)}
        />
      )}

      {/*
        A ESCRITA É TELA INTEIRA, e não uma janelinha.

        Era um modal de 512px com tipo, título, editor, categoria,
        prioridade, o seletor de destinos inteiro, anexo e duas caixas
        de marcar. O campo do TEXTO — a razão de a tela existir —
        sobrava espremido no meio, com uns poucos pixels de altura.

        Modal serve para "tem certeza?", não para redigir meia página.
      */}
      {(formularioAberto || editando) && (
        <NovaPublicacao
          key={editando?.id ?? 'nova'}
          colaboradorAtual={colaboradorAtual}
          colaboradores={colaboradores}
          publicacaoAEditar={editando}
          aoFechar={() => {
            setFormularioAberto(false);
            setEditando(null);
          }}
          aoPublicar={(tipoPublicado: TipoPublicacao) => {
            setFormularioAberto(false);
            setEditando(null);
            setTipoAtivo(tipoPublicado);
          }}
        />
      )}
    </div>
  );
};
