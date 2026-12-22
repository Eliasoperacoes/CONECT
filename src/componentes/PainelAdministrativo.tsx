import React, { useState, useEffect, useMemo } from 'react';
import { podeUsar } from '../servicos/permissoes';
import {
  NIVEL_TI,
  NIVEL_GERENTE,
  NIVEIS_EM_ORDEM,
  ROTULO_NIVEL,
  DESCRICAO_NIVEL,
  niveisQuePossoDar,
} from '../tipos';
import { ModalCadastroColaborador } from './ModalCadastroColaborador';
import { SeletorDeHorario, SeletorDeSabado, ContratoValeDesde } from './HorarioDaFicha';
import { AfastamentoNaFicha } from './AfastamentoNaFicha';
import {
  ShieldCheck,
  Users,
  Building2,
  MessageSquare,
  Megaphone,
  Settings,
  Shield,
  Plus,
  Trash2,
  Edit2,
  KeyRound,
  Download,
  Database,
  HardDrive,
  Upload,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertTriangle,
  FileText,
  UserPlus,
  Sparkles,
  Phone,
  Mail,
  Sliders,
  Check,
  X,
  Layers,
  FileSpreadsheet,
  RotateCcw,
  UserMinus,
  AlertCircle,
  Camera,
  Clock,
  Image as ImageIcon,
  Printer,
} from 'lucide-react';
import { documentoDosCupons, cuponsDosGrupos, type CupomDeAcesso, type GrupoDeCupons } from '../servicos/cuponsDeAcesso';
import { EscolherCupons } from './EscolherCupons';
import { imprimirDocumento } from '../servicos/visorDeDocumento';
import {
  Colaborador,
  Loja,
  Setor,
  NivelHierarquico,
  ConfiguracaoSistema,
  RegistroAuditoria,
  AvisoRede,
  PrioridadeAviso,
  SENHA_PADRAO_PRIMEIRO_ACESSO,
  TURNO_PADRAO,
  turnosDoPerfil,
  ehDeEstagio,
  minutosDoTurno,
  turnoDe,
  TURNO_PROPRIO,
  HorarioProprio,
  problemaNoHorarioProprio,
  mesmoHorarioProprio,
  trocarHorarioProprio,
  mudouOContrato,
  SETORES,
  INFORMACOES_LOJAS,
  cuidaDePessoas,
} from '../tipos';
import { nuvemComunicacao, UsoDoBanco } from '../servicos/nuvemComunicacao';
import { nuvem } from '../servicos/nuvem';
import { ondeParei, lembrarOndeParei } from '../servicos/navegacaoLembrada';
import { PainelPermissoes } from './PainelPermissoes';
import { bancoDados, FOTO_PADRAO_LOGO_EMPRESA, obterFotoColaborador } from '../servicos/bancoDados';
import { servicoPonto } from '../servicos/ponto';
import { usandoNuvem } from '../servicos/supabase';
import { ehArquivoDeImagem, comprimirImagem } from '../servicos/imagens';
import { ModalAlterarFoto } from './ModalAlterarFoto';
import { ImportacaoPlanilhaFuncionarios } from './ImportacaoPlanilhaFuncionarios';
import { baixarPlanilhaModeloExcel } from '../servicos/planilhaFuncionarios';
import { useVoltar } from '../servicos/voltar';
import { formatarMinutos, dataDeHoje } from '../servicos/ponto';

/** O valor do seletor de horário quando a ficha tem carga própria. */
/** Os campos do formulário, no estilo do painel, para os componentes compartilhados */
const CAMPO_DO_PAINEL =
  'w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)] font-semibold';
const ROTULO_DO_PAINEL = 'block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1';

interface PropsPainelAdministrativo {
  colaboradorAtual: Colaborador;
  aoFechar: () => void;
  aoAbrirConversa: (conversaId: string) => void;
  /**
   * O CADASTRO DE COLABORADORES DO RH (15/10/2026): o mesmo painel, só a
   * aba de colaboradores, embutido na tela "Colaboradores" do menu. A porta
   * é a regra do banco para cadastrar (`cuidaDePessoas`, a mesma de
   * `colaboradores_insercao`); o que é só do TI — remover a ficha, os
   * usuários de teste, as outras abas — não aparece. Um cadastro só para
   * as duas telas: duas cópias divergiriam, como já divergiram aqui.
   */
  soColaboradores?: boolean;
}

/**
 * Em lista, porque `ondeParei` confere o que leu do aparelho contra o
 * que existe HOJE — aba removida ou escrita à mão no console cai no
 * padrão em vez de deixar a tela em branco.
 */
const ABAS_ADMIN = [
  'colaboradores',
  'planilha',
  'lojas',
  'canais',
  'avisos',
  'parametros',
  'auditoria',
  'banco',
  'permissoes',
  'backup',
] as const;

type AbaAdmin = (typeof ABAS_ADMIN)[number];

// Mesma regra do quadro de equipe: as listas vêm de tipos.ts. Setor novo
// cadastrado lá aparece aqui sozinho — a cópia escrita à mão era o que fazia
// o cadastro não oferecer Logística, Estágio, Administrativo e Gerência.
const LOJAS_TODAS: Loja[] = INFORMACOES_LOJAS.map((info) => info.nome);

const SETORES_TODOS: Setor[] = SETORES;

export const PainelAdministrativo: React.FC<PropsPainelAdministrativo> = ({
  colaboradorAtual,
  aoFechar,
  aoAbrirConversa,
  soColaboradores = false,
}) => {
  // Embutido no menu, não há o que fechar: o voltar é o da navegação
  useVoltar(!soColaboradores, aoFechar);
  /** Remover a ficha e os usuários de teste: o banco só deixa o TI (`colaboradores_remocao`) */
  const ehTi = colaboradorAtual.nivel >= NIVEL_TI;
  /** Volta para a aba onde a pessoa parou, e não para Colaboradores. */
  const [abaEscolhida, setAbaAtiva] = useState<AbaAdmin>(() =>
    ondeParei(colaboradorAtual.id, 'admin', ABAS_ADMIN, 'colaboradores')
  );


  const [colaboradores, setColaboradores] = useState<Colaborador[]>([]);
  const [configuracoes, setConfiguracoes] = useState<ConfiguracaoSistema>(
    bancoDados.obterConfiguracoes()
  );
  const [auditoria, setAuditoria] = useState<RegistroAuditoria[]>([]);
  const [avisos, setAvisos] = useState<AvisoRede[]>([]);

  /**
   * AS ABAS DO ADM PASSAM PELO PAINEL DE PERMISSÕES.
   *
   * Eram dez abas fixas no meio do JSX. O catálogo listava `adm_*`, o
   * painel de Permissões deixava ligar e desligar cada uma — e nenhuma tela
   * consultava. Quem mexesse ali não mudava nada, e só descobriria isso
   * testando.
   *
   * Com a permissão valendo, dá para entregar "Colaboradores & Acessos" ao
   * RH sem entregar junto o banco de dados e o backup, que é o que uma rede
   * de 88 pessoas precisa.
   */
  const abasPermitidas = useMemo(
    () =>
      [
        { id: 'colaboradores' as const, rotulo: 'Colaboradores & Acessos', icone: Users, contador: colaboradores.length },
        { id: 'planilha' as const, rotulo: 'Subir Planilha Excel', icone: FileSpreadsheet },
        { id: 'lojas' as const, rotulo: 'Lojas & Unidades', icone: Building2, contador: 5 },
        { id: 'canais' as const, rotulo: 'Canais & Grupos', icone: MessageSquare },
        { id: 'avisos' as const, rotulo: 'Comunicados Oficiais', icone: Megaphone, contador: avisos.length },
        { id: 'parametros' as const, rotulo: 'Parâmetros da Rede', icone: Sliders },
        { id: 'permissoes' as const, rotulo: 'Permissões de Tela', icone: ShieldCheck },
        { id: 'auditoria' as const, rotulo: 'Auditoria & Logs', icone: FileText, contador: auditoria.length },
        { id: 'banco' as const, rotulo: 'Banco de Dados', icone: Database },
        { id: 'backup' as const, rotulo: 'Backup & Dados', icone: Download },
      ].filter((tab) => podeUsar(`adm_${tab.id}`, colaboradorAtual)),
    [colaboradorAtual, colaboradores.length, avisos.length, auditoria.length]
  );

  /**
   * A aba que vale. Nunca uma que a pessoa não tenha — nem por estado
   * antigo, nem por permissão retirada com a tela aberta.
   */
  const abaAtiva: AbaAdmin = soColaboradores
    ? 'colaboradores'
    : abasPermitidas.some((a) => a.id === abaEscolhida)
      ? abaEscolhida
      : abasPermitidas[0]?.id ?? 'colaboradores';

  /** Guarda a que VALE — a escolhida pode ser uma que a pessoa perdeu. */
  useEffect(() => {
    lembrarOndeParei(colaboradorAtual.id, 'admin', abaAtiva);
  }, [colaboradorAtual.id, abaAtiva]);

  // Aba Banco de Dados
  const [usoBanco, setUsoBanco] = useState<UsoDoBanco | null>(null);
  const [carregandoUso, setCarregandoUso] = useState(false);
  const [dataLimpezaManual, setDataLimpezaManual] = useState('');
  const [confirmandoLimpeza, setConfirmandoLimpeza] = useState(false);
  const [limpando, setLimpando] = useState(false);

  // Filtros de colaboradores
  const [buscaColab, setBuscaColab] = useState('');
  const [filtroLoja, setFiltroLoja] = useState<Loja | 'Todas'>('Todas');
  const [filtroSetor, setFiltroSetor] = useState<Setor | 'Todos'>('Todos');

  // Modal Novo/Editar Colaborador
  const [modalColabAberto, setModalColabAberto] = useState(false);
  const [colabEditando, setColabEditando] = useState<Colaborador | null>(null);
  /**
   * O reset da senha inicial. Pede confirmação porque derruba o acesso de
   * alguém: se a pessoa estiver logada agora, na próxima vez que o app
   * pedir a sessão ela cai — e só volta pela senha padrão.
   */
  const [confirmandoReset, setConfirmandoReset] = useState(false);
  const [resetando, setResetando] = useState(false);
  const [avisoReset, setAvisoReset] = useState<{ ok: boolean; texto: string } | null>(
    null
  );
  /**
   * A FICHA FUNCIONAL (CNPJ, admissão, ponto desde, jornada) mora num modal
   * só, o mesmo do Banco de Horas — este formulário cuida do acesso. Abre
   * sozinha depois de cadastrar, para o RH não esquecer o CNPJ.
   */
  const [fichaAberta, setFichaAberta] = useState<Colaborador | null>(null);
  /** O acesso de quem acabou de ser cadastrado: login e a senha sorteada */
  const [acessoCriado, setAcessoCriado] = useState<{ nome: string; login: string; senha: string | null } | null>(null);
  const [formColab, setFormColab] = useState({
    nome: '',
    login: '',
    senha: SENHA_PADRAO_PRIMEIRO_ACESSO,
    cargo: '',
    setor: 'Balcão' as Setor,
    loja: 'Pirassununga' as Loja,
    nivel: 1 as NivelHierarquico,
    ramal: '',
    telefone: '',
    email: '',
    foto: '',
    /* Vazio = vale o turno. A carga própria é exceção, não padrão */
    cargaHorariaDiariaMinutos: undefined as number | undefined,
    turno: TURNO_PADRAO as string,
    /** O horário digitado (turno 'P') e o sábado: os mesmos campos da ficha (HorarioDaFicha) */
    horarioProprio: undefined as HorarioProprio | undefined,
    trabalhaSabado: undefined as boolean | undefined,
  });
  /*
    O HORÁRIO PRÓPRIO GRAVADO e a partir de quando vale o novo — como na
    ficha do RH (ModalCadastroColaborador): a troca guarda o de antes até a
    véspera (`trocarHorarioProprio`), e os meses passados não mudam.
  */
  const [horarioGravado, setHorarioGravado] = useState<HorarioProprio | undefined>(undefined);
  const [horarioValeDesde, setHorarioValeDesde] = useState(dataDeHoje());
  // A partir de quando vale a mudança de contrato (22/12/2026): `trocarContrato`
  const [contratoValeDesde, setContratoValeDesde] = useState(dataDeHoje());

  // Modal Novo Canal/Grupo
  const [modalGrupoAberto, setModalGrupoAberto] = useState(false);
  const [nomeGrupo, setNomeGrupo] = useState('');
  const [descGrupo, setDescGrupo] = useState('');
  const [apenasGestoresGrupo, setApenasGestoresGrupo] = useState(false);

  // Modal Novo Comunicado Oficial
  const [modalAvisoAberto, setModalAvisoAberto] = useState(false);
  const [formAviso, setFormAviso] = useState({
    titulo: '',
    conteudo: '',
    prioridade: 'geral' as PrioridadeAviso,
    lojaDestino: 'Todas' as Loja | 'Todas',
    fixadoNoTopo: false,
  });

  // Notificação Toast
  const [mensagemSucesso, setMensagemSucesso] = useState<string | null>(null);
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);

  // Modal para Resetar Usuários de Teste (100% seguro em iframes)
  const [modalResetUsuariosAberto, setModalResetUsuariosAberto] = useState(false);
  // Modal para Alteração de Foto do Colaborador
  const [colaboradorParaAlterarFoto, setColaboradorParaAlterarFoto] = useState<Colaborador | null>(null);
  // Os cupons de primeiro acesso sendo buscados no banco
  const [gerandoCupons, setGerandoCupons] = useState(false);
  // A lista buscada, esperando a escolha da leva (cidade, ou setor em Pirassununga)
  const [cuponsParaEntregar, setCuponsParaEntregar] = useState<CupomDeAcesso[] | null>(null);
  // Modal para Confirmar Exclusão de Colaborador
  const [colabParaExcluir, setColabParaExcluir] = useState<{ id: string; nome: string } | null>(null);
  // Modal para Confirmar Exclusão de Comunicado Oficial
  const [avisoParaExcluirId, setAvisoParaExcluirId] = useState<string | null>(null);
  /** O grupo à espera da confirmação de exclusão para todos */
  const [grupoParaExcluir, setGrupoParaExcluir] = useState<{ id: string; nome: string } | null>(null);
  const [excluindoGrupo, setExcluindoGrupo] = useState(false);
  const excluirGrupoParaTodos = async () => {
    if (!grupoParaExcluir) return;
    setExcluindoGrupo(true);
    const res = await bancoDados.excluirConversaParaTodos(grupoParaExcluir.id);
    setExcluindoGrupo(false);
    if (!res.sucesso) return exibirToast(res.erro || 'Não foi possível excluir o grupo.', true);
    exibirToast(`"${grupoParaExcluir.nome}" foi excluído para todos.`);
    setGrupoParaExcluir(null);
  };

  const exibirToast = (msg: string, erro = false) => {
    if (erro) {
      setMensagemErro(msg);
      setTimeout(() => setMensagemErro(null), 4000);
    } else {
      setMensagemSucesso(msg);
      setTimeout(() => setMensagemSucesso(null), 3000);
    }
  };

  const recarregar = () => {
    setColaboradores(bancoDados.obterColaboradores());
    setConfiguracoes(bancoDados.obterConfiguracoes());
    setAuditoria(bancoDados.obterAuditoria());
    setAvisos(bancoDados.obterAvisosRede());
  };

  // Os números do banco custam uma consulta; só busca ao abrir a aba
  const carregarUsoDoBanco = async () => {
    setCarregandoUso(true);
    setUsoBanco(await nuvemComunicacao.obterUsoDoBanco());
    setCarregandoUso(false);
  };

  useEffect(() => {
    if (abaAtiva === 'banco' && usandoNuvem()) carregarUsoDoBanco();
  }, [abaAtiva]);

  /**
   * Liga e desliga a faixa de teste para a rede inteira.
   *
   * Grava no banco, e não no aparelho: a faixa precisa aparecer para as 88
   * pessoas, não só para quem clicou no interruptor.
   */
  const alternarPeriodoDeTeste = async (ligado: boolean) => {
    const atualizada = { ...configuracoes, emPeriodoDeTeste: ligado };
    setConfiguracoes(atualizada);

    const res = await bancoDados.salvarConfiguracoes(atualizada);
    exibirToast(
      res.sucesso
        ? ligado
          ? 'Período de teste ligado. A faixa aparece para toda a rede.'
          : 'Período de teste desligado.'
        : res.erro || 'Falha ao salvar.',
      !res.sucesso
    );
    if (!res.sucesso) setConfiguracoes(bancoDados.obterConfiguracoes());
  };

  const salvarRegraDeLimpeza = async (meses: number) => {
    const atualizada = { ...configuracoes, mesesHistoricoConversas: meses };
    setConfiguracoes(atualizada);

    const res = await bancoDados.salvarConfiguracoes(atualizada);
    exibirToast(
      res.sucesso
        ? meses > 0
          ? /**
             * "as imagens ficam guardadas" dizia MENOS do que a regra faz.
             *
             * Ela apaga a mensagem inteira — texto, foto, recado de voz e
             * documento. Quem lesse só este aviso escolheria 1 mês achando
             * que estava mexendo em foto, e perderia conversa.
             */
            `Regra salva: conversas com mais de ${meses} ${
              meses === 1 ? 'mês' : 'meses'
            } serão apagadas por inteiro — texto, foto, áudio e documento. Ponto e cadastros não são tocados.`
          : 'Limpeza automática desligada. Nada será removido sem você mandar.'
        : res.erro || 'Falha ao salvar a regra.',
      !res.sucesso
    );
    if (!res.sucesso) setConfiguracoes(bancoDados.obterConfiguracoes());
  };

  const executarLimpezaManual = async () => {
    setLimpando(true);
    const res = await bancoDados.limparConversasAntigas(dataLimpezaManual);
    setLimpando(false);
    setConfirmandoLimpeza(false);

    if (res.sucesso) {
      exibirToast(
        `${res.mensagens} mensagem(ns) apagada(s) e ${res.arquivos} arquivo(s) liberado(s). Ponto e cadastros não foram tocados.`
      );
      setDataLimpezaManual('');
      carregarUsoDoBanco();
      recarregar();
    } else {
      exibirToast(res.erro || 'Falha ao limpar o histórico.', true);
    }
  };

  useEffect(() => {
    recarregar();
    const cancelar = bancoDados.assinarAlteracoes(recarregar);
    return () => cancelar();
  }, []);

  // Regra de segurança: somente Administrador (N4) tem todas as funções
  // liberadas. A checagem fica DEPOIS dos hooks — sair antes deles mudaria a
  // quantidade de hooks entre renderizações e quebraria o React caso o nível
  // do usuário conectado mudasse com o painel aberto.
  if (soColaboradores ? !cuidaDePessoas(colaboradorAtual) : colaboradorAtual.nivel < NIVEL_TI) {
    return (
      <div className="fixed inset-0 z-50 bg-[var(--c-canvas)] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center mb-4 border border-red-500/20 shadow-sm">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-[var(--c-texto)] mb-2">
          Acesso Restrito ao Administrador
        </h2>
        <p className="text-sm text-[var(--c-texto-3)] max-w-md mb-6 leading-relaxed">
          Somente o Administrador de TI possui todas as funções e permissões liberadas no sistema CONECTA.
          Cada usuário possui acesso individual e limitado de acordo com o que está liberado para seu perfil.
        </p>
        <button
          type="button"
          onClick={aoFechar}
          className="px-6 py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-sm font-semibold shadow-xs hover:brightness-110 active:scale-95 transition-all"
        >
          Retornar ao Comunicador
        </button>
      </div>
    );
  }

  // Abre modal para novo colaborador
  const abrirModalNovoColab = () => {
    setColabEditando(null);
    setFormColab({
      nome: '',
      login: '',
      senha: SENHA_PADRAO_PRIMEIRO_ACESSO,
      cargo: '',
      setor: 'Balcão',
      loja: 'Pirassununga',
      nivel: 1,
      ramal: '',
      telefone: '',
      email: '',
      foto: FOTO_PADRAO_LOGO_EMPRESA,
      cargaHorariaDiariaMinutos: undefined,
      turno: TURNO_PADRAO,
      horarioProprio: undefined,
      trabalhaSabado: undefined,
    });
    setModalColabAberto(true);
  };

  /**
   * DEVOLVE A PESSOA À SENHA PADRÃO.
   *
   * Existe porque a senha, depois do primeiro acesso, não é legível por
   * ninguém — nem pelo TI. Quem esquece não tem como "ver qual era": o
   * único caminho é voltar ao começo e criar outra.
   *
   * Quem pode resetar quem é decidido NO BANCO. O que a tela faz aqui é
   * só esconder o que não faz sentido; trava de tela se contorna abrindo
   * o console.
   */
  /**
   * OS CUPONS DE PRIMEIRO ACESSO: login e senha sorteada de quem ainda não
   * entrou, para recortar e entregar (senha-de-ativacao-aleatoria.sql).
   */
  const imprimirCuponsDeAcesso = async () => {
    setGerandoCupons(true);
    const lista = await nuvem.senhasParaEntregar();
    setGerandoCupons(false);
    if (lista === null) {
      return exibirToast('Não deu para buscar as senhas. Confira se senha-de-ativacao-aleatoria.sql já rodou.', true);
    }
    if (lista.length === 0) return exibirToast('Todos os colaboradores ativos já fizeram o primeiro acesso.');
    /*
      A entrega é por leva: cidade, e Pirassununga por responsável
      (EscolherCupons). O chefe sai do cadastro que este aparelho já tem —
      "a quem responde" é visível a todos (fichas-por-nivel.sql, nível 1).
    */
    setCuponsParaEntregar(
      lista.map((c) => {
        const chefeId = bancoDados.obterColaboradorPorId(c.colaborador_id)?.responsavelId;
        return { ...c, responsavel: (chefeId && bancoDados.obterColaboradorPorId(chefeId)?.nome) || '' };
      })
    );
  };

  const imprimirLevaDeCupons = (grupos: GrupoDeCupons[]) => {
    if (!cuponsParaEntregar) return;
    const leva = cuponsDosGrupos(cuponsParaEntregar, grupos);
    setCuponsParaEntregar(null);
    if (!imprimirDocumento(documentoDosCupons(leva, window.location.origin))) {
      exibirToast('O navegador bloqueou a janela de impressão. Libere os pop-ups deste site.', true);
    }
  };

  const resetarSenhaInicial = async () => {
    if (!colabEditando) return;

    setResetando(true);
    const res = await nuvem.resetarSenhaInicial(colabEditando.id);
    setResetando(false);
    setConfirmandoReset(false);

    setAvisoReset(
      res.sucesso
        ? {
            ok: true,
            texto: `Senha de primeiro acesso de ${colabEditando.nome}: ${res.senha}. Entregue a ela (ou imprima o cupom); na primeira entrada ela cria a dela.`,
          }
        : { ok: false, texto: res.erro || 'Não foi possível resetar.' }
    );
  };

  // Abre modal para editar colaborador
  const abrirModalEditarColab = (colab: Colaborador) => {
    setColabEditando(colab);
    setContratoValeDesde(dataDeHoje());
    setHorarioGravado(colab.turno === TURNO_PROPRIO ? colab.horarioProprio : undefined);
    setHorarioValeDesde(dataDeHoje());
    setConfirmandoReset(false);
    setAvisoReset(null);
    setFormColab({
      nome: colab.nome,
      login: colab.login || '',
      senha: colab.senha || '',
      cargo: colab.cargo,
      setor: colab.setor,
      loja: colab.loja,
      nivel: colab.nivel,
      ramal: colab.ramal || '',
      telefone: colab.telefone || '',
      email: colab.email || '',
      foto: colab.foto || FOTO_PADRAO_LOGO_EMPRESA,
      /**
       * A CARGA PRÓPRIA SÓ VEM SE A FICHA TIVER UMA.
       *
       * Era `?? 8h00`: abrir e salvar a ficha de alguém do turno A (8h10)
       * gravava 8h00 como carga própria. Com isso o previsto dele virava
       * 8h00, e como 8h00 não fecha com turno nenhum, o sistema deixava de
       * conhecer o horário dele — e a tolerância por marcação não valia.
       */
      cargaHorariaDiariaMinutos: colab.cargaHorariaDiariaMinutos ?? undefined,
      turno: colab.turno || TURNO_PADRAO,
      horarioProprio: colab.horarioProprio,
      trabalhaSabado: colab.trabalhaSabado,
    });
    setModalColabAberto(true);
  };

  // Processa e otimiza foto para o formulário de cadastro/edição de colaborador
  const processarArquivoFotoForm = async (arquivo: File) => {
    if (!ehArquivoDeImagem(arquivo)) {
      exibirToast('Por favor, selecione um arquivo de imagem válido.', true);
      return;
    }

    // Foto de perfil é pequena na tela: 400px já basta e economiza espaço
    const dataUrl = await comprimirImagem(arquivo, 400, 0.85);
    if (!dataUrl) {
      exibirToast('Não foi possível ler esta imagem.', true);
      return;
    }

    setFormColab((prev) => ({ ...prev, foto: dataUrl }));
    exibirToast('Foto selecionada e otimizada com sucesso.');
  };

  // Salva colaborador (criação ou edição)
  const salvarColaborador = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formColab.nome.trim() || !formColab.login.trim()) {
      exibirToast('Nome e login são obrigatórios.', true);
      return;
    }

    /**
     * O TURNO TEM DE CABER NO CONTRATO. Trocar o setor para Estágio deixaria
     * o "A" gravado enquanto o seletor já mostra os turnos de estágio — o
     * espelho obedeceria em silêncio ao que a tela não mostra.
     */
    const oferecidos = turnosDoPerfil(ehDeEstagio(formColab));
    const proprio = formColab.turno === TURNO_PROPRIO;
    const problemaNoHorario = proprio ? problemaNoHorarioProprio(formColab.horarioProprio) : null;
    if (problemaNoHorario) {
      exibirToast(problemaNoHorario, true);
      return;
    }
    const turno = proprio || oferecidos.some((o) => o.chave === formColab.turno)
      ? formColab.turno
      : oferecidos[0]?.chave || TURNO_PADRAO;
    const novoHorario = proprio && formColab.horarioProprio;
    if (
      novoHorario &&
      colabEditando &&
      horarioGravado &&
      !mesmoHorarioProprio(horarioGravado, novoHorario) &&
      !/^\d{4}-\d{2}-\d{2}$/.test(horarioValeDesde)
    ) {
      exibirToast('Informe a partir de quando vale o horário novo.', true);
      return;
    }
    // O horário só viaja quando é o turno: trocar para A não apaga o digitado.
    // O de antes fica guardado até a véspera do novo (`trocarHorarioProprio`)
    const horario = novoHorario
      ? { horarioProprio: trocarHorarioProprio(colabEditando ? horarioGravado : undefined, novoHorario, horarioValeDesde) }
      : {};

    // O contrato gravado mudou: pede a partir de quando vale, como a ficha do RH
    const fichaGravada = colabEditando ? bancoDados.obterColaboradorPorId(colabEditando.id) || colabEditando : undefined;
    const mudouContrato =
      !!fichaGravada &&
      mudouOContrato(fichaGravada, {
        cargo: formColab.cargo.trim(),
        setor: formColab.setor,
        turno,
        cargaHorariaDiariaMinutos: formColab.cargaHorariaDiariaMinutos,
        trabalhaSabado: formColab.trabalhaSabado,
      });
    if (mudouContrato && !/^\d{4}-\d{2}-\d{2}$/.test(contratoValeDesde)) {
      exibirToast('Informe a partir de quando vale a mudança de contrato.', true);
      return;
    }

    if (colabEditando) {
      const res = await bancoDados.atualizarColaborador(colabEditando.id, {
        nome: formColab.nome.trim(),
        login: formColab.login.trim(),
        senha: formColab.senha.trim(),
        cargo: formColab.cargo.trim(),
        setor: formColab.setor,
        loja: formColab.loja,
        nivel: formColab.nivel,
        ramal: formColab.ramal.trim(),
        telefone: formColab.telefone.trim(),
        email: formColab.email.trim(),
        foto: formColab.foto.trim() || colabEditando.foto,
        // Vazio limpa a carga própria no banco: o turno volta a mandar
        cargaHorariaDiariaMinutos: formColab.cargaHorariaDiariaMinutos,
        turno,
        ...horario,
        trabalhaSabado: formColab.trabalhaSabado,
      }, mudouContrato ? { contratoValeDesde } : {});
      if (res.sucesso) {
        exibirToast(`Colaborador ${formColab.nome} atualizado com sucesso.`);
        setModalColabAberto(false);
      } else {
        exibirToast(res.erro || 'Falha ao atualizar.', true);
      }
    } else {
      const res = await bancoDados.criarColaborador({ ...formColab, turno, ...horario });
      if (res.sucesso) {
        setModalColabAberto(false);
        /*
          A senha de primeiro acesso é SORTEADA no banco
          (guardar_senha_de_ativacao) e só sai pela lista dos cupons. Quem
          cadastrou precisa dela agora, para entregar.
        */
        const lista = usandoNuvem() ? await nuvem.senhasParaEntregar() : null;
        const daPessoa = lista?.find((c) => c.colaborador_id === res.colaborador?.id);
        setAcessoCriado({
          nome: formColab.nome.trim(),
          login: formColab.login.trim(),
          senha: daPessoa?.senha ?? (usandoNuvem() ? null : SENHA_PADRAO_PRIMEIRO_ACESSO),
        });
        if (res.colaborador) setFichaAberta(res.colaborador);
      } else {
        exibirToast(res.erro || 'Falha ao cadastrar.', true);
      }
    }
  };

  // Confirmar exclusão de colaborador via modal in-app
  const confirmarExclusaoColaborador = async () => {
    if (!colabParaExcluir) return;
    const res = await bancoDados.removerColaborador(colabParaExcluir.id);
    if (res.sucesso) {
      // Limpa também o banco de horas, senão sobrariam registros sem dono
      servicoPonto.removerRegistrosDoColaborador(colabParaExcluir.id);
      exibirToast(`Colaborador "${colabParaExcluir.nome}" removido com sucesso.`);
      recarregar();
    } else {
      exibirToast(res.erro || 'Falha ao remover colaborador.', true);
    }
    setColabParaExcluir(null);
  };

  // Povoar colaboradores de exemplo
  const povoarExemplos = () => {
    const res = bancoDados.gerarColaboradoresExemplo();
    if (res.sucesso) {
      exibirToast(`${res.totalAdicionados} colaboradores de demonstração foram adicionados à rede.`);
      recarregar();
    } else {
      exibirToast(res.erro || 'Colaboradores de exemplo já cadastrados na base.', !!res.erro);
    }
  };

  // Limpar mantendo exclusivamente a conta Admin Elias
  const executarResetManterElias = () => {
    const res = bancoDados.limparColaboradoresManterAdmin();
    setModalResetUsuariosAberto(false);
    recarregar();
    exibirToast(
      res.sucesso
        ? 'Base redefinida com sucesso. Apenas o Administrador Elias está ativo no sistema.'
        : res.erro || 'Falha ao redefinir a base.',
      !res.sucesso
    );
  };

  // Restaurar integralmente os usuários de teste padrão da rede
  const executarRestaurarPadraoTeste = () => {
    const res = bancoDados.resetarColaboradoresParaPadraoExemplo();
    setModalResetUsuariosAberto(false);
    recarregar();
    exibirToast(
      res.sucesso
        ? `Equipe de testes restaurada com sucesso (${res.total} colaboradores na rede).`
        : res.erro || 'Falha ao restaurar a equipe de testes.',
      !res.sucesso
    );
  };

  // Confirmar exclusão de comunicado oficial via modal in-app
  const confirmarExclusaoAviso = async () => {
    if (!avisoParaExcluirId) return;
    const res = await bancoDados.removerAviso(avisoParaExcluirId);
    setAvisoParaExcluirId(null);
    recarregar();
    exibirToast(
      res.sucesso ? 'Comunicado oficial removido da rede.' : res.erro || 'Falha ao remover.',
      !res.sucesso
    );
  };

  // Salvar parâmetros do sistema
  const salvarParametros = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await bancoDados.salvarConfiguracoes(configuracoes);
    if (res.sucesso) {
      exibirToast('Configurações do sistema salvas com sucesso.');
    } else {
      exibirToast(res.erro || 'Falha ao salvar configurações.', true);
    }
  };

  // Salvar novo grupo oficial
  const salvarNovoGrupo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomeGrupo.trim()) {
      exibirToast('Informe o nome do canal.', true);
      return;
    }
    const res = bancoDados.criarGrupo({
      nome: nomeGrupo.trim(),
      descricao: descGrupo.trim(),
      participantesIds: colaboradores.map((c) => c.id),
      apenasGestoresPublicam: apenasGestoresGrupo,
    });
    if (res.sucesso && res.grupo) {
      exibirToast(`Canal "${res.grupo.nome}" criado com sucesso.`);
      setModalGrupoAberto(false);
      setNomeGrupo('');
      setDescGrupo('');
      aoAbrirConversa(res.grupo.id);
    } else {
      exibirToast(res.erro || 'Erro ao criar grupo.', true);
    }
  };

  // Salvar comunicado oficial
  const salvarComunicado = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await bancoDados.criarAvisoRede(formAviso);
    if (res.sucesso) {
      exibirToast('Comunicado oficial publicado na rede.');
      setModalAvisoAberto(false);
      setFormAviso({
        titulo: '',
        conteudo: '',
        prioridade: 'geral',
        lojaDestino: 'Todas',
        fixadoNoTopo: false,
      });
    } else {
      exibirToast(res.erro || 'Erro ao publicar.', true);
    }
  };

  // Exportar backup JSON
  const exportarBackup = () => {
    const jsonStr = bancoDados.exportarBackup();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_conecta_malachias_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    exibirToast('Arquivo de backup exportado.');
  };

  // Importar backup JSON
  const importarBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    const leitor = new FileReader();
    leitor.onload = (evento) => {
      const conteudo = evento.target?.result as string;
      const res = bancoDados.importarBackup(conteudo);
      if (res.sucesso) {
        exibirToast('Backup importado com sucesso!');
        recarregar();
      } else {
        exibirToast(res.erro || 'Arquivo de backup inválido ou corrompido.', true);
      }
    };
    leitor.readAsText(arquivo);
  };

  // Filtro de colaboradores
  const colaboradoresFiltrados = colaboradores.filter((c) => {
    if (buscaColab.trim()) {
      const termo = buscaColab.toLowerCase();
      const match =
        c.nome.toLowerCase().includes(termo) ||
        (c.login && c.login.toLowerCase().includes(termo)) ||
        c.cargo.toLowerCase().includes(termo) ||
        (c.ramal && c.ramal.includes(termo));
      if (!match) return false;
    }
    if (filtroLoja !== 'Todas' && c.loja !== filtroLoja) return false;
    if (filtroSetor !== 'Todos' && c.setor !== filtroSetor) return false;
    return true;
  });

  return (
    <div
      id="painel-administrativo-conecta"
      className="w-full h-full flex flex-col bg-[var(--c-canvas)] text-[var(--c-texto)] overflow-hidden"
    >
      {/* Toast Feedback */}
      {mensagemSucesso && (
        <div className="fixed top-4 right-4 z-50 bg-emerald-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-sm font-semibold animate-in fade-in slide-in-from-top-4">
          <CheckCircle2 className="w-5 h-5" />
          <span>{mensagemSucesso}</span>
        </div>
      )}
      {mensagemErro && (
        <div className="fixed top-4 right-4 z-50 bg-red-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 text-sm font-semibold animate-in fade-in slide-in-from-top-4">
          <AlertTriangle className="w-5 h-5" />
          <span>{mensagemErro}</span>
        </div>
      )}

      {/* Topo do Painel Administrativo — embutido no menu do RH, a moldura é a da tela */}
      {!soColaboradores && (<>
      <header className="bg-[var(--c-superficie)] border-b border-[var(--c-borda)] px-4 sm:px-6 py-4 flex-shrink-0 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-700 flex items-center justify-center text-white shadow-md">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-[var(--c-texto)] tracking-tight">
                Painel Administrativo CONECTA
              </h1>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 border border-indigo-500/20">
                Gestão Geral
              </span>
            </div>
            <p className="text-xs text-[var(--c-texto-3)]">
              Malachias Autopeças · Controle de Usuários, Lojas, Canais e Parâmetros
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden md:flex items-center gap-2 bg-[var(--c-superficie-2)] px-3 py-1.5 rounded-xl border border-[var(--c-borda)] text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span className="text-[var(--c-texto-2)]">Conectado como:</span>
            <strong className="text-[var(--c-texto)]">{colaboradorAtual.nome}</strong>
            <span className="text-[10px] text-indigo-600 font-bold bg-indigo-50 dark:bg-indigo-950/50 px-1.5 py-0.5 rounded">
              Nível {colaboradorAtual.nivel}
            </span>
          </div>

          <button
            type="button"
            id="botao-fechar-painel-adm"
            onClick={aoFechar}
            className="p-2 rounded-xl text-[var(--c-texto-3)] hover:text-[var(--c-texto)] hover:bg-[var(--c-superficie-2)] border border-[var(--c-borda)] transition-colors"
            title="Voltar ao Comunicador"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Menu Superior de Ferramentas / Abas ADM */}
      <div className="bg-[var(--c-superficie)] border-b border-[var(--c-borda)] px-4 sm:px-6 flex items-center gap-1 overflow-x-auto scrollbar-none flex-shrink-0">
        {abasPermitidas.map((tab) => {
          const Icone = tab.icone;
          const ativo = abaAtiva === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              id={`aba-adm-${tab.id}`}
              onClick={() => setAbaAtiva(tab.id as AbaAdmin)}
              className={`px-3.5 py-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-all whitespace-nowrap ${
                ativo
                  ? 'border-[var(--c-acento)] text-[var(--c-acento)]'
                  : 'border-transparent text-[var(--c-texto-3)] hover:text-[var(--c-texto)] hover:border-[var(--c-borda)]'
              }`}
            >
              <Icone className="w-4 h-4" />
              <span>{tab.rotulo}</span>
              {tab.contador !== undefined && (
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    ativo
                      ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                      : 'bg-[var(--c-superficie-2)] text-[var(--c-texto-3)]'
                  }`}
                >
                  {tab.contador}
                </span>
              )}
            </button>
          );
        })}
      </div>
      </>)}

      {/* Conteúdo Dinâmico da Aba Selecionada */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[var(--c-canvas)]">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* ================= ABA 1: COLABORADORES & ACESSOS ================= */}
          {abaAtiva === 'colaboradores' && (
            <div className="space-y-4">
              {/* Barra de Ações Rápidas */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--c-superficie)] p-4 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Quadro Geral de Colaboradores & Logins
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Gerencie credenciais, filiais de trabalho, ramais e níveis hierárquicos de acesso.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* A carga por planilha é outra aba do ADM: no cadastro do RH, não */}
                  {!soColaboradores && (<>
                  <button
                    type="button"
                    id="botao-ir-para-planilha"
                    onClick={() => setAbaAtiva('planilha')}
                    className="py-2 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                    title="Importar ou atualizar funcionários em lote com planilha Excel"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Subir Planilha Excel</span>
                  </button>

                  <button
                    type="button"
                    id="botao-baixar-modelo-rapido"
                    onClick={baixarPlanilhaModeloExcel}
                    className="py-2 px-3 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-canvas)] flex items-center gap-1.5 transition-all"
                    title="Baixar planilha modelo do Excel (.xlsx) com as colunas necessárias"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Baixar Modelo (.xlsx)</span>
                  </button>
                  </>)}

                  {usandoNuvem() && (
                    <button
                      type="button"
                      id="botao-cupons-de-acesso"
                      onClick={imprimirCuponsDeAcesso}
                      disabled={gerandoCupons}
                      className="py-2 px-3 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-xs font-semibold text-[var(--c-texto)] hover:bg-[var(--c-canvas)] flex items-center gap-1.5 transition-all disabled:opacity-50"
                      title="Login e senha de primeiro acesso de quem ainda não entrou, para recortar e entregar"
                    >
                      <Printer className="w-3.5 h-3.5 text-[var(--c-acento)]" />
                      <span>{gerandoCupons ? 'Gerando…' : 'Cupons de primeiro acesso'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    id="botao-novo-colaborador"
                    onClick={abrirModalNovoColab}
                    className="py-2 px-3.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 shadow-sm transition-all"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>+ Novo Colaborador</span>
                  </button>

                  {ehTi && (
                  <button
                    type="button"
                    id="botao-resetar-usuarios-teste"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setModalResetUsuariosAberto(true);
                    }}
                    className="py-2 px-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    title="Resetar, restaurar ou limpar os colaboradores de teste do sistema"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
                    <span>Resetar Usuários Teste</span>
                  </button>
                  )}
                </div>
              </div>

              {/* Filtros e Busca */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--c-texto-3)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Buscar por nome, login, cargo ou ramal..."
                    value={buscaColab}
                    onChange={(e) => setBuscaColab(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)] placeholder-[var(--c-texto-3)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  />
                </div>

                <div>
                  <select
                    value={filtroLoja}
                    onChange={(e) => setFiltroLoja(e.target.value as Loja | 'Todas')}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  >
                    <option value="Todas">Todas as Lojas (Rede)</option>
                    {LOJAS_TODAS.map((l) => (
                      <option key={l} value={l}>
                        Loja: {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <select
                    value={filtroSetor}
                    onChange={(e) => setFiltroSetor(e.target.value as Setor | 'Todos')}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  >
                    <option value="Todos">Todos os Setores</option>
                    {SETORES_TODOS.map((s) => (
                      <option key={s} value={s}>
                        Setor: {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Tabela de Colaboradores */}
              <div className="bg-[var(--c-superficie)] rounded-2xl border border-[var(--c-borda)] shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--c-superficie-2)] border-b border-[var(--c-borda)] text-[var(--c-texto-3)] font-semibold uppercase tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Colaborador</th>
                        <th className="py-3 px-3">Login / Senha</th>
                        <th className="py-3 px-3">Loja / Filial</th>
                        <th className="py-3 px-3">Setor</th>
                        <th className="py-3 px-3">Ramal</th>
                        <th className="py-3 px-3">Nível Hierárquico</th>
                        <th className="py-3 px-4 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--c-borda)] text-[var(--c-texto)]">
                      {colaboradoresFiltrados.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-[var(--c-texto-3)]">
                            Nenhum colaborador encontrado com os filtros atuais.
                          </td>
                        </tr>
                      ) : (
                        colaboradoresFiltrados.map((colab) => {
                          const ehAdminPrincipal = colab.id === 'colab-admin-elias';
                          return (
                            <tr key={colab.id} className="hover:bg-[var(--c-superficie-2)] transition-colors">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setColaboradorParaAlterarFoto(colab)}
                                    className="group/foto relative w-9 h-9 rounded-full overflow-hidden bg-white border border-[var(--c-borda)] flex-shrink-0 flex items-center justify-center font-bold text-xs cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all text-left"
                                    title="Clique para alterar a foto ou redefinir para a logo"
                                  >
                                    <img
                                      src={colab.foto || FOTO_PADRAO_LOGO_EMPRESA}
                                      alt={colab.nome}
                                      className="w-full h-full object-cover"
                                      referrerPolicy="no-referrer"
                                    />
                                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/foto:opacity-100 transition-opacity flex items-center justify-center text-white">
                                      <Camera className="w-3.5 h-3.5" />
                                    </div>
                                  </button>
                                  <div>
                                    <div className="font-bold flex items-center gap-1.5">
                                      <span>{colab.nome}</span>
                                      {ehAdminPrincipal && (
                                        <span className="text-[9px] bg-indigo-500/10 text-indigo-600 font-mono px-1 rounded font-bold border border-indigo-500/20">
                                          ADMIN MESTRE
                                        </span>
                                      )}
                                    </div>
                                    <span className="text-[11px] text-[var(--c-texto-3)] block">
                                      {colab.cargo}
                                    </span>
                                  </div>
                                </div>
                              </td>

                              <td className="py-3 px-3 font-mono">
                                <div className="text-[var(--c-texto)] font-semibold">
                                  {colab.login || '—'}
                                </div>
                                {/* No modo rede a senha vive na autenticação e
                                    ninguém a lê, nem o administrador. O que
                                    interessa aqui é se o acesso já foi ativado. */}
                                {usandoNuvem() ? (
                                  <span className="text-[10px] text-[var(--c-texto-3)]">
                                    Senha definida pelo colaborador
                                  </span>
                                ) : (
                                  <span className="text-[10px] text-[var(--c-texto-3)]">
                                    Senha: {colab.senha || SENHA_PADRAO_PRIMEIRO_ACESSO}
                                  </span>
                                )}
                              </td>

                              <td className="py-3 px-3">
                                <span className="px-2 py-0.5 rounded-full bg-[var(--c-canvas)] border border-[var(--c-borda)] font-medium text-[11px]">
                                  {colab.loja}
                                </span>
                              </td>

                              <td className="py-3 px-3 font-medium text-[11px] text-[var(--c-texto-2)]">
                                {colab.setor}
                              </td>

                              <td className="py-3 px-3 font-mono font-bold text-emerald-600">
                                {colab.ramal ? `Ramal ${colab.ramal}` : '—'}
                              </td>

                              <td className="py-3 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                    colab.nivel >= NIVEL_TI
                                      ? 'bg-purple-500/10 text-purple-600 border border-purple-500/20'
                                      : colab.nivel === NIVEL_GERENTE
                                      ? 'bg-blue-500/10 text-blue-600 border border-blue-500/20'
                                      : colab.nivel === 2
                                      ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                                      : 'bg-zinc-500/10 text-zinc-600 border border-zinc-500/20'
                                  }`}
                                >
                                  {colab.nivel} · {ROTULO_NIVEL[colab.nivel] || 'Colaborador'}
                                </span>
                              </td>

                              <td className="py-3 px-4 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setColaboradorParaAlterarFoto(colab)}
                                    className="p-1.5 rounded-lg hover:bg-blue-500/10 text-[var(--c-texto-2)] hover:text-blue-600 transition-colors"
                                    title="Alterar Foto / Usar Logo Padrão"
                                  >
                                    <Camera className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => abrirModalEditarColab(colab)}
                                    className="p-1.5 rounded-lg hover:bg-[var(--c-canvas)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)] transition-colors"
                                    title="Editar Dados e Acesso"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>

                                  {!ehAdminPrincipal && ehTi && (
                                    <button
                                      type="button"
                                      onClick={() => setColabParaExcluir({ id: colab.id, nome: colab.nome })}
                                      className="p-1.5 rounded-lg hover:bg-red-500/10 text-[var(--c-texto-3)] hover:text-red-600 transition-colors"
                                      title="Remover Colaborador"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ================= ABA: SUBIR PLANILHA EXCEL ================= */}
          {abaAtiva === 'planilha' && (
            <ImportacaoPlanilhaFuncionarios
              colaboradoresAtuais={colaboradores}
              aoConcluirImportacao={(msg) => {
                exibirToast(msg);
                recarregar();
              }}
              aoIrParaColaboradores={() => setAbaAtiva('colaboradores')}
            />
          )}

          {/* ================= ABA 2: LOJAS & UNIDADES ================= */}
          {abaAtiva === 'lojas' && (
            <div className="space-y-4">
              <div className="bg-[var(--c-superficie)] p-4 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <h2 className="text-sm font-bold text-[var(--c-texto)]">
                  Rede de Lojas Malachias Autopeças (5 Unidades)
                </h2>
                <p className="text-xs text-[var(--c-texto-3)]">
                  Estrutura operacional física interligada pelo canal de dados central.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    nome: 'Pirassununga',
                    tipo: 'Matriz Principal & Doca Central',
                    endereco: 'Av. Painguás, 1200 - Centro, Pirassununga - SP',
                    telefone: '(19) 3561-1000',
                    ramalGeral: '100',
                    gerente: 'Carlos Malachias / Elias (Admin)',
                    grupoId: 'grupo-loja-pirassununga',
                  },
                  {
                    nome: 'Porto Ferreira',
                    tipo: 'Filial 01',
                    endereco: 'Rua Dona Balbina, 450 - Centro, Porto Ferreira - SP',
                    telefone: '(19) 3581-2000',
                    ramalGeral: '200',
                    gerente: 'Roberto Fagundes',
                    grupoId: 'grupo-loja-porto-ferreira',
                  },
                  {
                    nome: 'Palmeiras',
                    tipo: 'Filial 02',
                    endereco: 'Rua XV de Novembro, 310 - Centro, Santa Cruz das Palmeiras - SP',
                    telefone: '(19) 3672-3000',
                    ramalGeral: '300',
                    gerente: 'Lucas Mendonça',
                    grupoId: 'grupo-loja-palmeiras',
                  },
                  {
                    nome: 'Descalvado',
                    tipo: 'Filial 03',
                    endereco: 'Av. Guerino Oswaldo, 780 - Centro, Descalvado - SP',
                    telefone: '(19) 3583-4000',
                    ramalGeral: '400',
                    gerente: 'Fernanda Alves',
                    grupoId: 'grupo-loja-descalvado',
                  },
                  {
                    nome: 'Santa Rita',
                    tipo: 'Filial 04',
                    endereco: 'Rua Inácio Ribeiro, 220 - Centro, Santa Rita do Passa Quatro - SP',
                    telefone: '(19) 3582-5000',
                    ramalGeral: '500',
                    gerente: 'André Villanova',
                    grupoId: 'grupo-loja-santa-rita',
                  },
                  {
                    nome: 'Rede',
                    tipo: 'Operações Corporativas & SAC',
                    endereco: 'Central Integrada Malachias',
                    telefone: '(19) 3561-9900',
                    ramalGeral: '900',
                    gerente: 'Vanessa Toledo / Marcelo Guimarães',
                    grupoId: 'grupo-avisos-da-rede',
                  },
                ].map((loja) => {
                  const qtdColabs = colaboradores.filter((c) => c.loja === loja.nome).length;
                  return (
                    <div
                      key={loja.nome}
                      className="p-5 rounded-2xl bg-[var(--c-superficie)] border border-[var(--c-borda)] shadow-sm flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-base font-black text-[var(--c-texto)]">
                            {loja.nome}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                            {loja.tipo}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--c-texto-3)] mb-4">{loja.endereco}</p>

                        <div className="space-y-2 text-xs border-t border-[var(--c-borda)] pt-3">
                          <div className="flex items-center justify-between text-[var(--c-texto-2)]">
                            <span>Telefone Central:</span>
                            <strong className="text-[var(--c-texto)]">{loja.telefone}</strong>
                          </div>
                          <div className="flex items-center justify-between text-[var(--c-texto-2)]">
                            <span>Ramal Matriz:</span>
                            <span className="font-mono text-emerald-600 font-bold">{loja.ramalGeral}</span>
                          </div>
                          <div className="flex items-center justify-between text-[var(--c-texto-2)]">
                            <span>Responsável:</span>
                            <strong className="text-[var(--c-texto)]">{loja.gerente}</strong>
                          </div>
                          <div className="flex items-center justify-between text-[var(--c-texto-2)]">
                            <span>Colaboradores na Loja:</span>
                            <span className="font-bold text-[var(--c-acento)]">{qtdColabs} cadastrados</span>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[var(--c-borda)] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            bancoDados.garantirGruposDoSistemaPara(colaboradorAtual.id);
                            aoAbrirConversa(loja.grupoId);
                            aoFechar();
                          }}
                          className="w-full py-2 rounded-xl bg-[var(--c-superficie-2)] hover:bg-[var(--c-acento)] hover:text-[var(--c-sobre-acento)] text-xs font-bold text-[var(--c-texto)] border border-[var(--c-borda)] transition-all flex items-center justify-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Abrir Canal da Loja</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= ABA 3: CANAIS & GRUPOS ================= */}
          {abaAtiva === 'canais' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--c-superficie)] p-4 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Canais e Grupos de Comunicação
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Canais operacionais por loja, setor e transmissões de diretoria.
                  </p>
                </div>

                <button
                  type="button"
                  id="botao-criar-canal-oficial"
                  onClick={() => setModalGrupoAberto(true)}
                  className="py-2 px-3.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 shadow-sm transition-all self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Criar Novo Canal da Rede</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {bancoDados.obterGrupos().map((grupo) => (
                  <div
                    key={grupo.id}
                    className="p-4 rounded-2xl bg-[var(--c-superficie)] border border-[var(--c-borda)] shadow-sm flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="font-bold text-sm text-[var(--c-texto)] truncate">
                          {grupo.nome}
                        </span>
                        {grupo.ehSistemaPadrao && (
                          <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 border border-blue-500/20">
                            Oficial
                          </span>
                        )}
                        {grupo.apenasGestoresPublicam && (
                          <span className="text-[9px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 border border-amber-500/20">
                            Só Gestão Publica
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--c-texto-3)] line-clamp-2">
                        {grupo.descricao || 'Canal operacional da rede Malachias Autopeças.'}
                      </p>
                      <span className="text-[11px] text-[var(--c-texto-2)] font-mono block mt-2">
                        {grupo.participantesIds.length} participantes vinculados
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          aoAbrirConversa(grupo.id);
                          aoFechar();
                        }}
                        className="p-2 rounded-xl bg-[var(--c-superficie-2)] hover:bg-[var(--c-canvas)] text-[var(--c-texto)] border border-[var(--c-borda)] text-xs font-bold transition-all flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Abrir</span>
                      </button>
                      {/* Excluir para todos: só o TI, e nunca um canal oficial */}
                      {bancoDados.podeExcluirConversaParaTodos(grupo) && (
                        <button
                          type="button"
                          id={`excluir-grupo-${grupo.id}`}
                          onClick={() => setGrupoParaExcluir({ id: grupo.id, nome: grupo.nome })}
                          className="p-2 rounded-xl text-red-600 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition-all"
                          title="Excluir o grupo para todos"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ================= ABA 4: COMUNICADOS OFICIAIS ================= */}
          {abaAtiva === 'avisos' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--c-superficie)] p-4 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Central de Comunicados & Avisos Corporativos
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Envie comunicados gerais, alertas urgentes ou procedimentos operacionais para todas as lojas.
                  </p>
                </div>

                <button
                  type="button"
                  id="botao-novo-comunicado-adm"
                  onClick={() => setModalAvisoAberto(true)}
                  className="py-2 px-3.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold flex items-center gap-1.5 hover:brightness-110 shadow-sm transition-all self-start sm:self-auto"
                >
                  <Megaphone className="w-4 h-4" />
                  <span>+ Publicar Comunicado Oficial</span>
                </button>
              </div>

              <div className="space-y-3">
                {avisos.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--c-texto-3)] bg-[var(--c-superficie)] rounded-2xl border border-[var(--c-borda)]">
                    Nenhum comunicado ativo no momento.
                  </div>
                ) : (
                  avisos.map((aviso) => (
                    <div
                      key={aviso.id}
                      className={`p-5 rounded-2xl bg-[var(--c-superficie)] border shadow-sm ${
                        aviso.prioridade === 'urgente'
                          ? 'border-red-500/40'
                          : aviso.prioridade === 'atencao'
                          ? 'border-amber-500/40'
                          : 'border-[var(--c-borda)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              aviso.prioridade === 'urgente'
                                ? 'bg-red-500/10 text-red-600'
                                : aviso.prioridade === 'atencao'
                                ? 'bg-amber-500/10 text-amber-600'
                                : 'bg-blue-500/10 text-blue-600'
                            }`}
                          >
                            Prioridade: {aviso.prioridade}
                          </span>
                          <span className="text-xs text-[var(--c-texto-3)]">
                            Destino: {aviso.lojaDestino}
                          </span>
                          {aviso.fixadoNoTopo && (
                            <span className="text-[10px] bg-amber-500/10 text-amber-600 font-bold px-1.5 py-0.2 rounded">
                              📌 Fixado
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => bancoDados.alternarFixadoAviso(aviso.id)}
                            className="text-xs text-[var(--c-texto-3)] hover:text-[var(--c-texto)] underline"
                          >
                            {aviso.fixadoNoTopo ? 'Desafixar' : 'Fixar no topo'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAvisoParaExcluirId(aviso.id)}
                            className="text-xs text-red-500 hover:text-red-700 p-1"
                            title="Remover comunicado"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-[var(--c-texto)] mb-1">
                        {aviso.titulo}
                      </h3>
                      <p className="text-xs text-[var(--c-texto-2)] leading-relaxed whitespace-pre-line mb-3">
                        {aviso.conteudo}
                      </p>

                      <div className="flex items-center justify-between text-[11px] text-[var(--c-texto-3)] pt-2 border-t border-[var(--c-borda)]">
                        <span>
                          Autor: <strong>{aviso.autorNome}</strong> ({aviso.autorCargo}) · {aviso.horaFormatada}
                        </span>
                        <span>
                          {aviso.lidoPorIds.length} leituras · {aviso.confirmacoesIds.length} confirmações de ciência
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ================= ABA 5: PARÂMETROS & RÁDIO PTT ================= */}
          {abaAtiva === 'parametros' && (
            <form onSubmit={salvarParametros} className="space-y-4">
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Parâmetros Globais do CONECTA
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Ajuste as permissões de grupo e as políticas da rede.
                  </p>
                </div>

                <div className="space-y-4 text-xs">
                  {/* Nome da Empresa */}
                  <div>
                    <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1.5">
                      Nome da Organização
                    </label>
                    <input
                      type="text"
                      value={configuracoes.nomeEmpresa}
                      onChange={(e) =>
                        setConfiguracoes({ ...configuracoes, nomeEmpresa: e.target.value })
                      }
                      className="w-full max-w-md px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)]"
                    />
                  </div>



                  {/* Criação de Grupos por Operadores */}
                  <div className="flex items-center justify-between max-w-md p-3 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)]">
                    <div>
                      <span className="font-bold text-[var(--c-texto)] block">
                        Permitir que Nível 1 crie novos grupos
                      </span>
                      <span className="text-[11px] text-[var(--c-texto-3)]">
                        Por padrão desativado: apenas supervisores (2+) e gestão organizam os canais.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={configuracoes.permitirCriacaoGruposPorOperadores}
                      onChange={(e) =>
                        setConfiguracoes({
                          ...configuracoes,
                          permitirCriacaoGruposPorOperadores: e.target.checked,
                        })
                      }
                      className="w-5 h-5 rounded text-[var(--c-acento)]"
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--c-borda)]">
                  <button
                    type="submit"
                    id="botao-salvar-parametros-adm"
                    className="py-2.5 px-5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] font-bold text-xs hover:brightness-110 shadow-sm transition-all"
                  >
                    Salvar Parâmetros
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ================= ABA 6: AUDITORIA & LOGS ================= */}
          {abaAtiva === 'auditoria' && (
            <div className="space-y-4">
              <div className="bg-[var(--c-superficie)] p-4 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <h2 className="text-sm font-bold text-[var(--c-texto)]">
                  Trilha de Auditoria & Segurança do Sistema
                </h2>
                <p className="text-xs text-[var(--c-texto-3)]">
                  Histórico de ações administrativas, cadastros e acessos registrados em tempo real.
                </p>
              </div>

              <div className="bg-[var(--c-superficie)] rounded-2xl border border-[var(--c-borda)] shadow-sm divide-y divide-[var(--c-borda)] overflow-hidden">
                {auditoria.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[var(--c-texto-3)]">
                    Nenhum registro de auditoria gravado ainda.
                  </div>
                ) : (
                  auditoria.map((reg) => (
                    <div key={reg.id} className="p-3.5 flex items-start gap-3 text-xs">
                      <div className="w-8 h-8 rounded-lg bg-[var(--c-superficie-2)] border border-[var(--c-borda)] flex items-center justify-center text-[var(--c-texto-2)] flex-shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-0.5">
                          <strong className="text-[var(--c-texto)] font-bold truncate">
                            {reg.acao}
                          </strong>
                          <span className="font-mono text-[10px] text-[var(--c-texto-3)]">
                            {reg.dataHora}
                          </span>
                        </div>
                        <p className="text-[var(--c-texto-2)] text-[11px]">{reg.detalhes}</p>
                        <span className="text-[10px] text-[var(--c-texto-3)] font-mono block mt-1">
                          Responsável: {reg.usuarioNome} · Categoria: {reg.categoria}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ================= ABA 7: BACKUP & DADOS ================= */}
          {/* Quais telas cada nível enxerga — o lugar de configurar, em vez
              de espalhar regra de nível por dez componentes */}
          {abaAtiva === 'permissoes' && (
            <PainelPermissoes
              colaboradorAtual={colaboradorAtual}
              configuracoes={configuracoes}
            />
          )}

          {abaAtiva === 'banco' && (
            <div className="space-y-4">
              {/* O que existe hoje no banco */}
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--c-texto)]">O que está guardado</h2>
                    <p className="text-xs text-[var(--c-texto-3)]">
                      Contagem da rede inteira, direto do banco.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={carregarUsoDoBanco}
                    disabled={carregandoUso}
                    className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)] disabled:opacity-50 cursor-pointer"
                  >
                    {carregandoUso ? 'Consultando…' : 'Atualizar'}
                  </button>
                </div>

                {!usandoNuvem() ? (
                  <p className="text-xs text-amber-600">
                    Sistema em modo local: não há banco da rede para consultar.
                  </p>
                ) : !usoBanco ? (
                  <p className="text-xs text-[var(--c-texto-3)]">
                    {carregandoUso ? 'Consultando o banco…' : 'Não foi possível ler os números.'}
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        { rotulo: 'Mensagens', valor: usoBanco.mensagens },
                        { rotulo: 'Com arquivo', valor: usoBanco.comArquivo },
                        { rotulo: 'Fotos', valor: usoBanco.imagens },
                        { rotulo: 'Recados de voz', valor: usoBanco.audios },
                      ].map((item) => (
                        <div
                          key={item.rotulo}
                          className="p-3 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)]"
                        >
                          <span className="block text-lg font-bold text-[var(--c-texto)]">
                            {item.valor.toLocaleString('pt-BR')}
                          </span>
                          <span className="text-[11px] text-[var(--c-texto-3)] leading-tight block">
                            {item.rotulo}
                          </span>
                        </div>
                      ))}
                    </div>

                    <p className="text-[11px] text-[var(--c-texto-3)] mt-3 leading-relaxed">
                      {usoBanco.mensagemMaisAntiga ? (
                        <>
                          Histórico desde{' '}
                          <strong className="text-[var(--c-texto-2)]">
                            {new Date(usoBanco.mensagemMaisAntiga).toLocaleDateString('pt-BR')}
                          </strong>
                          .{' '}
                        </>
                      ) : null}
                      O banco de horas tem{' '}
                      <strong className="text-[var(--c-texto-2)]">
                        {usoBanco.registrosPonto.toLocaleString('pt-BR')}
                      </strong>{' '}
                      marcações de ponto — que nenhuma limpeza toca.
                    </p>
                  </>
                )}
              </div>

              {/* A regra de guarda */}
              {/*
                O PERÍODO DE TESTE fica junto da guarda do histórico porque
                as duas são regras da REDE INTEIRA, ligadas aqui e valendo
                para as 88 pessoas. Uma tela própria para um interruptor
                seria mais um lugar para procurar.
              */}
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-[var(--c-texto)]">
                      Período de teste
                    </h2>
                    <p className="text-xs text-[var(--c-texto-3)] leading-relaxed">
                      Mostra uma faixa no alto da tela de todo mundo dizendo que o sistema está
                      em teste, com um botão para avisar você. Quem encontra um defeito e não
                      sabe que é teste conclui que é assim mesmo — e o defeito nunca chega até
                      aqui. Desligue quando os testes terminarem.
                    </p>
                  </div>

                  <button
                    type="button"
                    id="botao-periodo-de-teste"
                    onClick={() => alternarPeriodoDeTeste(!configuracoes.emPeriodoDeTeste)}
                    className={`flex-shrink-0 w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
                      configuracoes.emPeriodoDeTeste
                        ? 'bg-amber-500'
                        : 'bg-[var(--c-borda-forte)]'
                    }`}
                    aria-label={
                      configuracoes.emPeriodoDeTeste
                        ? 'Desligar o período de teste'
                        : 'Ligar o período de teste'
                    }
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        configuracoes.emPeriodoDeTeste ? 'translate-x-5' : ''
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Regra de guarda do histórico
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Passado o prazo, a mensagem antiga é apagada por inteiro: texto, foto,
                    recado de voz e documento. A conversa passa a começar na data de corte.
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1.5">
                      Guardar conversas por
                    </label>
                    <select
                      value={configuracoes.mesesHistoricoConversas ?? 2}
                      onChange={(e) => salvarRegraDeLimpeza(Number(e.target.value))}
                      className="px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)] cursor-pointer"
                    >
                      <option value={0}>Não limpar (guardar tudo)</option>
                      <option value={1}>1 mês</option>
                      <option value={2}>2 meses</option>
                      <option value={3}>3 meses</option>
                      <option value={6}>6 meses</option>
                      <option value={12}>12 meses</option>
                    </select>
                  </div>

                  <div className="text-[11px] text-[var(--c-texto-3)] pb-2">
                    {configuracoes.ultimaLimpezaConversas ? (
                      <>
                        Última limpeza em{' '}
                        <strong className="text-[var(--c-texto-2)]">
                          {new Date(configuracoes.ultimaLimpezaConversas).toLocaleDateString('pt-BR')}
                        </strong>
                      </>
                    ) : (
                      'Ainda não houve limpeza.'
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)]">
                  <p className="text-[11px] text-[var(--c-texto-3)] leading-relaxed">
                    <strong className="text-[var(--c-texto-2)]">Nunca são apagados:</strong> ponto e
                    banco de horas, cadastro de colaboradores, comunicados da rede, códigos das
                    lojas e auditoria. A limpeza alcança apenas o histórico de conversas.
                  </p>
                </div>

                <p className="text-[11px] text-[var(--c-texto-3)]">
                  A limpeza roda sozinha uma vez por dia, quando um Administrador abre o sistema.
                </p>
              </div>

              {/* Limpeza avulsa */}
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm space-y-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Limpar agora, até uma data
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Para liberar espaço sem esperar a regra. Remove as imagens anteriores à data
                    escolhida.
                  </p>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1.5">
                      Apagar mensagens anteriores a
                    </label>
                    <input
                      type="date"
                      value={dataLimpezaManual}
                      max={new Date(Date.now() - 86400000).toISOString().slice(0, 10)}
                      onChange={(e) => setDataLimpezaManual(e.target.value)}
                      className="px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!dataLimpezaManual || limpando || !usandoNuvem()}
                    onClick={() => setConfirmandoLimpeza(true)}
                    className="py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {limpando ? 'Apagando…' : 'Apagar histórico'}
                  </button>
                </div>
              </div>

              {/* Confirmacao: a acao nao tem volta */}
              {confirmandoLimpeza && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                  <div className="bg-[var(--c-superficie)] rounded-2xl border border-[var(--c-borda)] shadow-xl max-w-sm w-full p-5 space-y-3">
                    <h3 className="text-sm font-bold text-[var(--c-texto)]">
                      Apagar as mensagens anteriores a{' '}
                      {dataLimpezaManual.split('-').reverse().join('/')}?
                    </h3>
                    <p className="text-xs text-[var(--c-texto-3)] leading-relaxed">
                      Sai tudo dessas conversas: texto, fotos, recados de voz e documentos. Ponto,
                      cadastros, comunicados e auditoria ficam intactos. Depois de confirmar{' '}
                      <strong className="text-[var(--c-texto-2)]">não há como recuperar</strong>.
                    </p>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setConfirmandoLimpeza(false)}
                        className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={executarLimpezaManual}
                        disabled={limpando}
                        className="py-2 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {limpando ? 'Limpando…' : 'Confirmar'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {abaAtiva === 'backup' && (
            <div className="space-y-4">
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm space-y-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Backup e Restauração de Dados
                  </h2>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Exporte uma cópia completa de segurança de todos os colaboradores, mensagens e comunicados.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="p-4 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] space-y-2">
                    <span className="font-bold text-xs text-[var(--c-texto)] block">
                      Exportar Cópia de Segurança (JSON)
                    </span>
                    <p className="text-[11px] text-[var(--c-texto-3)]">
                      Gera um arquivo com todos os dados atuais do CONECTA para preservação externa.
                    </p>
                    <button
                      type="button"
                      id="botao-exportar-backup-adm"
                      onClick={exportarBackup}
                      className="w-full mt-2 py-2 px-3 rounded-lg bg-[var(--c-superficie-2)] hover:bg-[var(--c-acento)] hover:text-[var(--c-sobre-acento)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] flex items-center justify-center gap-2 transition-all"
                    >
                      <Download className="w-4 h-4" />
                      <span>Baixar Arquivo de Backup</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] space-y-2">
                    <span className="font-bold text-xs text-[var(--c-texto)] block">
                      Restaurar a partir de Arquivo (JSON)
                    </span>
                    <p className="text-[11px] text-[var(--c-texto-3)]">
                      Selecione um arquivo de backup previamente gerado para restaurar os dados do sistema.
                    </p>
                    <label
                      htmlFor="input-restaurar-backup"
                      className="w-full mt-2 py-2 px-3 rounded-lg bg-[var(--c-superficie-2)] hover:bg-[var(--c-superficie)] border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto)] flex items-center justify-center gap-2 transition-all cursor-pointer text-center"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Carregar Arquivo JSON</span>
                      <input
                        id="input-restaurar-backup"
                        type="file"
                        accept=".json"
                        onChange={importarBackup}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Redefinição e Gestão de Usuários de Teste */}
              <div className="bg-[var(--c-superficie)] p-5 rounded-2xl border border-[var(--c-borda)] shadow-sm space-y-4">
                <div className="flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-amber-500" />
                  <h2 className="text-sm font-bold text-[var(--c-texto)]">
                    Gerenciamento e Reset de Usuários de Teste
                  </h2>
                </div>
                <p className="text-xs text-[var(--c-texto-3)]">
                  Redefina a base de dados rapidamente: restaure todos os usuários de teste padrão nas 5 filiais ou limpe a base mantendo exclusivamente o Administrador Geral Elias.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="p-4 rounded-xl bg-[var(--c-canvas)] border border-amber-500/20 space-y-2">
                    <span className="font-bold text-xs text-[var(--c-texto)] flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Restaurar Equipe Completa de Demonstração
                    </span>
                    <p className="text-[11px] text-[var(--c-texto-3)]">
                      Restaura todos os 20+ colaboradores de teste nas 5 filiais da rede com senhas padrão e cargos pré-configurados.
                    </p>
                    <button
                      type="button"
                      id="botao-restaurar-equipe-teste-backup"
                      onClick={executarRestaurarPadraoTeste}
                      className="w-full mt-2 py-2 px-3 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-xs font-bold text-amber-700 dark:text-amber-300 flex items-center justify-center gap-2 transition-all"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar Usuários Teste</span>
                    </button>
                  </div>

                  <div className="p-4 rounded-xl bg-[var(--c-canvas)] border border-red-500/20 space-y-2">
                    <span className="font-bold text-xs text-[var(--c-texto)] flex items-center gap-1.5">
                      <UserMinus className="w-3.5 h-3.5 text-red-500" />
                      Limpar Base (Manter Apenas Elias)
                    </span>
                    <p className="text-[11px] text-[var(--c-texto-3)]">
                      Remove todos os usuários mock e deixa o sistema com acesso exclusivo do Administrador Elias, pronto para importação via Excel.
                    </p>
                    <button
                      type="button"
                      id="botao-limpar-manter-elias-backup"
                      onClick={executarResetManterElias}
                      className="w-full mt-2 py-2 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-xs font-bold text-red-600 dark:text-red-400 flex items-center justify-center gap-2 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Limpar (Manter Só Elias)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================= MODAL: NOVO/EDITAR COLABORADOR ================= */}
      {modalColabAberto && (
        <div
          id="modal-cadastro-colaborador"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-[var(--c-superficie)] w-full max-w-md rounded-2xl max-h-[90dvh] flex flex-col overflow-hidden border border-[var(--c-borda)] shadow-2xl animate-in zoom-in-95">
            <div className="p-4 border-b border-[var(--c-borda)] flex items-center justify-between">
              <h3 className="font-black text-sm text-[var(--c-texto)]">
                {colabEditando ? 'Editar Colaborador' : 'Novo Colaborador'}
              </h3>
              <button
                type="button"
                onClick={() => setModalColabAberto(false)}
                className="text-[var(--c-texto-3)] hover:text-[var(--c-texto)] p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarColaborador} className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs">
              {/* Foto do Colaborador */}
              <div className="p-3 bg-[var(--c-canvas)] rounded-xl border border-[var(--c-borda)] flex items-center gap-3.5">
                <div className="relative w-14 h-14 rounded-full overflow-hidden bg-white border border-[var(--c-borda)] flex-shrink-0 flex items-center justify-center shadow-xs">
                  <img
                    src={formColab.foto || FOTO_PADRAO_LOGO_EMPRESA}
                    alt="Foto do colaborador"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className="font-bold text-[var(--c-texto)] text-xs">Foto de Exibição</span>
                    {(!formColab.foto || formColab.foto === FOTO_PADRAO_LOGO_EMPRESA) ? (
                      <span className="text-[10px] bg-blue-500/10 text-blue-600 font-bold px-1.5 py-0.5 rounded border border-blue-500/20">
                        Logo Oficial (Padrão)
                      </span>
                    ) : (
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-600 font-bold px-1.5 py-0.5 rounded border border-emerald-500/20">
                        Foto Personalizada
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <label className="cursor-pointer py-1 px-2.5 rounded-lg bg-[var(--c-superficie)] hover:bg-[var(--c-borda)] border border-[var(--c-borda)] text-[11px] font-semibold text-[var(--c-texto)] flex items-center gap-1 transition-all">
                      <Upload className="w-3 h-3 text-blue-600" />
                      <span>Carregar Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const arq = e.target.files?.[0];
                          if (arq) processarArquivoFotoForm(arq);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {formColab.foto !== FOTO_PADRAO_LOGO_EMPRESA && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormColab((prev) => ({ ...prev, foto: FOTO_PADRAO_LOGO_EMPRESA }));
                          exibirToast('Foto redefinida para o Logo da Malachias.');
                        }}
                        className="py-1 px-2 rounded-lg text-[11px] font-semibold text-amber-600 hover:text-amber-700 hover:bg-amber-500/10 border border-amber-500/20 flex items-center gap-1 transition-all"
                        title="Restaurar para a logo oficial"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Usar Logo Malachias</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Nome */}
              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={formColab.nome}
                  onChange={(e) => setFormColab({ ...formColab, nome: e.target.value })}
                  placeholder="Ex: Carlos Eduardo Silveira"
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                />
              </div>

              {/* Login e Senha */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Login de Acesso *
                  </label>
                  <input
                    type="text"
                    required
                    value={formColab.login}
                    onChange={(e) => setFormColab({ ...formColab, login: e.target.value })}
                    placeholder="Ex: carloseduardo"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Senha Inicial
                  </label>

                  {/* No modo rede o administrador não define senha de ninguém:
                      o banco sorteia a de primeiro acesso de cada pessoa
                      (senha-de-ativacao-aleatoria.sql), e ela vai no cupom. */}
                  {usandoNuvem() ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="w-full px-3 py-2 rounded-xl bg-[var(--c-superficie-2)] border border-[var(--c-borda)] text-[11px] text-[var(--c-texto-3)] leading-snug">
                        Recebe uma senha de primeiro acesso sorteada pelo sistema, entregue no{' '}
                        <strong className="text-[var(--c-texto-2)]">cupom de primeiro acesso</strong>, e cria a
                        própria senha na primeira entrada.
                      </div>

                      {/* SÓ AO EDITAR, e nunca sobre si mesmo: quem reseta a
                          própria conta se desloga e volta ao primeiro acesso.
                          Em cadastro novo não há o que resetar. */}
                      {colabEditando && colabEditando.id !== colaboradorAtual.id && (
                        <>
                          {!confirmandoReset ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAvisoReset(null);
                                setConfirmandoReset(true);
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/5 text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 transition-colors flex items-center justify-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Gerar nova senha de primeiro acesso
                            </button>
                          ) : (
                            <div className="w-full p-2.5 rounded-xl border border-amber-500/40 bg-amber-500/5 flex flex-col gap-2">
                              <span className="text-[11px] leading-snug text-[var(--c-texto-2)]">
                                A senha atual de{' '}
                                <strong>{colabEditando.nome}</strong> deixa de valer. O
                                sistema sorteia uma senha de primeiro acesso nova, para
                                entregar a ela, que cria a própria na entrada.
                                Ficha, ponto e mensagens não são tocados.
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmandoReset(false)}
                                  className="flex-1 px-2 py-1.5 rounded-lg border border-[var(--c-borda)] text-[11px] font-bold text-[var(--c-texto-2)]"
                                >
                                  Cancelar
                                </button>
                                <button
                                  type="button"
                                  disabled={resetando}
                                  onClick={resetarSenhaInicial}
                                  className="flex-1 px-2 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold disabled:opacity-40"
                                >
                                  {resetando ? 'Resetando...' : 'Confirmar reset'}
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {avisoReset && (
                        <div
                          className={`w-full px-3 py-2 rounded-xl border text-[11px] leading-snug ${
                            avisoReset.ok
                              ? 'bg-emerald-500/5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                              : 'bg-red-500/5 border-red-500/30 text-red-700 dark:text-red-400'
                          }`}
                        >
                          {avisoReset.texto}
                        </div>
                      )}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={formColab.senha}
                      minLength={6}
                      onChange={(e) => setFormColab({ ...formColab, senha: e.target.value })}
                      placeholder={SENHA_PADRAO_PRIMEIRO_ACESSO}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)] font-mono"
                    />
                  )}
                </div>
              </div>

              {/* Cargo e Ramal */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Cargo / Função *
                  </label>
                  <input
                    type="text"
                    required
                    value={formColab.cargo}
                    onChange={(e) => setFormColab({ ...formColab, cargo: e.target.value })}
                    placeholder="Ex: Balconista Especialista"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Ramal Telefônico
                  </label>
                  <input
                    type="text"
                    value={formColab.ramal}
                    onChange={(e) => setFormColab({ ...formColab, ramal: e.target.value })}
                    placeholder="Ex: 105"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)] font-mono"
                  />
                </div>
              </div>

              {/* Loja e Setor */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Loja / Filial *
                  </label>
                  <select
                    value={formColab.loja}
                    onChange={(e) => setFormColab({ ...formColab, loja: e.target.value as Loja })}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  >
                    {LOJAS_TODAS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Setor Operacional *
                  </label>
                  <select
                    value={formColab.setor}
                    onChange={(e) => setFormColab({ ...formColab, setor: e.target.value as Setor })}
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)]"
                  >
                    {SETORES_TODOS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Nível de Acesso */}
              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Nível de Permissão Hierárquica *
                </label>
                <select
                  value={formColab.nivel}
                  onChange={(e) =>
                    setFormColab({ ...formColab, nivel: Number(e.target.value) as NivelHierarquico })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] focus:outline-none focus:ring-2 focus:ring-[var(--c-acento)] font-semibold"
                >
                  {/* Todos os níveis ficam disponíveis em qualquer loja. Na
                      matriz há líder de setor além do gerente; nas filiais o
                      gerente acumula — mas a escolha é de quem cadastra,
                      porque há exceção real: a liderança de Compras atua nas
                      cinco lojas. */}
                  {/* Só o que esta pessoa pode dar (nivel_ate_o_meu); o nível
                      atual de quem está acima aparece, mas não se escolhe */}
                  {NIVEIS_EM_ORDEM.map((n) => {
                    const posso = niveisQuePossoDar(colaboradorAtual).includes(n);
                    if (!posso && n !== formColab.nivel) return null;
                    return (
                      <option key={n} value={n} disabled={!posso}>
                        Nível {n} - {ROTULO_NIVEL[n]} · {DESCRICAO_NIVEL[n]}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/*
                O HORÁRIO DA ESCALA — e não um número solto de horas.

                Aqui havia "Jornada Diária" com 4h00, 6h00, 6h36, 7h20, 8h00 e
                8h48: nem o 8h10 dos turnos A e B estava na lista. Quem
                salvava a ficha por aqui gravava 8h00, e o espelho passava a
                cobrar a pessoa por um horário que ela não cumpre. Pedido do
                Elias: escolher o horário A ou B — e, para estagiário, os
                turnos de estágio. É o mesmo campo da ficha do RH
                (`ModalCadastroColaborador`), com a mesma lista.
              */}
              <div>
                <SeletorDeHorario
                  id="campo-turno"
                  turno={formColab.turno}
                  horarioProprio={formColab.horarioProprio}
                  ehEstagio={ehDeEstagio(formColab)}
                  cargaPropriaMinutos={formColab.cargaHorariaDiariaMinutos}
                  // Escolher um turno tira a carga própria: o turno manda
                  aoMudar={({ turno, horarioProprio }) =>
                    setFormColab((atual) => ({ ...atual, turno, horarioProprio, cargaHorariaDiariaMinutos: undefined }))
                  }
                  campo={CAMPO_DO_PAINEL}
                  rotuloCampo={ROTULO_DO_PAINEL}
                  horarioGravado={colabEditando ? horarioGravado : undefined}
                  valeDesde={horarioValeDesde}
                  aoMudarValeDesde={setHorarioValeDesde}
                />
                {colabEditando && (
                  <div className="mt-2">
                    <ContratoValeDesde
                      id="campo-contrato-desde"
                      mudou={mudouOContrato(bancoDados.obterColaboradorPorId(colabEditando.id) || colabEditando, {
                        cargo: formColab.cargo.trim(),
                        setor: formColab.setor,
                        turno: formColab.turno,
                        cargaHorariaDiariaMinutos: formColab.cargaHorariaDiariaMinutos,
                        trabalhaSabado: formColab.trabalhaSabado,
                      })}
                      contratoGravado={`${colabEditando.cargo} · ${colabEditando.setor} · ${turnoDe(colabEditando).nome}`}
                      valeDesde={contratoValeDesde}
                      aoMudar={setContratoValeDesde}
                      campo={CAMPO_DO_PAINEL}
                      rotuloCampo={ROTULO_DO_PAINEL}
                    />
                  </div>
                )}
                <p className="mt-1 text-[11px] text-[var(--c-texto-3)]">
                  {formColab.cargaHorariaDiariaMinutos != null
                    ? 'Com carga própria o sistema não conhece o horário de cada batida: a tolerância vale só pelo total do dia. Escolha o turno para a regra completa.'
                    : 'O previsto do dia e o horário de cada batida saem deste turno. A tolerância de entrada, saída e almoço é medida contra ele.'}
                </p>
              </div>

              <SeletorDeSabado
                id="campo-sabado"
                trabalhaSabado={formColab.trabalhaSabado}
                turnoEscolhido={turnoDe(formColab)}
                aoMudar={(trabalhaSabado) => setFormColab((atual) => ({ ...atual, trabalhaSabado }))}
                campo={CAMPO_DO_PAINEL}
                rotuloCampo={ROTULO_DO_PAINEL}
              />

              {/* O afastamento: na pessoa que já existe. No cadastro novo, a
                  ficha funcional abre sozinha depois de gravar, com ele */}
              {colabEditando ? (
                <AfastamentoNaFicha
                  colaboradorId={colabEditando.id}
                  nome={colabEditando.nome}
                  campo={CAMPO_DO_PAINEL}
                  rotuloCampo={ROTULO_DO_PAINEL}
                />
              ) : (
                <p className="text-[11px] text-[var(--c-texto-3)]">
                  Afastamento, CNPJ e admissão: na ficha funcional, que abre logo depois de cadastrar.
                </p>
              )}

              {/* Telefone e Email */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Telefone / Celular
                  </label>
                  <input
                    type="text"
                    value={formColab.telefone}
                    onChange={(e) => setFormColab({ ...formColab, telefone: e.target.value })}
                    placeholder="(19) 99999-0000"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Email Corporativo
                  </label>
                  <input
                    type="email"
                    value={formColab.email}
                    onChange={(e) => setFormColab({ ...formColab, email: e.target.value })}
                    placeholder="nome@malachiasautopecas.com.br"
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                  />
                </div>
              </div>

              {colabEditando && (
                <button
                  type="button"
                  id="botao-abrir-ficha-funcional"
                  onClick={() => {
                    setModalColabAberto(false);
                    setFichaAberta(bancoDados.obterColaboradorPorId(colabEditando.id) || colabEditando);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-[var(--c-borda)] bg-[var(--c-canvas)] hover:border-[var(--c-borda-forte)] text-left flex items-center gap-2.5 transition-colors"
                >
                  <FileText className="w-4 h-4 text-violet-600 flex-shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-[var(--c-texto)]">Ficha funcional</span>
                    <span className="block text-[11px] text-[var(--c-texto-3)]">
                      CNPJ, matrícula, admissão, ponto desde e jornada
                    </span>
                  </span>
                </button>
              )}

              <div className="pt-3 border-t border-[var(--c-borda)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalColabAberto(false)}
                  className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  id="botao-salvar-colaborador-modal"
                  className="py-2 px-4 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110 shadow-sm"
                >
                  {colabEditando ? 'Atualizar Dados' : 'Cadastrar Colaborador'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NOVO GRUPO ================= */}
      {modalGrupoAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-[var(--c-superficie)] w-full max-w-md rounded-2xl overflow-hidden border border-[var(--c-borda)] shadow-2xl p-5 space-y-4 animate-in zoom-in-95 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--c-borda)] pb-3">
              <h3 className="font-bold text-sm text-[var(--c-texto)]">Criar Novo Canal da Rede</h3>
              <button
                type="button"
                onClick={() => setModalGrupoAberto(false)}
                className="text-[var(--c-texto-3)] hover:text-[var(--c-texto)] p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarNovoGrupo} className="space-y-3">
              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Nome do Canal *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Compras & Cotações Urgentes"
                  value={nomeGrupo}
                  onChange={(e) => setNomeGrupo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                />
              </div>

              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Descrição e Finalidade
                </label>
                <textarea
                  rows={2}
                  placeholder="Descreva quem participa e qual a finalidade deste canal..."
                  value={descGrupo}
                  onChange={(e) => setDescGrupo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="check-gestores-publicam"
                  checked={apenasGestoresGrupo}
                  onChange={(e) => setApenasGestoresGrupo(e.target.checked)}
                  className="w-4 h-4 rounded text-[var(--c-acento)]"
                />
                <label htmlFor="check-gestores-publicam" className="text-[var(--c-texto-2)]">
                  Canal de transmissão: apenas Nível 3+ (Gestores/Admin) podem publicar
                </label>
              </div>

              <div className="pt-3 border-t border-[var(--c-borda)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalGrupoAberto(false)}
                  className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="py-2 px-4 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] font-bold hover:brightness-110 shadow-sm"
                >
                  Criar Canal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NOVO COMUNICADO ================= */}
      {modalAvisoAberto && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-[var(--c-superficie)] w-full max-w-md rounded-2xl overflow-hidden border border-[var(--c-borda)] shadow-2xl p-5 space-y-4 animate-in zoom-in-95 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--c-borda)] pb-3">
              <h3 className="font-bold text-sm text-[var(--c-texto)]">Publicar Comunicado Oficial</h3>
              <button
                type="button"
                onClick={() => setModalAvisoAberto(false)}
                className="text-[var(--c-texto-3)] hover:text-[var(--c-texto)] p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={salvarComunicado} className="space-y-3">
              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Título do Comunicado *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Horário de Funcionamento no Feriado"
                  value={formAviso.titulo}
                  onChange={(e) => setFormAviso({ ...formAviso, titulo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                />
              </div>

              <div>
                <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                  Conteúdo da Mensagem *
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder="Descreva as instruções, procedimentos ou avisos da diretoria..."
                  value={formAviso.conteudo}
                  onChange={(e) => setFormAviso({ ...formAviso, conteudo: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)] leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Prioridade
                  </label>
                  <select
                    value={formAviso.prioridade}
                    onChange={(e) =>
                      setFormAviso({ ...formAviso, prioridade: e.target.value as PrioridadeAviso })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                  >
                    <option value="geral">Geral (Informativo)</option>
                    <option value="atencao">Atenção (Procedimento)</option>
                    <option value="urgente">Urgente (Ação Imediata)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-[var(--c-texto-2)] uppercase tracking-wider mb-1">
                    Loja Destino
                  </label>
                  <select
                    value={formAviso.lojaDestino}
                    onChange={(e) =>
                      setFormAviso({ ...formAviso, lojaDestino: e.target.value as Loja | 'Todas' })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-[var(--c-texto)]"
                  >
                    <option value="Todas">Toda a Rede (5 Lojas)</option>
                    {LOJAS_TODAS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="check-fixar-aviso"
                  checked={formAviso.fixadoNoTopo}
                  onChange={(e) => setFormAviso({ ...formAviso, fixadoNoTopo: e.target.checked })}
                  className="w-4 h-4 rounded text-[var(--c-acento)]"
                />
                <label htmlFor="check-fixar-aviso" className="text-[var(--c-texto-2)]">
                  Fixar este comunicado no topo do mural
                </label>
              </div>

              <div className="pt-3 border-t border-[var(--c-borda)] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalAvisoAberto(false)}
                  className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="py-2 px-4 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] font-bold hover:brightness-110 shadow-sm"
                >
                  Publicar Comunicado
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: RESETAR USUÁRIOS TESTE ================= */}
      {modalResetUsuariosAberto && (
        <div
          id="modal-resetar-usuarios"
          className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalResetUsuariosAberto(false);
          }}
        >
          <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl w-full max-w-lg shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-600">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[var(--c-texto)]">
                    Resetar / Redefinir Usuários
                  </h3>
                  <p className="text-xs text-[var(--c-texto-3)]">
                    Escolha como deseja redefinir a base de colaboradores do sistema:
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalResetUsuariosAberto(false)}
                className="p-1 rounded-lg text-[var(--c-texto-3)] hover:text-[var(--c-texto)] hover:bg-[var(--c-canvas)] transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Opção 1: Restaurar equipe completa de testes */}
              <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-colors space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span className="text-xs font-bold text-[var(--c-texto)]">
                      Restaurar Equipe de Demonstração (Todas as 5 Lojas)
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold border border-amber-500/30">
                    Modo Teste Completo
                  </span>
                </div>
                <p className="text-[11px] text-[var(--c-texto-2)] leading-relaxed">
                  Recarrega todos os colaboradores de teste com distribuição completa nas 5 filiais (Pirassununga, Porto Ferreira, Palmeiras, Descalvado e Santa Rita), recria os canais das 5 lojas e define a senha padrão <code className="bg-[var(--c-canvas)] px-1 rounded font-bold">123</code>.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    id="botao-confirmar-restaurar-padrao"
                    onClick={(e) => {
                      e.preventDefault();
                      executarRestaurarPadraoTeste();
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restaurar Equipe Completa de Teste (5 Lojas)</span>
                  </button>
                </div>
              </div>

              {/* Opção 2: Limpar mantendo Elias */}
              <div className="p-4 rounded-xl border border-red-500/20 bg-red-500/5 hover:bg-red-500/10 transition-colors space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <UserMinus className="w-4 h-4 text-red-500" />
                    <span className="text-xs font-bold text-[var(--c-texto)]">
                      Limpar Base (Manter Apenas Elias)
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-red-500/10 text-red-600 font-bold">
                    Base Limpa para Excel
                  </span>
                </div>
                <p className="text-[11px] text-[var(--c-texto-2)] leading-relaxed">
                  Remove todos os usuários de teste, mantendo exclusivamente a conta do <strong>Administrador Elias</strong>. Deixa a base limpa e pronta para você subir a planilha Excel oficial da empresa.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    id="botao-confirmar-reset-manter-elias"
                    onClick={(e) => {
                      e.preventDefault();
                      executarResetManterElias();
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Limpar Usuários de Teste (Só Elias)</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setModalResetUsuariosAberto(false)}
                className="py-2 px-4 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CONFIRMAR EXCLUSÃO COLABORADOR ================= */}
      {colabParaExcluir && (
        <div
          id="modal-confirmar-exclusao-colaborador"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl w-full max-w-sm shadow-2xl p-5 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--c-texto)]">
                  Excluir Colaborador
                </h3>
                <p className="text-xs text-[var(--c-texto-3)]">
                  Confirmação de segurança
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--c-texto-2)] leading-relaxed">
              Tem certeza que deseja excluir o colaborador <strong>{colabParaExcluir.nome}</strong>? O acesso será revogado e ele será removido dos canais.
            </p>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setColabParaExcluir(null)}
                className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="botao-confirmar-exclusao-definitiva"
                onClick={confirmarExclusaoColaborador}
                className="py-2 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir Definitivamente</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: CONFIRMAR EXCLUSÃO AVISO ================= */}
      {grupoParaExcluir && (
        <div
          id="modal-confirmar-exclusao-grupo"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl w-full max-w-sm shadow-2xl p-5 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--c-texto)]">Excluir "{grupoParaExcluir.nome}"</h3>
                <p className="text-xs text-[var(--c-texto-3)]">Para todos os participantes</p>
              </div>
            </div>
            <p className="text-xs text-[var(--c-texto-2)] leading-relaxed">
              O grupo deixa de existir: <strong>todas as mensagens, fotos e arquivos</strong> dele são apagados, para
              todo mundo. <strong>Não tem como desfazer.</strong> Para só sair dele, use "Sair e apagar" na sua lista de
              conversas.
            </p>
            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setGrupoParaExcluir(null)}
                className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="confirmar-exclusao-grupo"
                disabled={excluindoGrupo}
                onClick={excluirGrupoParaTodos}
                className="py-2 px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-50"
              >
                {excluindoGrupo ? 'Excluindo…' : 'Excluir para todos'}
              </button>
            </div>
          </div>
        </div>
      )}

      {avisoParaExcluirId && (
        <div
          id="modal-confirmar-exclusao-aviso"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs"
        >
          <div className="bg-[var(--c-superficie)] border border-[var(--c-borda)] rounded-2xl w-full max-w-sm shadow-2xl p-5 space-y-4 animate-in fade-in duration-150">
            <div className="flex items-center gap-3 text-red-600">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--c-texto)]">
                  Excluir Comunicado
                </h3>
                <p className="text-xs text-[var(--c-texto-3)]">
                  Confirmação de remoção
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--c-texto-2)] leading-relaxed">
              Deseja realmente remover este comunicado oficial do mural da rede?
            </p>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAvisoParaExcluirId(null)}
                className="py-2 px-3.5 rounded-xl border border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)] text-xs font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarExclusaoAviso}
                className="py-2 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Excluir Comunicado</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= FICHA FUNCIONAL (o mesmo modal do Banco de Horas) ================= */}
      <ModalCadastroColaborador
        colaborador={fichaAberta}
        aoFechar={() => {
          setFichaAberta(null);
          recarregar();
        }}
        aoSalvar={(nome) => exibirToast(`Ficha de ${nome} salva.`)}
      />

      {/* ================= ACESSO DE QUEM ACABOU DE SER CADASTRADO ================= */}
      {acessoCriado && !fichaAberta && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <div
            id="aviso-acesso-criado"
            className="bg-[var(--c-superficie)] w-full max-w-sm rounded-2xl border border-[var(--c-borda)] shadow-2xl p-5 flex flex-col gap-3 animate-in zoom-in-95"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 flex items-center justify-center flex-shrink-0">
                <KeyRound className="w-4.5 h-4.5" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-sm text-[var(--c-texto)] truncate">{acessoCriado.nome} cadastrado</h3>
                <span className="text-[11px] text-[var(--c-texto-3)]">Entregue o acesso de primeira entrada</span>
              </div>
            </div>
            <div className="rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] p-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
              <span className="text-[var(--c-texto-3)]">Login</span>
              <strong className="font-mono text-[var(--c-texto)] break-all">{acessoCriado.login}</strong>
              <span className="text-[var(--c-texto-3)]">Senha</span>
              <strong className="font-mono text-[var(--c-texto)] break-all">
                {acessoCriado.senha ?? 'sai no cupom de primeiro acesso'}
              </strong>
            </div>
            <p className="text-[11px] text-[var(--c-texto-3)] leading-snug">
              Na primeira entrada a pessoa cria a própria senha. Esta também sai no cupom de primeiro acesso.
            </p>
            <button
              type="button"
              onClick={() => setAcessoCriado(null)}
              className="py-2.5 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110"
            >
              Pronto
            </button>
          </div>
        </div>
      )}

      {/* ================= CUPONS DE PRIMEIRO ACESSO: a leva a imprimir ================= */}
      <EscolherCupons
        cupons={cuponsParaEntregar}
        aoImprimir={imprimirLevaDeCupons}
        aoFechar={() => setCuponsParaEntregar(null)}
      />

      {/* ================= MODAL: ALTERAR FOTO / LOGO ================= */}
      {colaboradorParaAlterarFoto && (
        <ModalAlterarFoto
          aberto={!!colaboradorParaAlterarFoto}
          colaborador={colaboradorParaAlterarFoto}
          aoFechar={() => {
            setColaboradorParaAlterarFoto(null);
            recarregar();
          }}
        />
      )}
    </div>
  );
};
