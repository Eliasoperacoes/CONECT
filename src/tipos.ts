/**
 * Tipos centrais do comunicador CONECTA — Malachias Autopeças
 * Todas as definições em português do Brasil conforme especificação
 */

import { turnoDaEscala } from './servicos/escalaVigente';
import { ALMOCO_DE_1H36 } from './servicos/escala';
export type Setor =
  | 'TI'
  | 'Diretoria'
  | 'RH'
  | 'Tesouraria'
  | 'Compras'
  | 'Garantia'
  | 'Callcenter'
  | 'Balcão'
  | 'Caixas'
  | 'Estoque'
  | 'Logística'
  | 'Estágio'
  | 'Administrativo'
  | 'Gerência';

// Lista única usada nos formulários e filtros, para não repetir os setores
export const SETORES: Setor[] = [
  'TI',
  'Diretoria',
  'RH',
  'Tesouraria',
  'Compras',
  'Garantia',
  'Callcenter',
  'Balcão',
  'Caixas',
  'Estoque',
  'Logística',
  'Estágio',
  'Administrativo',
  'Gerência',
];

export type Loja =
  | 'Pirassununga'
  | 'Porto Ferreira'
  | 'Palmeiras'
  | 'Descalvado'
  | 'Santa Rita'
  | 'Rede';

/**
 * Hierarquia da rede, do chão para a cúpula.
 *
 * Na matriz (Pirassununga) existem líderes de setor além do gerente. Nas
 * filiais essa responsabilidade fica com o gerente — mas o nível continua
 * disponível em qualquer loja, porque há exceção real: a liderança de
 * Compras atua nas cinco lojas.
 */
export type NivelHierarquico = 1 | 2 | 3 | 4 | 5;

export const NIVEL_COLABORADOR = 1;
export const NIVEL_LIDER_SETOR = 2;
export const NIVEL_GERENTE = 3;
export const NIVEL_DIRETORIA = 4;
export const NIVEL_TI = 5;

export const ROTULO_NIVEL: Record<NivelHierarquico, string> = {
  1: 'Colaborador',
  2: 'Líder de Setor',
  3: 'Gerente',
  4: 'Diretoria',
  5: 'TI',
};

export const DESCRICAO_NIVEL: Record<NivelHierarquico, string> = {
  1: 'Conversa com a equipe e bate o próprio ponto.',
  2: 'Acompanha o próprio setor — inclusive em outras lojas, quando o setor é da rede.',
  3: 'Responde pela loja inteira.',
  4: 'Enxerga a rede e publica comunicados oficiais.',
  5: 'Administra o sistema, os cadastros e o banco de dados.',
};

export const NIVEIS_EM_ORDEM: NivelHierarquico[] = [1, 2, 3, 4, 5];

/**
 * Cargos usados na rede, para sugerir no cadastro e manter a grafia igual.
 *
 * O campo continua aceitando qualquer texto: a lista existe para evitar que a
 * mesma função apareça como "Balconista", "balconista" e "Balconista(a)" nos
 * filtros e relatórios, não para proibir um cargo novo.
 *
 * CARGO NÃO DEFINE NÍVEL. Todos abaixo são de gente de nível 1; quem responde
 * por equipe recebe o nível à parte, no campo próprio.
 */
export const CARGOS_SUGERIDOS: string[] = [
  'Administrativo',
  'Balconista',
  'Caixa',
  'Comprador(a)',
  'Conferente',
  'Estagiário(a)',
  'Estoquista',
  'Motoboy',
  'Operador(a) de Caixa',
  'Telefonista',
  'Vendedor(a)',
];

/**
 * Quem cuida de pessoas: RH, Diretoria e TI. É a permissão que abre o
 * cadastro de colaborador e o ajuste de ponto dos outros.
 */
export const cuidaDePessoas = (c: { nivel: number; setor: string }): boolean =>
  c.nivel >= NIVEL_DIRETORIA || ehDoRh(c);

/**
 * É do RH?
 *
 * Diferente de `cuidaDePessoas`, que também abrange Diretoria e TI. A
 * distinção importa: quem é do RH tem uma TELA própria, com o trabalho dele
 * reunido, e não precisa do organograma nem do painel de equipe. Já o TI
 * precisa do organograma — é ele quem posiciona as pessoas.
 *
 * Amarrar a tela de RH em `cuidaDePessoas` tiraria o organograma do
 * Administrador junto, e ninguém mais poderia montar a cadeia.
 */
export const ehDoRh = (c: { setor: string }): boolean => c.setor === 'RH';

/** Administra o sistema: só o TI. */
export const ehAdministrador = (c: { nivel: number }): boolean => c.nivel >= NIVEL_TI;

/**
 * COTADOR B2B (docs/cotador/MAPA.md, Elias 19/10/2026). Pares de
 * `posso_cotar`, `posso_ver_custo`, `posso_atender_fila` e `posso_ver_historico_de_todos`
 * (supabase/cotador-banco.sql); a do banco é a que vale.
 */
/** Cota peça nos B2Bs: Balcão, Callcenter e Gerente para cima. */
export const podeCotar = (c: { nivel: number; setor: string }): boolean =>
  c.setor === 'Balcão' || c.setor === 'Callcenter' || c.nivel >= NIVEL_GERENTE;

/** Vê o custo do fornecedor: Callcenter, Compras e Gerente para cima. O Balcão vê só a venda. */
export const podeVerCusto = (c: { nivel: number; setor: string }): boolean =>
  c.setor === 'Callcenter' || c.setor === 'Compras' || c.nivel >= NIVEL_GERENTE;

/**
 * Monta o preço: vê o custo e digita o fator (Elias, 26/10/2026). Só o
 * Callcenter; os outros veem a venda pelo fator da marca. O banco aceita o
 * fator de quem vê custo (encomendar) e recalcula a venda lá.
 */
export const montaOPreco = (c: { setor: string }): boolean => c.setor === 'Callcenter';

/** Vê o histórico de cotação de todos (SPEC-historico): Compras e Gerência (nível ≥ 3). O vendedor vê o dele. */
export const podeVerHistoricoDeTodos = (c: { nivel: number; setor: string }): boolean =>
  c.setor === 'Compras' || c.nivel >= NIVEL_GERENTE;

/** Atende a fila de cotação no PC de compras: Compras e TI. */
export const podeAtenderFila = (c: { nivel: number; setor: string }): boolean =>
  c.setor === 'Compras' || c.nivel >= NIVEL_TI;

/**
 * PREENCHE DIAS VAZIOS PELO TURNO: só o RH e o TI (Elias, 14/10/2026).
 *
 * É escrever registro de ponto por dedução, em lote. Antes valia para
 * quem responde pela pessoa e, na tela, seguia a permissão do banco de
 * horas da rede — que inclui o gerente. Mais estreito que
 * `cuidaDePessoas` de propósito: a Diretoria corrige marcação, mas não
 * preenche mês.
 *
 * A REGRA MORA EM DOIS LUGARES DE PROPÓSITO, como a alçada: aqui (a tela
 * e o serviço) e em `posso_preencher_pelo_turno()` (a política do banco,
 * que é a que vale). Mudou uma, mude a outra.
 */
export const preenchePeloTurno = (c: { nivel: number; setor: string }): boolean =>
  ehDoRh(c) || ehAdministrador(c);

/**
 * QUEM LÊ A AUDITORIA: o TI e o RH. Par de `auditoria_leitura` (esquema.sql),
 * que é a trava que vale. Existe na tela para os outros aparelhos nem
 * PEDIREM a auditoria: eles recebiam zero linhas, mas o banco fazia a conta
 * inteira para cada um a cada registro novo — 409 ms, 1.327 vezes, a
 * consulta mais cara do banco em 21/10/2026.
 */
export const leAuditoria = (c?: { nivel: number; setor: string } | null): boolean =>
  !!c && (c.nivel >= NIVEL_TI || c.setor === 'RH');

/**
 * Os níveis que esta pessoa pode DAR a alguém, ao cadastrar ou alterar.
 *
 * Só o TI dá qualquer nível; os demais, até o próprio — senão o RH criaria
 * uma conta nível 5, e o nível 5 é o sistema inteiro. Par de
 * `nivel_ate_o_meu()` (nivel-ate-o-meu.sql), que é a trava que vale.
 */
export const niveisQuePossoDar = (c: { nivel: number }): NivelHierarquico[] =>
  NIVEIS_EM_ORDEM.filter((n) => c.nivel >= NIVEL_TI || n <= c.nivel);

/**
 * Enxerga o painel de RH & Rede. O líder de setor entra aqui, mas o que ele
 * vê lá dentro é o setor dele, não a rede.
 */
export const vePainelDeRede = (c: { nivel: number; setor: string }): boolean =>
  c.nivel >= NIVEL_LIDER_SETOR || c.setor === 'RH';

/**
 * PUBLICA COMUNICADO OFICIAL DA REDE: do líder de setor para cima.
 *
 * Havia TRÊS números para a mesma pergunta, e nenhum deles conversava com
 * os outros: o catálogo de ferramentas liberava a tela no nível 2, esta
 * função exigia 4, e a Central de Avisos exigia 5.
 *
 * O resultado na tela era o pior possível: o líder via a aba "Avisos &
 * Direção", abria, e não conseguia fazer nada. A permissão dizia que sim e
 * a tela dizia que não.
 *
 * Agora é uma só, e ela vale para a tela E para o canal — quem pode
 * publicar aqui é quem pode publicar no grupo Avisos da Rede.
 */
export const publicaComunicado = (c: { nivel: number }): boolean =>
  c.nivel >= NIVEL_LIDER_SETOR;

export type EstadoPresenca = 'disponivel' | 'ocupado' | 'ausente' | 'desconectado';

/**
 * COMO CADA PRESENÇA SE CHAMA NA TELA.
 *
 * Estava escrito dentro da aba "Eu", na lista de botões — e a bolinha
 * colorida do resto do sistema não tinha nome nenhum. Quem queria dizer
 * "ocupado" noutra tela escrevia de novo, e a segunda escrita diverge
 * na primeira mudança.
 */
export const ROTULO_PRESENCA: Record<EstadoPresenca, string> = {
  disponivel: 'Disponível',
  ocupado: 'Ocupado',
  ausente: 'Ausente',
  desconectado: 'Desconectado',
};

export interface Colaborador {
  id: string;
  nome: string;
  login: string;
  senha?: string;
  cargo: string;
  setor: Setor;
  loja: Loja;
  nivel: NivelHierarquico;
  foto: string;
  presenca: EstadoPresenca;
  vistoPorUltimo: string;
  ramal?: string;
  telefone?: string;
  email?: string;
  ativo: boolean;
  criadoEm?: string;
  // Campos complementares para dados individuais e permissões do sistema
  matricula?: string;
  /** CNPJ em que o colaborador esta registrado. O grupo tem mais de um, e
   *  nem sempre e o da loja onde a pessoa trabalha. */
  cnpj?: string;
  /**
   * Turno da escala ('A' ou 'B'). Decide o horario de entrada, quando o
   * intervalo comeca e a partir de quando a batida esta atrasada.
   * Vazio = turno A.
   */
  turno?: string;
  /**
   * O HORÁRIO DIGITADO, para quem não cabe em A nem B (turno 'P').
   * Só o RH e o TI gravam (o banco devolve o antigo a qualquer outro).
   */
  horarioProprio?: HorarioProprio;
  /**
   * OS CONTRATOS QUE VALERAM ANTES DO ATUAL (Elias, 22/12/2026), do mais
   * antigo ao mais novo. Cada um vale até o dia `ate`, inclusive. Quem saiu
   * do estágio continua contado como estagiário nos dias de estágio — ver
   * `fichaNaData`. Só o RH e o TI gravam (o banco devolve o antigo).
   */
  contratosAnteriores?: ContratoAnterior[];
  /**
   * Quando o turno foi confirmado — pela própria pessoa, na primeira
   * batida, ou pelo RH/TI ao escolhê-lo. Vazio = ainda vale o padrão que
   * ninguém escolheu, e a batida pergunta. Quem grava é o banco
   * (`turno_escolhido_uma_vez`), não a tela.
   */
  turnoConfirmadoEm?: string;
  /**
   * Senha do PRIMEIRO ACESSO — a que o RH entrega em mao.
   *
   * Diferente da senha de login, que vive cifrada na autenticacao e nunca
   * passa por aqui. Esta o banco confere UMA vez, na ativacao, e apaga.
   *
   * So viaja quando preenchida: mandar vazio numa atualizacao qualquer
   * apagaria a senha de quem ainda nao entrou.
   */
  senhaAtivacao?: string;
  /** Ainda usa a senha da rede e precisa definir a propria no primeiro acesso. */
  precisaTrocarSenha?: boolean;
  departamento?: string;
  /**
   * Responsável direto no organograma. É quem aprova a hora desta pessoa —
   * quando preenchido, substitui o alcance automático por setor/loja.
   * Vazio = ainda não posicionado, vale a regra automática.
   */
  responsavelId?: string;
  dataAdmissao?: string;
  /**
   * O dia em que o PONTO passou a valer para esta pessoa (15/10/2026).
   * Antes dele não há falta, dia vazio nem "não bateu". Vazio = desde a
   * admissão. Ver `inicioDoPontoDe`.
   */
  pontoDesde?: string;
  permissoes?: string[];
  observacoes?: string;
  // Jornada contratada por dia útil, em minutos. Base do banco de horas.
  cargaHorariaDiariaMinutos?: number;
  /**
   * A carga da SEMANA, em minutos. É esta que manda no banco de horas.
   *
   * O saldo passou a ser semanal porque a rede não tem uma jornada só:
   * colaborador cumpre 8h10 por dia mais o sábado; estagiário cumpre 30h na
   * semana, e há os que fazem 6h de segunda a sexta e os que fazem menos
   * por dia e vêm no sábado completar. Cobrar por DIA reprovava os dois
   * últimos todo dia, sem que nada estivesse errado.
   */
  cargaSemanalMinutos?: number;
  /**
   * Vem trabalhar aos sábados?
   *
   * Não dá para deduzir do cargo nem do setor: entre os estagiários, quem
   * fecha 6h por dia NÃO vem, e quem fecha menos VEM completar. São dois
   * contratos diferentes no mesmo setor.
   */
  trabalhaSabado?: boolean;
  /**
   * O dia tem intervalo de almoço (quatro batidas) ou é direto (duas)?
   *
   * Jornada de até 6h não exige intervalo, e é o caso de boa parte dos
   * estagiários. Cobrar deles a saída e o retorno do almoço deixava o dia
   * eternamente "pela metade" — era o que fazia o sistema dizer que não
   * cumpriram a jornada.
   */
  temIntervalo?: boolean;
}

// ============================================================
// ESCALA DE TRABALHO DA REDE
//
// Segunda a SÁBADO. Dois turnos de dia útil, ambos de 8h10, e um sábado
// curto de 4h com DUAS marcações — não quatro, porque não há intervalo.
//
// A escala vive aqui, e não espalhada, porque ela decide três coisas ao
// mesmo tempo: quanto o dia prevê, quantas batidas fecham o dia, e a partir
// de que horário uma entrada está atrasada. Se essas três respostas
// divergirem, o banco de horas fica errado sem ninguém ver.
// ============================================================

export interface Turno {
  chave: string;
  nome: string;
  entrada: string;
  saida: string;
  /**
   * O intervalo DESTE turno — ausente quer dizer jornada direta.
   *
   * Era `saidaAlmoco` e `retornoAlmoco`, obrigatórios, e por isso todo
   * turno tinha almoço de 1h30. O estagiário que entra 07:30 e sai 12:30
   * direto não cabia; o que para 15 minutos, menos ainda.
   *
   * Pior: a ficha tinha um `temIntervalo` à parte, então a mesma
   * pergunta — "este dia tem intervalo?" — era respondida em dois
   * lugares que podiam discordar. Agora quem responde é o turno, e a
   * ficha só o escolhe.
   */
  intervalo?: {
    saida: string;
    retorno: string;
    /**
     * SAI DA JORNADA, OU ESTÁ DENTRO DELA?
     *
     * O almoço de 1h30 sai: a pessoa deixa o posto, e o turno A das 07:30
     * às 17:10 fecha 8h10, não 9h40. Ele é batido — quatro marcações.
     *
     * A pausa de 15 minutos do estágio NÃO sai. Decisão do Elias: "13:30,
     * mas não precisa descontar os 15 min de intervalo". Quem entra 07:30
     * e sai 13:30 cumpre 6h, e é assim que a rede conta.
     *
     * E pausa que não desconta também não se bate: exigir a saída e a
     * volta de um descanso de 15 minutos deixaria o dia eternamente pela
     * metade — o mesmo defeito que já derrubou o espelho do estágio uma
     * vez, por outro caminho.
     */
    desconta: boolean;
    /**
     * ALMOÇO NO HORÁRIO QUE A LOJA COMBINAR (Elias, 28/10/2026).
     *
     * Nas filiais o almoço (1h36 desde 15/12/2026; 1h30 até 14/12) é às
     * 11:00 ou às 12:30, e varia por pessoa. Vale a DURAÇÃO, contada da saída de verdade: o horário de
     * `saida`/`retorno` acima é só o de referência (AEJ, preenchimento
     * pelo turno). Ver `horariosEsperadosDoDia`.
     */
    livre?: boolean;
  };
  /**
   * EM QUE LOJAS ESTE HORÁRIO EXISTE — para a pessoa só escolher o da
   * loja dela (`turnosParaEscolher`). Ausente: todas. A matriz inclui a
   * central de operações, que fica com ela em Pirassununga.
   */
  unidades?: 'matriz' | 'filiais';
  /**
   * De quem é este turno.
   *
   * Existe para a tela de cadastro não oferecer a jornada de 8h10 a um
   * estagiário, nem a de 5h a quem é do balcão. Escolher errado aqui
   * desalinha o espelho da pessoa por meses sem ninguém notar.
   */
  perfil: 'integral' | 'estagio';
  /** Este turno vem ao sábado, quando a ficha não diz o contrário? */
  sabado: boolean;
}

/**
 * A ESCALA DA REDE, e ela não é uma só.
 *
 * Os dois primeiros são o dia inteiro do balcão, do estoque, do
 * escritório: 8h24 com 1h36 de almoço, mais o sábado curto.
 *
 * Os três seguintes são o estágio, e foram o que o Elias apontou. Não dá
 * para tratá-los como "o turno normal com menos horas": eles têm intervalo
 * de 15 minutos em vez de almoço, um deles não tem intervalo nenhum, e um
 * começa depois do almoço.
 *
 * A CONTA DE CADA UM, pelo relógio e não por número escolhido:
 *
 *   A   07:30→17:30  −1h36   =  8h24   (Pirassununga)
 *   B   08:30→18:30  −1h36   =  8h24   (Pirassununga)
 *   C   08:00→18:00  −1h36   =  8h24   (filiais, almoço livre)
 *   D   08:30→18:30  −1h36   =  8h24   (filiais, almoço livre)
 *   E1  07:30→13:30  pausa   =  6h00
 *   E2  07:30→12:30  direto  =  5h00
 *   E3  13:00→18:00  pausa   =  5h00
 *
 * O almoço NÃO entra na jornada (art. 71 §2º da CLT); a pausa de 15 min
 * do estágio entra (ver `minutosDoTurno`).
 *
 * ATÉ 30/11/2026 OS INTEGRAIS TINHAM 10 MINUTOS A MAIS — A até 17:10, B e
 * D desde 08:20, C até 17:40: 8h10, e os 10 min pagavam a folga de um
 * sábado (`JORNADA_CLT_DIA_UTIL`). Com o fim da escala 6x1 o combinado
 * acabou em 01/12/2026 (Elias). Os horários antigos continuam valendo
 * para os dias até 30/11 — `HORARIOS_COM_OS_10_MINUTOS`, lidos por
 * `turnoDe` com a data do dia —, senão outubro e novembro mudariam
 * sozinhos, com espelho assinado e tudo.
 */
export const TURNOS: Turno[] = [
  {
    chave: 'A',
    nome: 'Turno A · 07:30 às 17:30',
    entrada: '07:30',
    saida: '17:30',
    intervalo: { saida: '12:30', retorno: '14:06', desconta: true },
    perfil: 'integral',
    sabado: true,
    unidades: 'matriz',
  },
  {
    chave: 'B',
    nome: 'Turno B · 08:30 às 18:30',
    entrada: '08:30',
    saida: '18:30',
    intervalo: { saida: '11:00', retorno: '12:36', desconta: true },
    perfil: 'integral',
    sabado: true,
    unidades: 'matriz',
  },
  {
    /**
     * OS HORÁRIOS DAS FILIAIS (Elias, 28/10/2026): nenhum dos dois de
     * Pirassununga serve nas outras lojas. O D tem o relógio do B, mas o
     * almoço é às 11:00 ou às 12:30, conforme a pessoa — por isso
     * é outro turno, e não o B.
     */
    chave: 'C',
    nome: 'Turno C · 08:00 às 18:00 · filiais',
    entrada: '08:00',
    saida: '18:00',
    intervalo: { saida: '11:00', retorno: '12:36', desconta: true, livre: true },
    perfil: 'integral',
    sabado: true,
    unidades: 'filiais',
  },
  {
    chave: 'D',
    nome: 'Turno D · 08:30 às 18:30 · filiais',
    entrada: '08:30',
    saida: '18:30',
    intervalo: { saida: '12:30', retorno: '14:06', desconta: true, livre: true },
    perfil: 'integral',
    sabado: true,
    unidades: 'filiais',
  },
  {
    /**
     * O ENCAIXE DE QUEM AINDA NÃO FOI CLASSIFICADO.
     *
     * Todo estagiário já cadastrado tem o Turno A gravado na ficha — o
     * formulário sempre salvou um turno, e o padrão dele era o A. Enquanto
     * a jornada saía do SETOR, isso não fazia diferença: o turno era
     * ignorado para eles.
     *
     * Agora que o turno manda, o A daria 8h10 e quatro batidas a quem faz
     * seis horas e bate duas vezes. Este encaixe preserva exatamente o que
     * valia antes — 6h, direto, sem sábado, 30h na semana — até alguém
     * abrir a ficha e dizer qual dos três turnos reais é o daquela pessoa.
     *
     * O nome diz "a definir" porque é isso que ele é: um lugar de espera
     * que aparece no cadastro pedindo para ser trocado.
     */
    chave: 'E0',
    nome: 'Estágio · 6h direto (turno a definir)',
    entrada: '07:30',
    saida: '13:30',
    perfil: 'estagio',
    sabado: false,
  },
  {
    chave: 'E1',
    nome: 'Estágio manhã · 07:30 às 13:30 · 6h',
    entrada: '07:30',
    saida: '13:30',
    /**
     * O horário do intervalo de 15 minutos é o meio da jornada.
     *
     * O Elias disse a duração, não a hora — e na prática ela varia com o
     * movimento do balcão. O meio é o palpite que menos acusa atraso
     * injusto, e a tolerância da CLT cobre o deslocamento normal.
     */
    intervalo: { saida: '10:30', retorno: '10:45', desconta: false },
    perfil: 'estagio',
    sabado: false,
  },
  {
    chave: 'E2',
    nome: 'Estágio escola · 07:30 às 12:30 · 5h',
    entrada: '07:30',
    saida: '12:30',
    // Sai direto para a escola: duas batidas, sem intervalo
    perfil: 'estagio',
    /**
     * O ESTÁGIO DE 5H VEM AO SÁBADO — é o sábado que fecha a semana dele
     * (25h úteis + 4h = 29h). Era `false`, e cada ficha tinha de dizer o
     * contrário; a que não dizia via o sábado inteiro virar hora extra
     * (Elias, 05/10/2026: "contou como hora extra… o mesmo caso da Lyvia").
     */
    sabado: true,
  },
  {
    chave: 'E3',
    nome: 'Estágio tarde · 13:00 às 18:00 · 5h',
    entrada: '13:00',
    saida: '18:00',
    intervalo: { saida: '15:30', retorno: '15:45', desconta: false },
    perfil: 'estagio',
    // Como o E2: os 5h da semana se completam no sábado
    sabado: true,
  },
];

/**
 * ===================================================================
 * O FIM DOS 10 MINUTOS (01/12/2026)
 * ===================================================================
 *
 * O primeiro dia sem o combinado dos 10 minutos. Até a véspera, o turno
 * integral fechava 8h10 no relógio, e os 10 minutos juntavam a
 * compensação que pagava a folga de um sábado. Daqui em diante:
 *
 *  - os horários de A, B, C e D são os de `TURNOS` (8h no relógio);
 *  - ninguém junta compensação, nem quem tem horário próprio de 8h10;
 *  - o saldo de compensação que sobrou em 30/11 ZERA — não vai para o
 *    banco de horas (Elias, 30/11/2026).
 *
 * É uma data, e não uma troca de valores, porque os dias até 30/11
 * continuam sendo contados como foram trabalhados.
 */
export const FIM_DOS_10_MINUTOS = '2026-12-01';

/** Os horários de A, B, C e D até 30/11/2026, quando fechavam 8h10. */
const HORARIOS_COM_OS_10_MINUTOS: Record<string, Pick<Turno, 'nome' | 'entrada' | 'saida'>> = {
  A: { nome: 'Turno A · 07:30 às 17:10', entrada: '07:30', saida: '17:10' },
  B: { nome: 'Turno B · 08:20 às 18:00', entrada: '08:20', saida: '18:00' },
  C: { nome: 'Turno C · 08:00 às 17:40 · filiais', entrada: '08:00', saida: '17:40' },
  D: { nome: 'Turno D · 08:20 às 18:00 · filiais', entrada: '08:20', saida: '18:00' },
};

/** Os turnos que mudaram de horário em 01/12/2026. */
export const TURNOS_SEM_OS_10_MINUTOS_DESDE_DEZEMBRO = Object.keys(HORARIOS_COM_OS_10_MINUTOS);

/**
 * A MEIA HORA A MAIS NA CARGA DIÁRIA (Elias, 15/12/2026).
 *
 * Desde 14/12/2026 A, B, C e D saem 30 minutos mais tarde — A 17:30, B e
 * D 18:30, C 18:00 —, com a mesma entrada. As batidas de 14/12 já vinham
 * assim: o A de Pirassununga saiu por volta das 17:30 e o sistema, ainda
 * com a saída das 17:00, lançou +30 a +37 de hora extra para quase todos.
 *
 * Com o almoço de 1h36 (15/12) o dia fecha 8h24; em 14/12, ainda com o
 * almoço de 1h30, fechou 8h30. Os dias de 01 a 13/12 continuam com a
 * saída de antes (`HORARIOS_DE_01_A_13_DE_DEZEMBRO`).
 *
 * O horário próprio (turno P) também ganhou a meia hora, mas ele é dado
 * de cada ficha, com data: muda por `meia-hora-a-mais-no-horario-proprio.sql`.
 */
export const MEIA_HORA_A_MAIS = '2026-12-14';

/** Os horários de A, B, C e D de 01 a 13/12/2026: 8h, sem os 10 minutos e sem a meia hora. */
const HORARIOS_DE_01_A_13_DE_DEZEMBRO: Record<string, Pick<Turno, 'nome' | 'entrada' | 'saida'>> = {
  A: { nome: 'Turno A · 07:30 às 17:00', entrada: '07:30', saida: '17:00' },
  B: { nome: 'Turno B · 08:30 às 18:00', entrada: '08:30', saida: '18:00' },
  C: { nome: 'Turno C · 08:00 às 17:30 · filiais', entrada: '08:00', saida: '17:30' },
  D: { nome: 'Turno D · 08:30 às 18:00 · filiais', entrada: '08:30', saida: '18:00' },
};

/** O dia ainda é da saída sem a meia hora? Sem data, vale o de hoje em diante. */
export const temASaidaSemAMeiaHora = (data?: string): boolean => !!data && data < MEIA_HORA_A_MAIS;

/**
 * O PRIMEIRO DIA DO ALMOÇO DE 1H36 (Elias, 14/12/2026).
 *
 * Com o fim da escala 6x1, o almoço de A, B, C e D ganhou 6 minutos:
 * 1h36, com a entrada e a saída do dia iguais — o dia fechava 7h54, e com
 * a meia hora a mais (`MEIA_HORA_A_MAIS`) fecha 8h24. Vale
 * a partir de 15/12, e não de 01/12: em dezembro quase todo mundo fez o
 * almoço de 1h30, que era o certo (399 dias de 54 pessoas, contra 73
 * perto de 1h36), e recontar daria +6 min de hora extra em cada um —
 * centenas de pedidos na fila por um almoço que estava certo.
 *
 * Quem continuar voltando com 1h30 trabalha 6 min além do previsto: cabe
 * na tolerância do dia (10), e o saldo fecha zero (medido em
 * `almocoDe1h36.test.ts`).
 *
 * A data mora em `escala.ts` (22/12/2026): a escala também precisa dela —
 * em 14/12 o horário da planilha ainda tinha o almoço de 1h30 — e
 * `escala.ts` não pode importar daqui (`tipos.ts` já importa a escala).
 */
export { ALMOCO_DE_1H36 };

/** O almoço de A, B, C e D até 14/12/2026: 1h30. */
const ALMOCO_DE_1H30: Record<string, NonNullable<Turno['intervalo']>> = {
  A: { saida: '12:30', retorno: '14:00', desconta: true },
  B: { saida: '11:00', retorno: '12:30', desconta: true },
  C: { saida: '11:00', retorno: '12:30', desconta: true, livre: true },
  D: { saida: '12:30', retorno: '14:00', desconta: true, livre: true },
};

/** O dia ainda é do almoço de 1h30? Sem data, vale o de hoje em diante. */
export const temOAlmocoDe1h30 = (data?: string): boolean => !!data && data < ALMOCO_DE_1H36;

/** O dia ainda é do tempo dos 10 minutos? Sem data, vale o de hoje em diante. */
export const temOs10Minutos = (data?: string): boolean => !!data && data < FIM_DOS_10_MINUTOS;

/** Sábado: das 8 ao meio-dia, direto, sem intervalo. */
export const TURNO_SABADO = { entrada: '08:00', saida: '12:00' };

export const TURNO_PADRAO = 'A';

/**
 * A PARTIR DE QUANDO O DIA SEM BATIDA É FALTA.
 *
 * Até 30/09/2026 o dia sem nenhuma batida não gerava saldo: passava em
 * branco no espelho e no banco. O Elias viu e pediu a cobrança — mas a
 * partir de 01/10/2026 (decisão dele): 67 pessoas ainda nem tinham
 * entrado no sistema, e cobrar para trás faria cada uma amanhecer devendo
 * o mês inteiro por dias em que batia ponto no papel.
 */
export const INICIO_DA_COBRANCA_DE_FALTAS = '2026-10-01';

/**
 * A PARTIR DE QUANDO A HORA EXTRA DO FERIADO CONTA EM DOBRO.
 *
 * Até aqui a hora trabalhada no feriado entrava no banco de horas como
 * hora comum, 1 para 1. Decisão do Elias (09/12/2026), depois do feriado
 * de Pirassununga em 08/12: a hora extra feita em feriado vale DOBRADA no
 * banco de horas. Só feriado (nacional, estadual ou da cidade da loja) —
 * domingo continua 1 para 1 — e a partir de 08/12/2026: os feriados de
 * antes ficam como foram decididos.
 */
export const INICIO_DO_FERIADO_EM_DOBRO = '2026-12-08';

/**
 * A PARTIR DE QUANDO O PONTO VALE PARA ESTA PESSOA — o mais tarde entre a
 * admissão e o "ponto desde" da ficha ('' se nenhum dos dois).
 *
 * Existe porque o ponto entra na rede por grupos (Elias, 15/10/2026: as 23
 * pessoas de Pirassununga do Fabio e da Dani ainda batiam no papel), e a
 * admissão não serve de corte: é dado trabalhista, sai no AEJ. Falta, dia
 * vazio, "sem bater hoje", o alerta do servidor e o espelho a assinar
 * perguntam AQUI — um lugar só, para nenhum deles cobrar o que outro não cobra.
 */
export const inicioDoPontoDe = (c: { dataAdmissao?: string; pontoDesde?: string } | undefined): string => {
  const admissao = c?.dataAdmissao || '';
  const desde = c?.pontoDesde || '';
  return admissao > desde ? admissao : desde;
};

const emMinutos = (hora: string): number => {
  const [h, m] = hora.split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

export const acharTurno = (chave?: string): Turno =>
  TURNOS.find((t) => t.chave === chave) || TURNOS[0];

/** Quanto dura o intervalo do turno, em minutos (zero sem intervalo). */
export const minutosDoIntervaloDoTurno = (turno: Turno): number =>
  turno.intervalo ? emMinutos(turno.intervalo.retorno) - emMinutos(turno.intervalo.saida) : 0;

/**
 * Minutos contratados num dia útil deste turno.
 *
 * O intervalo sai da conta porque não é trabalho — art. 71 §2º da CLT. É
 * o que faz o estágio da manhã fechar 5h45, e não as 6h que se passam
 * entre entrar e sair.
 */
export const minutosDoTurno = (turno: Turno): number => {
  const permanencia = emMinutos(turno.saida) - emMinutos(turno.entrada);

  /**
   * SÓ O INTERVALO QUE DESCONTA SAI DA CONTA.
   *
   * O almoço sai: o turno A das 07:30 às 17:30, com 1h36 de almoço, fecha 8h24.
   *
   * A pausa de 15 minutos do estágio fica dentro — decisão do Elias.
   * Quem entra 07:30 e sai 13:30 cumpre SEIS horas, e é o que fecha com
   * a regra da casa: "os estagiários que cumprem 6 horas diárias não
   * trabalham aos sábados".
   *
   * Eu tinha descontado os 15 minutos por conta própria, apoiado no art.
   * 71 §2º da CLT. Estava errado sobre a prática da rede: o turno da
   * manhã aparecia como 5h45 e a semana dele como 28h45, quando é 6h e
   * 30h.
   */
  if (!turno.intervalo || !turno.intervalo.desconta) return permanencia;

  return (
    permanencia -
    (emMinutos(turno.intervalo.retorno) - emMinutos(turno.intervalo.saida))
  );
};

/**
 * Quantas batidas este turno espera.
 *
 * Quatro só quando há intervalo QUE DESCONTA: o almoço tira a pessoa do
 * posto e precisa estar no documento. A pausa de 15 minutos não se bate —
 * exigir a saída e a volta de um descanso desse tamanho deixaria o dia
 * eternamente pela metade, que é o defeito que já derrubou o espelho do
 * estágio uma vez por outro caminho.
 */
export const marcacoesDoTurno = (turno: Turno): 2 | 4 =>
  turno.intervalo?.desconta ? 4 : 2;

/**
 * O tamanho da PAUSA deste turno — a que não desconta.
 *
 * Diferente de `minutosDeIntervaloDe`, que só conhece o almoço: aquele
 * sai da jornada e é cobrado quando estoura. Este fica dentro dela e
 * serve de colchão — quem entra atrasado até este tanto abriu mão da
 * pausa, e trabalhou o mesmo que quem parou para tomar café.
 *
 * Zero quando o turno não tem pausa, ou quando o intervalo dele é
 * almoço: almoço não é colchão de nada, é hora que não se trabalha.
 */
export const minutosPausaDoTurno = (turno: Turno): number => {
  if (!turno.intervalo || turno.intervalo.desconta) return 0;
  return emMinutos(turno.intervalo.retorno) - emMinutos(turno.intervalo.saida);
};

/** Os turnos que fazem sentido para este contrato. */
export const turnosDoPerfil = (ehEstagio: boolean): Turno[] =>
  TURNOS.filter((t) => t.perfil === (ehEstagio ? 'estagio' : 'integral'));

/**
 * O TURNO DESTA PESSOA. É por aqui que todo o resto pergunta.
 *
 * Diferente de `acharTurno`, que só procura pela chave: aqui o turno
 * precisa CABER no contrato da pessoa. Um estagiário com o Turno A
 * gravado não recebe 8h10 e quatro batidas — recebe o encaixe do estágio.
 *
 * Isso não é zelo teórico: é o estado real do banco. O formulário sempre
 * salvou um turno, com o A por padrão, e enquanto a jornada saía do setor
 * ninguém percebeu. Obedecer a esse A agora quebraria o espelho de todo
 * estagiário da rede de uma vez.
 *
 * COM A DATA DO DIA, o turno é o daquele dia: até 30/11/2026 o A, o B, o
 * C e o D tinham os 10 minutos (`FIM_DOS_10_MINUTOS`). Quem conta um dia
 * — previsto, horário de cada batida, compensação — passa a data. Sem
 * data, é o horário de hoje em diante: o do cadastro e o da ficha.
 */
export const turnoDe = (
  colaboradorDeHoje?: {
    id?: string;
    turno?: string;
    setor?: string;
    cargo?: string;
    horarioProprio?: HorarioProprio;
    contratosAnteriores?: ContratoAnterior[];
  },
  data?: string
): Turno => {
  // O contrato que valia NAQUELE dia (`fichaNaData`): o estágio de quem saiu dele
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  /**
   * A ESCALA VENCE A FICHA NOS DIAS DELA (Elias, 21/12/2026): desde 14/12 o
   * horário de quem está na escala da Dani sai da escala — inclusive o dia de
   * 9h da semana com sábado. Fora dos dias da escala, vale a ficha.
   */
  const daEscala = turnoDaEscala(colaborador?.id, data);
  if (daEscala) return daEscala;

  if (colaborador?.turno === TURNO_PROPRIO && colaborador.horarioProprio) {
    // O horário que valia NAQUELE dia: o próprio também muda com o tempo
    const naData = horarioProprioNaData(colaborador.horarioProprio, data);
    if (!problemaNoHorarioProprio(naData)) return turnoDoHorarioProprio(naData, ehDeEstagio(colaborador));
  }
  const doPerfil = turnosDoPerfil(ehDeEstagio(colaborador));
  const turno = doPerfil.find((t) => t.chave === colaborador?.turno) || doPerfil[0];
  // Por data: até 30/11 o relógio dos 10 minutos; até 13/12 a saída sem a
  // meia hora; até 14/12 o almoço de 1h30
  const antigo = temOs10Minutos(data)
    ? HORARIOS_COM_OS_10_MINUTOS[turno.chave]
    : temASaidaSemAMeiaHora(data)
      ? HORARIOS_DE_01_A_13_DE_DEZEMBRO[turno.chave]
      : undefined;
  const almoco = temOAlmocoDe1h30(data) ? ALMOCO_DE_1H30[turno.chave] : undefined;
  return antigo || almoco ? { ...turno, ...antigo, ...(almoco ? { intervalo: almoco } : {}) } : turno;
};

/**
 * ============================================================
 * O HORÁRIO PRÓPRIO (Elias, 17/10/2026)
 * ============================================================
 *
 * "Alguns colaboradores têm horários específicos": A e B não bastam. O RH
 * digita entrada, saída para o intervalo, volta e saída — ou só entrada e
 * saída, para quem vai direto. É o mesmo de segunda a sexta; o sábado
 * continua 08:00 às 12:00 (decisões dele).
 *
 * Não é uma segunda regra de jornada: `turnoDe` devolve um Turno montado
 * destes horários, e o espelho, a tolerância de cada batida, o banco de
 * horas e a apuração da madrugada perguntam a `turnoDe` como sempre.
 */
export interface HorarioProprio {
  entrada: string;
  saida: string;
  /** Saída e volta do intervalo; os dois ou nenhum (jornada direta). */
  intervaloSaida?: string;
  intervaloRetorno?: string;
  /**
   * DESDE QUANDO ESTE HORÁRIO VALE, e os que valeram antes (30/11/2026).
   *
   * O horário próprio ficava na ficha sem data: trocar 07:50 por 08:00 no
   * fim dos 10 minutos recontaria novembro com 08:00 — +10 min por dia
   * num espelho já fechado. Cada troca guarda o horário de antes, até a
   * véspera do novo (`trocarHorarioProprio`), e `turnoDe` com a data do
   * dia escolhe o que valia nele (`horarioProprioNaData`).
   */
  desde?: string;
  anteriores?: HorarioProprioAnterior[];
}

/** Um horário próprio que valeu até o dia `ate`, inclusive. */
export interface HorarioProprioAnterior {
  entrada: string;
  saida: string;
  intervaloSaida?: string;
  intervaloRetorno?: string;
  ate: string;
}

/** Só o relógio: entrada, intervalo e saída — sem a data nem o histórico. */
const relogioDoHorario = (h: {
  entrada: string;
  saida: string;
  intervaloSaida?: string;
  intervaloRetorno?: string;
}): HorarioProprio => ({
  entrada: h.entrada,
  saida: h.saida,
  ...(h.intervaloSaida && h.intervaloRetorno ? { intervaloSaida: h.intervaloSaida, intervaloRetorno: h.intervaloRetorno } : {}),
});

/** Os dois horários têm o mesmo relógio? */
export const mesmoHorarioProprio = (a?: HorarioProprio, b?: HorarioProprio): boolean =>
  !!a && !!b && JSON.stringify(relogioDoHorario(a)) === JSON.stringify(relogioDoHorario(b));

/** O horário próprio que valia NESTE dia. Sem data, o de hoje em diante. */
export const horarioProprioNaData = (h: HorarioProprio, data?: string): HorarioProprio => {
  if (!data || !h.anteriores?.length) return h;
  const valeu = [...h.anteriores].sort((x, y) => x.ate.localeCompare(y.ate)).find((a) => data <= a.ate);
  return valeu ? relogioDoHorario(valeu) : h;
};

/** "2026-12-01" → "2026-11-30". */
export const vespera = (data: string): string => {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/**
 * ===================================================================
 * O CONTRATO TEM DATA (Elias, 22/12/2026)
 * ===================================================================
 *
 * O Isaac saiu do estágio (E3, 5h) para auxiliar de estoque em 16/12. O RH
 * mudou a ficha, e o espelho INTEIRO dele passou a ser contado como de
 * efetivo: os dias de estágio viraram débito. A ficha valia para todos os
 * dias, inclusive os de antes da mudança — só o horário próprio tinha data.
 *
 * Agora a mudança de contrato (cargo, setor, turno, carga, sábado,
 * intervalo) guarda o contrato de antes até a véspera do novo, e toda conta
 * de um dia pergunta pela ficha DAQUELE dia (`fichaNaData`). O horário
 * próprio segue com o histórico dele (`trocarHorarioProprio`), que vai
 * junto dentro de cada contrato guardado.
 */
export interface ContratoAnterior {
  /** AAAA-MM-DD: o último dia em que este contrato valeu. */
  ate: string;
  cargo: string;
  setor: string;
  turno?: string;
  cargaHorariaDiariaMinutos?: number;
  cargaSemanalMinutos?: number;
  trabalhaSabado?: boolean;
  temIntervalo?: boolean;
  horarioProprio?: HorarioProprio;
}

/** Os campos da ficha que formam o contrato — os que `fichaNaData` troca. */
type CamposDoContrato = Omit<ContratoAnterior, 'ate'>;

const contratoDe = (c: Partial<CamposDoContrato>): CamposDoContrato => ({
  cargo: c.cargo ?? '',
  setor: c.setor ?? '',
  turno: c.turno,
  cargaHorariaDiariaMinutos: c.cargaHorariaDiariaMinutos ?? undefined,
  cargaSemanalMinutos: c.cargaSemanalMinutos ?? undefined,
  trabalhaSabado: c.trabalhaSabado ?? undefined,
  temIntervalo: c.temIntervalo ?? undefined,
  horarioProprio: c.horarioProprio,
});

/**
 * A FICHA QUE VALIA NESTE DIA. Sem data, ou sem contrato anterior, a de
 * hoje. A devolvida não traz o histórico: pedir de novo não muda nada.
 */
export const fichaNaData = <T extends { contratosAnteriores?: ContratoAnterior[] }>(
  colaborador: T | undefined,
  data?: string
): T | undefined => {
  if (!colaborador || !data || !colaborador.contratosAnteriores?.length) return colaborador;
  const valeu = [...colaborador.contratosAnteriores].sort((a, b) => a.ate.localeCompare(b.ate)).find((a) => data <= a.ate);
  if (!valeu) return colaborador;
  const { ate: _ate, ...contrato } = valeu;
  return { ...colaborador, ...contratoDe(contrato), contratosAnteriores: undefined };
};

/** O contrato mudou entre as duas fichas? (O horário próprio tem o histórico dele.) */
export const mudouOContrato = (antes: Partial<CamposDoContrato>, depois: Partial<CamposDoContrato>): boolean => {
  const a = contratoDe(antes);
  const d = contratoDe({ ...antes, ...depois });
  return (
    a.cargo.trim() !== d.cargo.trim() ||
    a.setor !== d.setor ||
    (a.turno || TURNO_PADRAO) !== (d.turno || TURNO_PADRAO) ||
    a.cargaHorariaDiariaMinutos !== d.cargaHorariaDiariaMinutos ||
    a.cargaSemanalMinutos !== d.cargaSemanalMinutos ||
    a.trabalhaSabado !== d.trabalhaSabado ||
    a.temIntervalo !== d.temIntervalo
  );
};

/**
 * O HISTÓRICO DEPOIS DE UMA MUDANÇA DE CONTRATO que vale desde `valeDesde`.
 *
 * O contrato de antes vale até a véspera. Se `valeDesde` não passa do
 * começo do contrato atual, é CORREÇÃO (escolheu errado): o novo toma o
 * lugar do atual, sem virar histórico — senão o errado ficaria valendo
 * para algum dia. Contrato que valia depois de `valeDesde` sai: o novo
 * manda dali em diante.
 */
export const trocarContrato = (
  antes: Partial<CamposDoContrato> & { contratosAnteriores?: ContratoAnterior[] },
  valeDesde: string
): ContratoAnterior[] => {
  const todos = [...(antes.contratosAnteriores || [])].sort((a, b) => a.ate.localeCompare(b.ate));
  const dia = vespera(valeDesde);
  // Os que terminaram até a véspera ficam como estão
  const ficam = todos.filter((a) => a.ate <= dia);
  const anteriorAte = ficam.length ? ficam[ficam.length - 1].ate : null;
  // O que valia na véspera passa a terminar nela — se ele já valia ali
  const cobria = todos.find((a) => a.ate > dia);
  if (cobria) return anteriorAte === dia ? ficam : [...ficam, { ...cobria, ate: dia }];
  // O atual começou depois da véspera: trocá-lo é correção, não histórico
  if (anteriorAte === dia) return ficam;
  return [...ficam, { ate: dia, ...contratoDe(antes) }];
};

/**
 * O HORÁRIO PRÓPRIO NOVO, guardando o de antes.
 *
 * O de antes vale até a véspera de `valeDesde`. Se `valeDesde` não passa
 * do começo do horário atual, é CORREÇÃO (digitou errado): o novo toma o
 * lugar dele, sem virar histórico — senão o horário errado ficaria
 * valendo para algum dia. Relógio igual não mexe em nada.
 */
export const trocarHorarioProprio = (
  antes: HorarioProprio | undefined,
  novo: HorarioProprio,
  valeDesde: string
): HorarioProprio => {
  if (antes && mesmoHorarioProprio(antes, novo)) return antes;
  const relogio = relogioDoHorario(novo);
  if (!antes) return { ...relogio, desde: valeDesde };
  const anteriores = (antes.anteriores || []).filter((a) => a.ate < valeDesde);
  const correcao = !!antes.desde && valeDesde <= antes.desde;
  if (!correcao) anteriores.push({ ...relogioDoHorario(antes), ate: vespera(valeDesde) });
  return { ...relogio, desde: valeDesde, ...(anteriores.length ? { anteriores } : {}) };
};

/** A chave do turno digitado. O banco aceita 'P' só com o horário completo. */
export const TURNO_PROPRIO = 'P';

/**
 * Pausa de até 15 minutos não sai da jornada — é o colchão do estágio
 * (E1, E3) e não se bate. Acima disso é almoço: sai, e é batido.
 */
export const PAUSA_QUE_NAO_DESCONTA_MINUTOS = 15;

const HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** O que está errado no horário digitado, em português; `null` se está certo. */
export const problemaNoHorarioProprio = (h?: Partial<HorarioProprio>): string | null => {
  if (!h?.entrada || !HORA_VALIDA.test(h.entrada)) return 'Informe a entrada (HH:MM).';
  if (!h.saida || !HORA_VALIDA.test(h.saida)) return 'Informe a saída (HH:MM).';
  const temSaida = !!h.intervaloSaida;
  const temRetorno = !!h.intervaloRetorno;
  if (temSaida !== temRetorno) return 'Informe a saída e a volta do intervalo — ou nenhuma das duas.';
  if (temSaida && (!HORA_VALIDA.test(h.intervaloSaida!) || !HORA_VALIDA.test(h.intervaloRetorno!))) {
    return 'Horário do intervalo inválido (HH:MM).';
  }
  const ordem = [h.entrada, ...(temSaida ? [h.intervaloSaida!, h.intervaloRetorno!] : []), h.saida].map(emMinutos);
  for (let i = 1; i < ordem.length; i++) {
    if (ordem[i] <= ordem[i - 1]) {
      return temSaida
        ? 'Os horários têm de seguir a ordem: entrada, saída para o intervalo, volta, saída.'
        : 'A saída tem de ser depois da entrada.';
    }
  }
  return null;
};

/** O Turno que estes horários formam — o mesmo formato de A e B. */
export const turnoDoHorarioProprio = (h: HorarioProprio, ehEstagio: boolean): Turno => {
  const intervalo =
    h.intervaloSaida && h.intervaloRetorno
      ? {
          saida: h.intervaloSaida,
          retorno: h.intervaloRetorno,
          desconta: emMinutos(h.intervaloRetorno) - emMinutos(h.intervaloSaida) > PAUSA_QUE_NAO_DESCONTA_MINUTOS,
        }
      : undefined;
  return {
    chave: TURNO_PROPRIO,
    nome: `Horário próprio · ${h.entrada} às ${h.saida}`,
    entrada: h.entrada,
    saida: h.saida,
    intervalo,
    perfil: ehEstagio ? 'estagio' : 'integral',
    // Como os turnos do perfil: o integral vem ao sábado, o estágio não. A
    // ficha diz o contrário quando for o caso ("Trabalha aos sábados")
    sabado: !ehEstagio,
  };
};

/** A loja é filial? A matriz e a central de operações (Rede) não são. */
export const unidadesDaLoja = (loja?: string): 'matriz' | 'filiais' =>
  INFORMACOES_LOJAS.find((l) => l.nome === loja)?.tipo === 'Filial' ? 'filiais' : 'matriz';

/**
 * OS TURNOS QUE A PRÓPRIA PESSOA PODE ESCOLHER.
 *
 * Os do perfil dela e da loja dela (`unidades`: Pirassununga não vê os das
 * filiais, nem as filiais os de Pirassununga), sem o encaixe "a definir"
 * (E0): ele é um lugar de espera, não um horário que alguém cumpre. O
 * banco confere a mesma coisa no gatilho `turno_escolhido_uma_vez` —
 * mudou aqui, mude lá. O RH continua podendo pôr qualquer um na ficha.
 */
export const turnosParaEscolher = (colaborador?: { setor?: string; cargo?: string; loja?: string }): Turno[] =>
  turnosDoPerfil(ehDeEstagio(colaborador)).filter(
    (t) => t.chave !== 'E0' && (!t.unidades || t.unidades === unidadesDaLoja(colaborador?.loja))
  );

/**
 * A BATIDA PERGUNTA O HORÁRIO?
 *
 * Todas as 91 fichas estavam no Turno A — o padrão de todo cadastro — e
 * quem entra às 08:20 era cobrado como atrasado 50 minutos todo dia. A
 * pessoa sabe o próprio horário; o sistema pergunta UMA vez, na batida.
 * Depois de confirmado, só o RH ou o TI mudam.
 */
export const precisaEscolherTurno = (colaborador?: { turnoConfirmadoEm?: string }): boolean =>
  !!colaborador && !colaborador.turnoConfirmadoEm;

/** Minutos contratados no sábado. */
export const MINUTOS_SABADO =
  emMinutos(TURNO_SABADO.saida) - emMinutos(TURNO_SABADO.entrada);

/**
 * ===================================================================
 * O DIA ÚTIL É DE 8h PELA CLT. OS 10 MINUTOS SÃO A COMPENSAÇÃO DO SÁBADO.
 * ===================================================================
 *
 * Os turnos A e B vão das 07:30 às 17:10 e das 08:20 às 18:00 com 1h30
 * de almoço: 8h10 no relógio. O sistema cobrava as 8h10 como jornada, e
 * o Elias corrigiu, com a Dani (01/10/2026): a jornada é a da CLT, 8h, e
 * os 10 minutos são um COMBINADO interno — é com eles que a pessoa paga a
 * folga de sábado do mês (cerca de 22 dias × 10 min ≈ 3h40, contra as 4h
 * do sábado).
 *
 * Então o dia útil prevê 8h (o que vai no espelho e na carga semanal, que
 * fica em 44h), e os 10 minutos cumpridos viram CRÉDITO de compensação —
 * que a folga de sábado consome, até as 4h dela. Quem cumpre o horário e
 * tira a folga fecha o mês em zero; ninguém fica devendo por causa dela.
 *
 * O horário do turno não muda: quem sai às 17:10 saiu no horário, e não
 * fez hora extra. Os pedidos na fila continuam medidos contra o RELÓGIO
 * do turno (`apuracaoDoDia`).
 *
 * Só o turno integral sem jornada própria na ficha. Estágio não tem o
 * combinado, e contrato individual manda mais que a escala.
 *
 * O COMBINADO ACABOU EM 01/12/2026, com o fim da escala 6x1
 * (`FIM_DOS_10_MINUTOS`): os turnos passaram a fechar 8h no relógio, e
 * tudo o que está descrito acima vale só para os dias até 30/11.
 */
export const JORNADA_CLT_DIA_UTIL = 8 * 60;

/**
 * Os minutos de compensação do sábado que o dia útil desta pessoa carrega.
 *
 * ZERO DESDE 01/12/2026 (`FIM_DOS_10_MINUTOS`), para todo mundo — também
 * para o horário próprio que ainda fecha 8h10: o combinado acabou, e o
 * que passa das 8h deixa de ser compensação. Sem data, vale a regra de
 * hoje em diante.
 */
export const compensacaoDoSabadoDe = (
  colaboradorDeHoje?: {
    cargaHorariaDiariaMinutos?: number | null;
    turno?: string;
    setor?: string;
    cargo?: string;
    horarioProprio?: HorarioProprio;
    contratosAnteriores?: ContratoAnterior[];
  },
  data?: string
): number => {
  if (!temOs10Minutos(data)) return 0;
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  // `!= null`: ver `minutosDeDiaUtilDe`
  if (colaborador?.cargaHorariaDiariaMinutos != null) return 0;
  const turno = turnoDe(colaborador, data);
  if (turno.perfil !== 'integral') return 0;
  return Math.max(0, minutosDoTurno(turno) - JORNADA_CLT_DIA_UTIL);
};

/**
 * Jornada padrão quando o colaborador não tem carga própria cadastrada:
 * as 8h da CLT (o turno A e o B fecham 8h10 no relógio — ver acima).
 */
export const CARGA_HORARIA_PADRAO_MINUTOS = JORNADA_CLT_DIA_UTIL;

/**
 * A semana contratada de quem cumpre o turno inteiro.
 *
 * Cinco dias úteis de 8h mais quatro horas de sábado: 44h, a da CLT. Os
 * 10 minutos diários do relógio são a compensação do sábado, e não
 * jornada (ver `JORNADA_CLT_DIA_UTIL`).
 */
export const MINUTOS_SEMANA_PADRAO = CARGA_HORARIA_PADRAO_MINUTOS * 5 + MINUTOS_SABADO;

/**
 * O FECHAMENTO DO SALDO DE COMPENSAÇÃO DO SÁBADO de uma pessoa num mês
 * (tabela `compensacao_sabado`). A conta está em `compensacaoDoSabado.ts`.
 */
export interface CompensacaoDoMes {
  colaboradorId: string;
  /** AAAA-MM */
  mes: string;
  /** O saldo que veio do mês anterior. */
  anterior: number;
  /** Os 10 min de cada dia útil fechado no mês. */
  juntada: number;
  /** Folgas de sábado aprovadas no mês. */
  folgas: number;
  /** O que as folgas consumiram — até 4h cada, nunca além do disponível. */
  consumida: number;
  /** O que segue para o mês seguinte. */
  saldoFinal: number;
}


/** A semana do estágio: 30 horas, cheguem elas como chegarem. */
export const MINUTOS_SEMANA_ESTAGIO = 30 * 60;

/** Jornada diária de estágio quando a ficha não diz outra coisa. */
export const MINUTOS_DIA_ESTAGIO = 6 * 60;

/**
 * Esta pessoa é de estágio?
 *
 * Pelo SETOR, que é o que a rede já cadastra. É só o PADRÃO: o que vale de
 * verdade são os campos da ficha, porque entre os estagiários há contratos
 * diferentes — e um dia pode haver estagiário fora do setor Estágio.
 */
export const ehDeEstagio = (colaborador?: {
  setor?: string;
  cargo?: string;
}): boolean =>
  (colaborador?.setor || '').toLowerCase().includes('está') ||
  (colaborador?.setor || '').toLowerCase().includes('esta') ||
  (colaborador?.cargo || '').toLowerCase().includes('estagi');

/**
 * ===================================================================
 * QUANTO É UM DIA ÚTIL DESTA PESSOA. Uma pergunta, uma resposta.
 * ===================================================================
 *
 * A ficha vence o turno; sem ficha, vale o relógio do turno.
 *
 * Isto já estava escrito em CINCO lugares, e eles discordavam entre si.
 * O estrago era visível e ninguém sabia de onde vinha:
 *
 *  - `cargaPrevistaEmMinutos` cobrava do dia útil o número da FICHA...
 *  - ...mas o sábado do estágio calculava a sobra da semana pelo TURNO,
 *    então a semana não fechava: sobravam 1h15 sem dono.
 *  - `cargaSemanalDe` também somava pelo TURNO, e dizia que a semana da
 *    pessoa era 29h enquanto o espelho previa 27h45.
 *  - O cabeçalho do Banco de Horas mostrava o TURNO — com um comentário
 *    dizendo "o mesmo número que o espelho usa", que não era verdade: o
 *    cabeçalho dizia 5h e as linhas embaixo cobravam 4h45.
 *  - A ficha do colaborador, igual.
 *
 * Cabeçalho que discorda da tabela embaixo dele é pior do que cabeçalho
 * nenhum — e foi por aí que o saldo da Lyvia ficou impossível de
 * explicar.
 *
 * `!= null` PEGA O NULL E O UNDEFINED, e a diferença não é estilo: o
 * banco guarda `null` desde a migração que limpou a jornada automática,
 * e `null !== undefined` é verdadeiro. Com `!==` a função devolveria
 * `null`, que vira ZERO na subtração.
 */
export const minutosDeDiaUtilDe = (
  colaborador?: {
    cargaHorariaDiariaMinutos?: number | null;
    turno?: string;
    setor?: string;
    cargo?: string;
    horarioProprio?: HorarioProprio;
    contratosAnteriores?: ContratoAnterior[];
  },
  /** O dia contado: até 30/11/2026 o turno tinha os 10 minutos. */
  data?: string
): number => {
  // A carga própria que valia NAQUELE dia (`fichaNaData`)
  const naData = fichaNaData(colaborador, data);
  return naData?.cargaHorariaDiariaMinutos != null
    ? naData.cargaHorariaDiariaMinutos
    : // O relógio do turno menos a compensação do sábado: o A e o B dão 8h
      // (8h10 − 10 até 30/11/2026; 8h − 0 desde 01/12)
      minutosDoTurno(turnoDe(naData, data)) - compensacaoDoSabadoDe(naData, data);
};

/**
 * A carga da semana desta pessoa.
 *
 * SAI DO TURNO DELA, e não de uma constante por setor. Era
 * `estágio ? 30h : 44h50` — dois números para uma rede que tem cinco
 * jornadas diferentes, e que por isso errava três delas.
 *
 * A conta é o relógio: os dias úteis do turno, mais o sábado se ela vem
 * ao sábado. Quem tem carga própria na ficha continua vencendo tudo isso
 * — é o contrato individual, e ele manda.
 *
 * O que cada turno fecha por semana — MEDIDO, e não de memória: estes
 * números saem de `minutosDoTurno` rodando sobre `TURNOS`.
 *
 *   A / B  8h24 × 5 + 4h de sábado  = 46h00   (desde 15/12/2026; 46h30 em 14/12; 44h até 13/12)
 *   E0    6h00 × 5                 = 30h00
 *   E1     6h00 × 5                 = 30h00   (a pausa de 15min fica DENTRO)
 *   E2     5h00 × 5 + 4h de sábado  = 29h00
 *   E3     5h00 × 5 + 4h de sábado  = 29h00   (a pausa de 15min fica DENTRO)
 *
 * A tabela aqui dizia E1 5h45, E2 5h00 e E3 4h45 — os números de ANTES
 * de o Elias decidir que a pausa do estágio é paga. O texto de
 * `minutosDoTurno` já explicava a decisão, e esta tabela ficou para trás
 * contando a versão velha. Comentário errado engana quem vem depois.
 *
 * O E2 e o E3 vêm ao sábado pelo próprio turno: é o caso que o Elias
 * descreveu, de quem completa no sábado o que não fecha na semana. A
 * ficha só precisa dizer algo quando a pessoa foge do turno.
 *
 * O DIA ÚTIL VEM DE `minutosDeDiaUtilDe`, e não do turno direto: quem
 * tem jornada própria na ficha tem de ter a semana somada com ELA, senão
 * esta função diz 29h e o espelho da mesma pessoa prevê 27h45.
 *
 * A DATA, QUANDO HÁ, É A DA SEMANA QUE SE MOSTRA. Sem ela vale a regra de
 * hoje em diante. Desde o almoço de 1h36 (15/12/2026) o integral fecha
 * 43h30; uma semana de novembro, aberta no relatório, tem de dizer as 44h
 * que os dias dela somam — e não o contrato de hoje ao lado do previsto
 * de então.
 */
export const cargaSemanalDe = (colaboradorDeHoje?: {
  cargaSemanalMinutos?: number | null;
  cargaHorariaDiariaMinutos?: number | null;
  turno?: string;
  trabalhaSabado?: boolean;
  setor?: string;
  cargo?: string;
  contratosAnteriores?: ContratoAnterior[];
}, data?: string): number => {
  // O contrato que valia NAQUELE dia (`fichaNaData`)
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  // `!= null`: ver `minutosDeDiaUtilDe`. Era `!== undefined`, e o banco
  // guarda `null` — a função devolvia `null`, que vira zero na conta.
  if (colaborador?.cargaSemanalMinutos != null) {
    return colaborador.cargaSemanalMinutos;
  }

  const uteis = minutosDeDiaUtilDe(colaborador, data) * 5;

  return uteis + (trabalhaNoSabado(colaborador, data) ? MINUTOS_SABADO : 0);
};

/**
 * Esta pessoa trabalha aos sábados?
 *
 * QUEM RESPONDE É O TURNO: o de 6h (E0, E1) não vem — já fechou a semana
 * de segunda a sexta; o de 5h (E2, E3) vem, e o sábado completa as 29h.
 * A ficha só vence o turno quando diz algo de propósito.
 */
export const trabalhaNoSabado = (
  colaboradorDeHoje?: {
    trabalhaSabado?: boolean;
    turno?: string;
    setor?: string;
    cargo?: string;
    contratosAnteriores?: ContratoAnterior[];
  },
  /** O dia: vale o contrato daquele dia (`fichaNaData`). Sem ele, o de hoje. */
  data?: string
): boolean => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  return colaborador?.trabalhaSabado ?? turnoDe(colaborador, data).sabado;
};

/**
 * O dia desta pessoa tem intervalo?
 *
 * QUEM RESPONDE É O TURNO. Antes era um `temIntervalo` na ficha, separado
 * do turno — a mesma pergunta em dois lugares, que é como este sistema já
 * passou a discordar de si mesmo quatro vezes.
 *
 * E discordava mesmo: o turno sempre trazia almoço de 1h30, e a ficha
 * podia dizer "sem intervalo". O estagiário das 07:30 às 13:30, que para
 * 15 minutos, não era nenhum dos dois.
 *
 * A ficha ainda vence quando alguém marca explicitamente — é a exceção
 * combinada com a área, e some junto do campo se um dia ele sair.
 */
export const temIntervaloNoDia = (
  colaboradorDeHoje?: {
    temIntervalo?: boolean;
    turno?: string;
    setor?: string;
    cargo?: string;
    contratosAnteriores?: ContratoAnterior[];
  },
  /** O dia: vale o contrato daquele dia (`fichaNaData`). Sem ele, o de hoje. */
  data?: string
): boolean => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  return colaborador?.temIntervalo ?? !!turnoDe(colaborador, data).intervalo?.desconta;
};

/**
 * O intervalo contratado desta pessoa, em minutos.
 *
 * Existe porque 15 minutos e 1h36 são coisas diferentes na hora de dizer
 * "seu intervalo passou do contratado". Antes a conta pegava o almoço do
 * turno A para todo mundo, e cobrava do estagiário um almoço que ele não
 * tem.
 */
export const minutosDeIntervaloDe = (colaborador?: {
  turno?: string;
  setor?: string;
  cargo?: string;
}, data?: string): number => {
  // O do DIA da batida: até 14/12/2026 o almoço tinha 1h30, desde 15/12 1h36
  const turno = turnoDe(colaborador, data);
  // Só o intervalo que DESCONTA é cobrado: a pausa de 15 minutos não sai
  // da jornada, e por isso não há excedente a apurar nela
  if (!turno.intervalo?.desconta) return 0;
  return minutosDoIntervaloDoTurno(turno);
};

/**
 * Tolerancia diaria padrao, em minutos.
 *
 * Dez minutos e o limite do art. 58 par. 1 da CLT: variacoes de ate 5 minutos
 * por marcacao, limitadas a 10 no dia, nao sao jornada extraordinaria. O
 * numero fica configuravel, mas o padrao sai da lei e nao de gosto.
 */
export const TOLERANCIA_PONTO_PADRAO_MINUTOS = 10;

/**
 * O limite POR MARCACAO do art. 58 §1o da CLT.
 *
 * "variacoes de horario no registro de ponto nao excedentes de CINCO
 * minutos, observado o limite maximo de DEZ minutos diarios."
 *
 * Sao dois limites, e vale o que for atingido primeiro.
 */
export const TOLERANCIA_POR_MARCACAO_PADRAO_MINUTOS = 5;

/**
 * A tolerância do INTERVALO DE ALMOÇO, que é outra regra.
 *
 * Soma-se o quanto a saída e o retorno do almoço fugiram do horário; até
 * 5 minutos no total não geram saldo. Não é a regra de 5 por marcação da
 * entrada/saída, e o almoço não tem os 10 do dia. Decisão do Elias:
 * "pequenas variações de marcação de até 5 minutos no total, somando as
 * diferenças ocorridas no início e no término do intervalo".
 */
export const TOLERANCIA_INTERVALO_PADRAO_MINUTOS = 5;

/** Comeco da jornada, quando a rede nao configurou outro. */
export const HORARIO_ENTRADA_PADRAO = '08:00';

/** Intervalo de almoco contratado, quando nao configurado. */
export const INTERVALO_ALMOCO_PADRAO_MINUTOS = 60;

/**
 * `sistema` é o registro do grupo — "Ana adicionou Bia", "Caio saiu" —,
 * escrito só pelas funções do banco (grupos-de-todos.sql).
 */
export type TipoMensagem = 'texto' | 'recado_voz' | 'arquivo' | 'imagem' | 'sistema';

export interface Mensagem {
  id: string;
  conversaId: string;
  remetenteId: string;
  texto?: string;
  tipo: TipoMensagem;
  audioUrl?: string;
  audioDuracao?: number; // em segundos
  arquivoNome?: string;
  arquivoTamanho?: string;
  // Conteúdo do anexo em data URL. Sem ele o download não teria o que entregar.
  arquivoUrl?: string;
  imagemUrl?: string;
  legenda?: string;
  criadoEm: string; // ISO string
  horaFormatada: string; // ex: "14:35"
  lida: boolean;
  lidaPor?: string[]; // IDs dos colaboradores que visualizaram
  visualizadaEm?: string; // Data/hora da confirmação de visualização
  ehEncaminhada?: boolean; // Indicador de mensagem encaminhada
  editadaEm?: string; // Quando foi alterada pelo autor, se foi
  /** Apagada (mensagem-apagada.sql): o lugar fica, o conteúdo já saiu no banco */
  apagadaEm?: string;
  // Caminho do anexo no armazenamento. As URLs acima trazem o conteudo
  // pronto para exibir; este campo e o endereco permanente dele no banco.
  anexoCaminho?: string;
  ehAvisoDirecao?: boolean;
  /**
   * A PUBLICAÇÃO QUE ESTE RECADO ANUNCIA.
   *
   * O chat recebe um aviso curto — o que é, de quem, de que categoria —
   * e um botão que abre a publicação inteira. Sem o id, o botão só
   * conseguiria levar à Central e deixar a pessoa procurar qual das
   * publicações era; com dez avisos na semana, isso é procurar.
   *
   * Opcional porque só o recado da Central tem. Toda outra mensagem do
   * sistema continua sem ele.
   */
  publicacaoId?: string;
  /**
   * A PEÇA DA COTAÇÃO QUE ESTE RECADO RESPONDE (Elias, 21/10/2026).
   *
   * O comprador responde e o vendedor recebe um cartão com a peça, o valor
   * e o botão que abre a cotação respondida — sem pesquisar de novo.
   * Só a resposta do comprador tem; toda outra mensagem continua sem ele.
   */
  cotacaoCodigo?: string;
  /**
   * A ENCOMENDA QUE ESTE RECADO ACOMPANHA (pedidos-compras): "Sua encomenda
   * foi realizada", "Sua peça está em conferência" — esta com o botão
   * Recebi, que encerra a encomenda sem sair do chat.
   */
  encomendaId?: string;
  /** O recado que o BANCO escreveu (SPEC-comunicacao-recebimento): todas as peças do vendedor naquele passo */
  encomendaIds?: string[];
  /** De que passo é o recado: pedido_realizado, em_transferencia, em_conferencia, cancelada, problema… */
  avisoEncomenda?: string;
  /**
   * Ainda subindo. So no aparelho — nunca vai para o banco.
   *
   * Aparece assim que a pessoa aperta enviar. Sem isso, a tela ficava parada
   * ate seis idas ao banco terminarem, e a pessoa apertava enviar de novo
   * achando que nao tinha funcionado.
   *
   * Nao ha estado de "falhou": mensagem recusada pelo banco e REMOVIDA do
   * aparelho, porque mensagem que nao gravou nao foi enviada.
   */
  envio?: 'enviando';
  /**
   * Fixada no alto da conversa, a vista de todos os participantes.
   * Diferente de fixar CONVERSA na lista, que e preferencia de cada um.
   */
  /**
   * A mensagem que esta responde, quando é uma resposta.
   *
   * Guarda só o id. O texto citado é montado na hora, a partir da mensagem
   * original — copiar o texto junto pareceria mais simples e criaria uma
   * segunda verdade: original editado ou apagado, e a citação continuaria
   * mostrando o que já não existe.
   */
  respondendoA?: string;
  fixadaEm?: string;
  fixadaPorId?: string;
  reacoes?: Record<string, string[]>; // ex: { '👍': ['colab-1', 'colab-2'], '✅': ['colab-3'] }
}

export type TipoConversa = 'individual' | 'grupo';

export interface Conversa {
  id: string;
  tipo: TipoConversa;
  nome: string;
  foto?: string;
  participantesIds: string[];
  ultimaMensagem?: {
    texto: string;
    hora: string;
    remetenteId: string;
    tipo: TipoMensagem;
  };
  naoLidas: number;
  atualizadoEm: string;
  // Campos específicos de grupo
  descricao?: string;
  criadoPorId?: string;
  /** Quem administra o grupo: adiciona, remove, edita (grupos-de-todos.sql). */
  administradoresIds?: string[];
  /**
   * Quando EU saí deste grupo. Saindo, a conversa fica na minha lista só
   * com o que veio antes — sem escrever, sem receber —, até eu apagá-la.
   */
  euSaiEm?: string;
  /**
   * Quando EU entrei (`participantes.entrou_em`, a hora do banco). No canal
   * oficial, o que veio antes não conta como não lido (contaComoNaoLida).
   */
  euEntreiEm?: string;
  apenasGestoresPublicam?: boolean; // ex: "Avisos da Rede" onde só nível 3+ publica
  ehSistemaPadrao?: boolean;
}

/**
 * As abas da barra de baixo.
 *
 * GRUPOS SAIU, e CENTRAL entrou. As duas mudanças são a mesma:
 *
 * Grupo é conversa. Ocupava uma aba inteira para mostrar uma lista que
 * cabe dentro de Conversas — e a pessoa tinha de lembrar em qual das
 * duas abas estava a mensagem que procurava.
 *
 * A vaga foi para a CENTRAL, e isso conserta um furo grave: ela morava
 * dentro de "Gerenciar", atrás da permissão `avisos_direcao`, que nasce
 * na liderança. Publicava-se um comunicado para as 89 pessoas e umas 70
 * não tinham tela nenhuma onde vê-lo. O sistema mandava para um lugar
 * que a maior parte da rede não alcança.
 */
export const ABAS_PRINCIPAIS = [
  'conversas',
  'central',
  'ponto',
  'painel',
  // Os aplicativos internos (Cotar, Margens…): ferramentasInternas.ts
  'ferramentas',
  'eu',
] as const;

export type AbaPrincipal = (typeof ABAS_PRINCIPAIS)[number];

export interface RegistroAuditoria {
  id: string;
  dataHora: string;
  usuarioNome: string;
  acao: string;
  categoria: 'usuario' | 'grupo' | 'aviso' | 'sistema' | 'seguranca';
  detalhes: string;
}

export interface ConfiguracaoSistema {
  nomeEmpresa: string;
  /**
   * Quais ferramentas cada nivel enxerga. Chave da ferramenta -> niveis.
   *
   * E configuracao da REDE, nao do aparelho: o administrador muda num lugar
   * e vale em todos. Vazio significa "vale o padrao do catalogo", nunca
   * "ninguem ve nada" nem "todo mundo ve tudo".
   */
  permissoesFerramentas?: Record<string, number[]>;
  /**
   * Tolerancia diaria, em minutos, sobre a diferenca AGREGADA do dia.
   *
   * Dentro dela a diferenca entra no banco sem passar por ninguem; fora
   * dela, o dia inteiro vira pendencia com o valor CHEIO — a tolerancia e
   * tudo-ou-nada por dia, nao um desconto.
   *
   * Configuravel de proposito: era um numero fixo espalhado pelo codigo, e
   * mudar exigia deploy.
   */
  toleranciaPontoMinutos?: number;
  /**
   * Tolerancia por MARCACAO, o outro limite do art. 58 §1o da CLT.
   *
   * A lei traz dois numeros, e valem juntos: variacoes de ate 5 minutos em
   * CADA marcacao, observado o maximo de 10 minutos no dia.
   *
   * O sistema tinha so o segundo, e por isso era mais permissivo que a lei
   * num caso: uma unica variacao de 6 a 10 minutos passava batida. Quem
   * saia 8 minutos mais cedo nao gerava nada; pela lei, esses 8 minutos
   * contam.
   *
   * Nunca era mais rigido que a lei — entao nao houve cobranca indevida,
   * so deixou de contar o que deveria.
   */
  toleranciaPorMarcacaoMinutos?: number;
  /** Horario em que a jornada comeca, para saber se a entrada atrasou. */
  horarioEntradaPadrao?: string;
  /** Intervalo de almoco contratado, para saber se o retorno atrasou. */
  intervaloAlmocoPadraoMinutos?: number;
  /** Meses de conversa guardados antes da limpeza automatica. */
  mesesHistoricoConversas: number;
  /** Quando a limpeza rodou pela ultima vez. */
  ultimaLimpezaConversas?: string;
  /**
   * Periodo de teste: a rede esta experimentando o sistema.
   *
   * Existe para quem usa saber que pode reclamar. Sem o aviso, a pessoa
   * encontra um defeito, conclui que o sistema e assim mesmo e volta para o
   * grupo do WhatsApp — e ninguem fica sabendo do defeito.
   */
  emPeriodoDeTeste?: boolean;
  modoManutencao: boolean;
  permitirCriacaoGruposPorOperadores: boolean;
}

export type PrioridadeAviso = 'geral' | 'atencao' | 'urgente';

export const PRIORIDADES_AVISO: PrioridadeAviso[] = ['urgente', 'atencao', 'geral'];

export const ROTULO_PRIORIDADE: Record<PrioridadeAviso, string> = {
  urgente: 'Urgente',
  atencao: 'Atenção',
  geral: 'Geral',
};

/**
 * O QUE SE PUBLICA NA CENTRAL DA DIREÇÃO.
 *
 * Era só aviso: um recado com data, que se lê e se esquece. Mas o que
 * chega à loja não é só recado — é a tabela de preço, o passo a passo do
 * fechamento de caixa, o formulário de férias. Essas coisas viviam no
 * grupo do WhatsApp e sumiam na rolagem.
 *
 * São TRÊS TIPOS na mesma prateleira, porque quem procura não sabe de
 * antemão se o que quer é aviso ou documento — sabe o assunto:
 *
 *  - `aviso` — o recado com data. Vale no dia e envelhece.
 *  - `documento` — o arquivo que se guarda e se consulta. Não envelhece.
 *  - `tutorial` — o passo a passo. Não envelhece, e é para quem chegou
 *    agora tanto quanto para quem esqueceu.
 */
export type TipoPublicacao = 'aviso' | 'documento' | 'tutorial';

export const TIPOS_PUBLICACAO: TipoPublicacao[] = ['aviso', 'documento', 'tutorial'];

export const ROTULO_TIPO_PUBLICACAO: Record<TipoPublicacao, string> = {
  aviso: 'Avisos',
  documento: 'Documentos',
  tutorial: 'Tutoriais',
};

/**
 * O MESMO RÓTULO NO SINGULAR, escrito e não calculado.
 *
 * A aba diz "Tutoriais"; o botão de criar diz "Tutorial". A tela tirava
 * o "s" com `replace(/s$/, '')` e escrevia **"Tutoriai"** — porque
 * português não faz plural tirando letra.
 *
 * Duas palavras, duas entradas. Tipo novo não compila sem as duas.
 */
export const ROTULO_TIPO_PUBLICACAO_SINGULAR: Record<TipoPublicacao, string> = {
  aviso: 'Aviso',
  documento: 'Documento',
  tutorial: 'Tutorial',
};

/**
 * ENVELHECE OU NÃO.
 *
 * Aviso antigo é ruído — ninguém quer o comunicado de inventário do ano
 * passado no topo. Documento e tutorial são o contrário: o mais
 * consultado costuma ser o mais antigo, e escondê-lo por idade seria
 * esconder a tabela de preços que vale desde sempre.
 *
 * `Record` de propósito: tipo novo não compila sem que alguém decida.
 */
export const PUBLICACAO_ENVELHECE: Record<TipoPublicacao, boolean> = {
  aviso: true,
  documento: false,
  tutorial: false,
};

/**
 * A GAVETA. É o que a pessoa usa para achar sem saber o título.
 *
 * Lista fechada de propósito: categoria digitada à mão vira "RH",
 * "Rh", "Recursos Humanos" e "rh " em quatro publicações, e nenhuma
 * busca acha as quatro.
 */
export type CategoriaPublicacao =
  | 'operacional'
  | 'rh'
  | 'comercial'
  | 'institucional'
  | 'seguranca';

export const CATEGORIAS_PUBLICACAO: CategoriaPublicacao[] = [
  'operacional',
  'rh',
  'comercial',
  'institucional',
  'seguranca',
];

export const ROTULO_CATEGORIA: Record<CategoriaPublicacao, string> = {
  operacional: 'Operacional',
  rh: 'RH',
  comercial: 'Comercial',
  institucional: 'Institucional',
  seguranca: 'Segurança',
};

/**
 * PARA QUEM VAI.
 *
 * Era um campo só, `lojaDestino`, com 'Todas' ou uma loja. Não dava
 * para mandar ao setor de Balcão das cinco lojas, nem para três pessoas
 * específicas — e um comunicado que chega a 89 pessoas quando interessa
 * a 3 ensina as 89 a ignorar comunicado.
 *
 * Quatro alcances, e uma publicação pode ter vários:
 *
 *  - `rede` — todo mundo. O valor é ignorado.
 *  - `loja` — uma unidade. O valor é o nome dela.
 *  - `setor` — um setor, em todas as lojas. O valor é o nome dele.
 *  - `pessoa` — o id de um colaborador.
 */
export type AlcanceDestino = 'rede' | 'loja' | 'setor' | 'pessoa';

export interface DestinoPublicacao {
  alcance: AlcanceDestino;
  /** Nome da loja, nome do setor ou id da pessoa. Vazio quando `rede`. */
  valor: string;
}

/** Quem leu uma publicação, e quando. */
export interface LeituraPublicacao {
  colaboradorId: string;
  lidoEm: string;
  confirmado: boolean;
}

export interface AvisoRede {
  id: string;
  titulo: string;
  conteudo: string;
  prioridade: PrioridadeAviso;
  tipo: TipoPublicacao;
  categoria: CategoriaPublicacao;
  autorId: string;
  autorNome: string;
  autorCargo: string;
  criadoEm: string;
  horaFormatada: string;
  dataPorExtenso: string;
  fixadoNoTopo: boolean;
  /**
   * MANTIDO, e não substituído por `destinos`.
   *
   * São 24 publicações antigas gravadas só com ele. Trocar a coluna
   * deixaria todas elas sem destino nenhum — ou seja, invisíveis para
   * todo mundo no dia da migração. `alcanca()` lê as duas: `destinos`
   * quando existe, este campo quando não.
   */
  lojaDestino: Loja | 'Todas';
  destinos?: DestinoPublicacao[];
  /** O arquivo anexado — é o que faz "documento" ser documento. */
  anexoCaminho?: string;
  anexoNome?: string;
  /** Exige ciência assinada: some da lista de quem leu sem confirmar. */
  exigeConfirmacao?: boolean;
  lidoPorIds: string[];
  confirmacoesIds: string[];
  /**
   * O CONVITE (central-convite.sql, 10/12/2026): as opções que quem publica
   * escreveu (SIM / NÃO, QUERO / NÃO QUERO…) e até quando dá para
   * responder. Sem opções, a publicação não pede resposta.
   */
  opcoesResposta?: string[];
  prazoResposta?: string;
  /** As respostas que esta pessoa pode ver: a dela, ou todas para quem vê "quem leu". */
  respostas?: RespostaConvite[];
}

export interface RespostaConvite {
  colaboradorId: string;
  resposta: string;
  respondidoEm: string;
}

export interface SolicitacaoRadioAoVivo {
  deId: string;
  paraId?: string; // se conversa individual
  grupoId?: string; // se grupo
  conversaId: string;
  nomeFalante: string;
  fotoFalante: string;
  iniciadoEm: number;
}

// ============================================================
// BANCO DE HORAS E REGISTRO DE PONTO
// ============================================================

/** As quatro marcações da jornada, sempre nesta ordem. */
export type TipoMarcacao = 'entrada' | 'saida_almoco' | 'retorno_almoco' | 'saida';

export const ORDEM_MARCACOES: TipoMarcacao[] = [
  'entrada',
  'saida_almoco',
  'retorno_almoco',
  'saida',
];

export const ROTULO_MARCACAO: Record<TipoMarcacao, string> = {
  entrada: 'Entrada',
  saida_almoco: 'Saída para almoço',
  retorno_almoco: 'Retorno do almoço',
  saida: 'Saída',
};

/** Como a marcação foi comprovada. */
/**
 * `preenchimento_turno` é o único que NÃO veio de gente.
 *
 * O sistema escreve o horário do turno num dia que ficou vazio, para o
 * RH não ter de digitar quatro batidas por pessoa por dia. Isso é criar
 * registro trabalhista por dedução — e por isso ele nunca se confunde
 * com batida nem com correção: tem cor própria no espelho, fica na
 * Auditoria e pode ser desfeito.
 */
export type MetodoMarcacao =
  | 'qrcode'
  | 'codigo_manual'
  | 'ajuste_rh'
  | 'ajuste_lider'
  | 'preenchimento_turno';

/**
 * A marcação foi escrita por alguém, e não batida pela pessoa?
 *
 * Existe porque agora há DOIS tipos de correção — a do RH e a do
 * líder/gerente na fila de aprovação. Toda tela que destaca marcação
 * corrigida pergunta aqui; comparar com `'ajuste_rh'` na mão faria a
 * correção do líder passar despercebida no espelho, que é exatamente o
 * que o destaque existe para evitar.
 */
export const ehMarcacaoCorrigida = (metodo?: MetodoMarcacao): boolean =>
  metodo === 'ajuste_rh' || metodo === 'ajuste_lider';

/**
 * A marcação foi DEDUZIDA do turno, e não escrita por alguém?
 *
 * Separada de `ehMarcacaoCorrigida` de propósito. Correção tem autor e
 * justificativa: uma pessoa afirmou o horário. Preenchimento é o sistema
 * supondo pelo contrato — e quem confere o documento precisa distinguir
 * as duas coisas sem ter de perguntar a ninguém.
 */
export const ehMarcacaoPreenchida = (metodo?: MetodoMarcacao): boolean =>
  metodo === 'preenchimento_turno';

export interface RegistroPonto {
  id: string;
  colaboradorId: string;
  data: string; // AAAA-MM-DD no fuso local
  tipo: TipoMarcacao;
  horario: string; // ISO completo do instante da marcação
  horaFormatada: string; // ex: "08:03"
  metodo: MetodoMarcacao;
  loja: Loja; // loja onde o ponto foi comprovado
  criadoEm: string;
  // Preenchidos apenas quando o RH lança ou corrige uma marcação
  ajustadoPorId?: string;
  ajustadoPorNome?: string;
  justificativa?: string;
  /**
   * O COMPROVANTE DA BATIDA — carimbado pelo banco na hora da batida
   * (cpf-e-comprovante.sql) e nunca mais alterado, nem por correção.
   * Ausentes no modo local e nas batidas de antes do carimbo chegar.
   */
  nsr?: number;
  /** O instante registrado na batida; `horario` pode ter sido corrigido depois. */
  registradoEm?: string;
  /** O CNPJ do empregador na hora da batida, só dígitos. */
  cnpjEmpregador?: string;
  /** SHA-256 de "NSR|CNPJ|data|hora registrada (UTC)|colaborador". */
  codigoVerificacao?: string;
  /**
   * Só no comprovante de uma marcação que NÃO entrou na jornada
   * (marcacao-original.sql): ela existe como original, com NSR, e vai
   * para o RH tratar. Nunca está numa linha de `registros_ponto`.
   */
  foraDaJornada?: MotivoForaDaJornada;
}

/**
 * POR QUE UMA MARCAÇÃO FICOU FORA DA JORNADA — o mesmo valor de
 * `marcacoes_originais.fora_da_jornada`. A Portaria proíbe recusar a
 * marcação; a que não cabe nas quatro do dia é registrada e tratada.
 */
export type MotivoForaDaJornada = 'domingo' | 'jornada_completa' | 'fora_de_ordem' | 'repetida';

export const ROTULO_FORA_DA_JORNADA: Record<MotivoForaDaJornada, string> = {
  domingo: 'Domingo não tem jornada',
  jornada_completa: 'A jornada de hoje já estava concluída',
  fora_de_ordem: 'Fora da ordem da jornada',
  repetida: 'Esta marcação já tinha sido feita hoje',
};

/** Jornada consolidada de um dia para um colaborador. */
export interface JornadaDia {
  data: string; // AAAA-MM-DD
  colaboradorId: string;
  marcacoes: Partial<Record<TipoMarcacao, RegistroPonto>>;
  minutosTrabalhados: number;
  minutosIntervalo: number;
  /** O contrato do dia, limpo — é o que o cabeçalho e a ficha mostram. */
  minutosPrevistos: number;
  /**
   * O previsto DEPOIS da pausa que o dia absorveu.
   *
   * Quem soma a semana soma ESTE, e não o de cima: é o que faz
   * `trabalhado − previsto` dar o mesmo número que a soma dos saldos. Com
   * o previsto cheio, a aba Ponto da Lyvia dizia −1h15 numa semana em que
   * o espelho dela dizia 0h00 todos os dias.
   */
  minutosPrevistosEfetivos: number;
  /** Quanto da pausa paga cobriu o que faltou no dia. Zero fora do estágio. */
  abatidoPelaPausa: number;
  /**
   * Os minutos de COMPENSAÇÃO DO SÁBADO que o dia rendeu: os 10 do turno
   * integral, quando o dia útil fechou (`JORNADA_CLT_DIA_UTIL`). Estão no
   * relógio (`saldoBrutoMinutos`), e NÃO no saldo — o saldo é o desvio do
   * horário combinado, o que vai para a fila. A folga de sábado os consome.
   */
  compensacaoMinutos: number;
  /**
   * O SALDO DO DIA, JÁ COM A TOLERÂNCIA (`toleranciaDoPonto.ts`), e ZERO
   * em dia que não fechou.
   *
   * É o que o espelho mostra, o que a semana soma e o que `apurarDia`
   * grava no banco de horas — uma conta só. Dentro da tolerância ele é
   * zero mesmo com o relógio marcando 07:29 e 17:12: é o que a lei manda
   * ("não serão descontadas nem computadas").
   */
  saldoMinutos: number;
  /**
   * Quanto o FERIADO EM DOBRO somou ao saldo (`INICIO_DO_FERIADO_EM_DOBRO`):
   * a hora extra do feriado entra duas vezes. Já está DENTRO de
   * `saldoMinutos`; zero em qualquer outro dia.
   */
  dobroDoFeriadoMinutos: number;
  /**
   * O fato do relógio, sem tolerância: `trabalhados − previstosEfetivos`.
   * Só para quem precisa explicar a diferença entre os dois.
   */
  saldoBrutoMinutos: number;
  /** Como a tolerância tratou o dia: entrada/saída, intervalo, modo. */
  tolerancia: import('./servicos/toleranciaDoPonto').ResultadoDaTolerancia;
  completa: boolean; // as quatro marcações registradas
  emAndamento: boolean; // começou e ainda não encerrou
  /**
   * Dia que previa jornada, já passou, e não teve batida nenhuma — nem
   * ausência aprovada, nem feriado. Ver `INICIO_DA_COBRANCA_DE_FALTAS`.
   */
  falta: boolean;
}

// ============================================================
// APURAÇÃO DO DIA E APROVAÇÃO
//
// A jornada fechada que não bate com as 8h contratadas não vira saldo
// sozinha. O sistema levanta a diferença e manda para o responsável decidir
// — hora extra foi autorizada? a saída mais cedo foi combinada? Só depois do
// aval é que entra no banco de horas.
//
// O caminho é sempre o mesmo, sem atalho:
//   colaborador bate o ponto → líder ou gerente decide → banco de horas
// ============================================================

/** Sobra ou falta em relação à jornada contratada do dia. */
export type TipoAjuste = 'hora_extra' | 'debito' | 'dia_incompleto';

export type EstadoAjuste = 'pendente' | 'aprovado' | 'recusado';

export const ROTULO_TIPO_AJUSTE: Record<TipoAjuste, string> = {
  hora_extra: 'Hora extra',
  /* "Saída antecipada" era o nome de todo débito, até do atraso na
     entrada. O nome pela causa sai de `servicoPonto.rotuloDoAjuste`;
     este é o que se sabe quando a causa não dá para apontar. */
  debito: 'Horas a menos',
  dia_incompleto: 'Dia sem fechar',
};

export const ROTULO_ESTADO_AJUSTE: Record<EstadoAjuste, string> = {
  pendente: 'Aguardando aprovação',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
};

/**
 * De onde veio a apuracao.
 *
 * 'tolerancia_automatica' nasce ja aprovada, sem aprovador humano: e a
 * diferenca pequena que a CLT (art. 58 par. 1) manda desprezar. Guardamos a
 * origem para o espelho conseguir dizer que ninguem carimbou aquilo — e para
 * o RH separar o que foi decisao de gente do que foi regra.
 */
/**
 * De onde veio a decisão sobre o dia.
 *
 * `correcao_manual` entrou quando o Elias corrigiu o espelho pelo RH e o
 * sistema mandou o resultado para o líder aprovar. Quem corrige a batida
 * com autoridade sobre a pessoa já decidiu — pedir carimbo de terceiro
 * sobre o horário que o RH acabou de afirmar inverte a hierarquia, e
 * enche a fila de quem não tem nada a julgar ali.
 */
export type OrigemAjuste =
  | 'pendencia'
  | 'tolerancia_automatica'
  | 'correcao_manual';

/**
 * Dia que comecou e nao fechou — faltou marcacao.
 *
 * Antes sumia em silencio: sem as marcacoes esperadas o dia nao apurava,
 * nao virava pendencia, nao virava debito, e simplesmente nao contava. Era
 * o caminho mais facil para sumir com um dia.
 *
 * Agora vai para a fila de quem responde pela pessoa, que decide: ABONAR
 * (o dia conta como jornada normal) ou MARCAR DEBITO (o dia nao foi
 * trabalhado). Corrigir a marcacao em si continua sendo do RH.
 */
export const TIPO_DIA_INCOMPLETO = 'dia_incompleto';

export interface AjusteJornada {
  id: string;
  colaboradorId: string;
  data: string; // AAAA-MM-DD
  tipo: TipoAjuste;
  /** Sempre positivo. O sinal vem do tipo, para não haver dois jeitos de ler. */
  minutos: number;
  /** O que a batida apurou, guardado junto para a conferência não depender
   *  de recalcular o dia meses depois. */
  minutosTrabalhados: number;
  minutosPrevistos: number;
  estado: EstadoAjuste;
  aprovadorId?: string;
  aprovadorNome?: string;
  decididoEm?: string;
  observacao?: string;
  /** Vazio nas antigas: elas nasceram antes de a tolerancia existir. */
  origem?: OrigemAjuste;
  /**
   * O que o colaborador escreveu no ato da batida.
   *
   * Sem isto o aprovador decide no escuro: ve "trabalhou 9h10 de 8h00" e nao
   * sabe se foi entrega atrasada, cliente no balcao ou esquecimento.
   */
  motivoColaborador?: string;
  /** Comprovante que ele anexou junto, no armazenamento privado. */
  anexoCaminho?: string;
  criadoEm: string;
}

// ============================================================
// AUSENCIA JUSTIFICADA
//
// O que NAO passa por batida: atestado, falta, comparecimento. Segue a mesma
// cadeia de aprovacao da jornada, e pela mesma razao — quem responde pela
// pessoa e quem decide.
// ============================================================

export type TipoAusencia =
  | 'atestado'
  | 'falta_justificada'
  | 'comparecimento'
  | 'folga_sabado'
  | 'ferias'
  | 'outro';

export const ROTULO_TIPO_AUSENCIA: Record<TipoAusencia, string> = {
  atestado: 'Atestado médico',
  falta_justificada: 'Falta justificada',
  comparecimento: 'Comparecimento (declaração)',
  folga_sabado: 'Folga de sábado',
  ferias: 'Férias',
  outro: 'Outro',
};

/**
 * QUAIS AUSÊNCIAS SE PROVAM COM PAPEL.
 *
 * Atestado, declaração de comparecimento e falta justificada só valem com
 * o documento na mão — e é esse acervo que o RH guarda, consulta na
 * homologação e apresenta na fiscalização.
 *
 * Férias e folga de sábado não: uma é programação do ano, a outra é
 * escala do mês. Nenhuma das duas tem documento para arquivar, e
 * misturá-las ao acervo virou uma lista de avisos de coisa recusada em
 * vez do arquivo de documentos que a tela precisa ser.
 *
 * É `Record` de propósito: tipo novo de ausência não compila sem que
 * alguém decida, aqui, se ele entra no acervo.
 */
export const SE_COMPROVA_COM_DOCUMENTO: Record<TipoAusencia, boolean> = {
  atestado: true,
  falta_justificada: true,
  comparecimento: true,
  outro: true,
  folga_sabado: false,
  ferias: false,
};

export type EstadoJustificativa = 'pendente' | 'aprovada' | 'recusada';

export interface JustificativaAusencia {
  id: string;
  colaboradorId: string;
  /** AAAA-MM-DD. Um atestado de 3 dias e UMA solicitacao, nao tres. */
  dataInicio: string;
  dataFim: string;
  tipo: TipoAusencia;
  observacao?: string;
  anexoCaminho?: string;
  anexoNome?: string;
  estado: EstadoJustificativa;
  aprovadorId?: string;
  aprovadorNome?: string;
  decididoEm?: string;
  motivoRecusa?: string;
  criadoEm: string;
}

/**
 * Situacao de um dia que nao tem jornada batida.
 *
 * Existe para o dia deixar de ser so "sem batida" depois que a ausencia e
 * aprovada — senao o espelho de ponto sai com um buraco e ninguem sabe se
 * foi falta, atestado ou esquecimento.
 */
/**
 * HOLERITE: o demonstrativo de pagamento de um mês.
 *
 * Guardamos o CAMINHO do arquivo, nunca o conteúdo. Holerite em base64
 * dentro da tabela incha o banco e faz cada abertura da tela baixar tudo de
 * novo — e o que a pessoa quer é abrir o dela, não os oitenta.
 */
/**
 * A rede recebe dois documentos por mês, o adiantamento e a folha, e o 13º
 * salário nos meses em que ele é pago (novembro e dezembro).
 */
export type TipoHolerite = 'folha' | 'adiantamento' | 'decimo_terceiro';

/** Na ordem em que são pagos. As telas do RH montam a escolha daqui. */
export const TIPOS_HOLERITE: readonly TipoHolerite[] = ['adiantamento', 'folha', 'decimo_terceiro'];

export const ROTULO_HOLERITE: Record<TipoHolerite, string> = {
  folha: 'Folha',
  adiantamento: 'Adiantamento',
  decimo_terceiro: '13º salário',
};

export interface Holerite {
  id: string;
  colaboradorId: string;
  /** AAAA-MM. É de um MÊS, não de um dia. */
  competencia: string;
  tipo: TipoHolerite;
  arquivoCaminho: string;
  arquivoNome: string;
  enviadoPorId?: string;
  enviadoPorNome?: string;
  criadoEm: string;
}

/** A assinatura desenhada de uma pessoa, com o termo que ela aceitou ao desenhar. */
export interface Assinatura {
  id: string;
  colaboradorId: string;
  /** PNG em data URL, fundo transparente. */
  imagem: string;
  termoVersao: string;
  criadaEm: string;
}

/** O holerite assinado: quem, quando (hora do banco), com qual assinatura e qual arquivo. */
export interface RecebimentoHolerite {
  holeriteId: string;
  colaboradorId: string;
  assinaturaId: string;
  /** SHA-256 do PDF que a pessoa tinha na tela ao assinar. */
  arquivoHash: string;
  aparelho?: string;
  assinadoEm: string;
}

/** Os três degraus da advertência, na ordem em que a CLT os usa. */
export type TipoAdvertencia = 'verbal' | 'escrita' | 'suspensao';

export const ROTULO_ADVERTENCIA: Record<TipoAdvertencia, string> = {
  verbal: 'Verbal',
  escrita: 'Escrita',
  suspensao: 'Suspensão',
};

/**
 * ADVERTÊNCIA: um registro disciplinar.
 *
 * A CIÊNCIA é do colaborador, e não de quem aplicou. Uma advertência que o
 * RH marca como "ele leu" não é ciência de ninguém — por isso o campo só é
 * preenchido pela própria pessoa, na tela dela.
 */
export interface Advertencia {
  id: string;
  colaboradorId: string;
  tipo: TipoAdvertencia;
  data: string;
  motivo: string;
  /** Dias parados, quando for suspensão. */
  diasSuspensao?: number;
  arquivoCaminho?: string;
  arquivoNome?: string;
  /** Quando o colaborador confirmou que leu. */
  cienciaEm?: string;
  aplicadaPorId?: string;
  aplicadaPorNome?: string;
  criadoEm: string;
}

/**
 * Um dia em que a rede não abre — ou abre menos.
 *
 * `loja` nula vale para a rede inteira. As cinco lojas ficam em cidades
 * diferentes, e o aniversário de Pirassununga não fecha a de Leme: sem
 * essa coluna, o feriado municipal de uma cidade cobraria falta de todo
 * mundo ou perdoaria quem trabalhou.
 *
 * `minutosPrevistos` zero é dia fechado. Maior que zero é meio
 * expediente — 24 e 31 de dezembro costumam ser assim, e sem isso a
 * escolha seria entre cobrar o dia inteiro ou não cobrar nada.
 */
export interface Feriado {
  id: string;
  /** AAAA-MM-DD */
  data: string;
  nome: string;
  loja?: Loja;
  minutosPrevistos: number;
  criadoEm: string;
}

export type SituacaoDoDia =
  | 'normal'
  | 'abonado_atestado'
  | 'falta_justificada'
  | 'comparecimento'
  | 'folga'
  | 'ferias'
  | 'abonado_outro'
  /** Afastado pelo RH (afastamentos.sql): vale por cima de qualquer ausência */
  | 'afastado';

export const SITUACAO_POR_TIPO: Record<TipoAusencia, SituacaoDoDia> = {
  atestado: 'abonado_atestado',
  falta_justificada: 'falta_justificada',
  comparecimento: 'comparecimento',
  folga_sabado: 'folga',
  // Férias tem situação própria, e não "folga": o espelho precisa dizer
  // qual das duas foi, e uma contagem de férias não pode varrer as folgas
  // de sábado junto
  ferias: 'ferias',
  outro: 'abonado_outro',
};

/**
 * DESCANSO x ABONO — as duas famílias de ausência aprovada.
 *
 * DESCANSO (folga, férias): o dia NÃO ERA DE TRABALHO. Prevê zero, e o
 * que se trabalhar nele é crédito, como em qualquer dia de folga.
 *
 * ABONO (atestado, comparecimento, falta justificada, outro): o dia ERA de
 * trabalho, e a falta foi perdoada. Com batida, prevê a jornada normal e
 * o saldo não fica negativo — perdoa, mas não paga o trabalho em dobro.
 *
 * A FOLGA DE SÁBADO TRABALHADA não é descanso nem abono: é folga NÃO
 * GOZADA, e vale como dia normal (`situacaoEfetiva`, em apuracaoDoDia). A
 * folga é paga pela compensação do sábado; se ela não foi gozada, a
 * compensação não é consumida — é assim que o sábado de 26/09 que a
 * Fernanda trabalhou, combinado com o RH, chega a outubro (05/10/2026).
 */
// O AFASTAMENTO é descanso (17/10/2026): o dia não é de trabalho enquanto
// a pessoa está afastada — prevê zero, não é falta, e não se cobra batida
export const SITUACOES_DE_DESCANSO: readonly SituacaoDoDia[] = ['folga', 'ferias', 'afastado'];
export const ehDescanso = (situacao: SituacaoDoDia): boolean => SITUACOES_DE_DESCANSO.includes(situacao);

/**
 * FOLGA DE SABADO: um direito mensal, nao uma compensacao.
 *
 * Cada colaborador tem uma por mes. O sabado aprovado passa a prever ZERO —
 * o dia nao gera debito nem credito, e o banco de horas nao e tocado.
 *
 * Nao consome saldo de proposito. Se consumisse, quem esta com o banco
 * zerado perderia um direito que a rede da a todos.
 */
export const FOLGAS_DE_SABADO_POR_MES = 1;

export const ROTULO_SITUACAO: Record<SituacaoDoDia, string> = {
  normal: '',
  abonado_atestado: 'Atestado',
  falta_justificada: 'Falta justificada',
  comparecimento: 'Comparecimento',
  folga: 'Folga',
  ferias: 'Férias',
  abonado_outro: 'Abonado',
  afastado: 'Afastado',
};

/**
 * ============================================================
 * O AFASTAMENTO (Elias, 17/10/2026)
 * ============================================================
 *
 * "Não temos nada de configuração para colaboradores afastados." O RH
 * registra na ficha: de quando, até quando (ou sem data de volta) e por
 * quê. Enquanto durar, o espelho diz "Afastado", o dia prevê zero, não há
 * falta nem cobrança — e a pessoa não bate ponto (o banco recusa a
 * batida, `recusar_batida_de_afastado`).
 *
 * Não é uma regra à parte: entra como situação do dia
 * (`situacaoNaLista`), a mesma por onde passam férias e atestado — no
 * aparelho e na apuração da madrugada.
 */
export type MotivoAfastamento = 'doenca' | 'acidente' | 'maternidade' | 'paternidade' | 'militar' | 'outro';

export const MOTIVOS_DE_AFASTAMENTO: Array<{ chave: MotivoAfastamento; rotulo: string }> = [
  { chave: 'doenca', rotulo: 'Doença (auxílio do INSS)' },
  { chave: 'acidente', rotulo: 'Acidente de trabalho' },
  { chave: 'maternidade', rotulo: 'Licença-maternidade' },
  { chave: 'paternidade', rotulo: 'Licença-paternidade' },
  { chave: 'militar', rotulo: 'Serviço militar' },
  { chave: 'outro', rotulo: 'Outro motivo' },
];

export interface Afastamento {
  id: string;
  colaboradorId: string;
  /** AAAA-MM-DD, o primeiro dia afastado */
  inicio: string;
  /** AAAA-MM-DD, o último dia afastado; vazio = sem data de volta */
  fim?: string;
  motivo: MotivoAfastamento;
  observacao?: string;
  registradoPorId?: string;
  registradoPorNome?: string;
  criadoEm?: string;
}

/** O afastamento que cobre este dia desta pessoa, se houver. */
export const afastamentoEm = (lista: Afastamento[], colaboradorId: string, data: string): Afastamento | undefined =>
  lista.find((a) => a.colaboradorId === colaboradorId && data >= a.inicio && (!a.fim || data <= a.fim));

/** Quanto o ajuste soma ou subtrai do banco de horas. */
/**
 * Os minutos com o sinal que eles valem no saldo.
 *
 * Dia sem fechar vale ZERO enquanto não for decidido: o valor guardado ali
 * é a jornada prevista, e ainda não se sabe se ela vira débito ou se o dia
 * é abonado. Contá-lo como crédito faria o saldo pendente mostrar horas a
 * mais para quem simplesmente esqueceu de bater a saída.
 */
export const minutosComSinal = (ajuste: AjusteJornada): number => {
  if (ajuste.tipo === 'dia_incompleto') return 0;
  return ajuste.tipo === 'debito' ? -ajuste.minutos : ajuste.minutos;
};

/** Código de ponto de uma loja, materializado no QR impresso. */
export interface CodigoPontoLoja {
  loja: Loja;
  codigo: string; // 6 caracteres, digitáveis à mão
  atualizadoEm: string;
  atualizadoPorNome?: string;
}

/** Linha do painel de RH: colaborador + números do período. */
export interface ResumoPontoColaborador {
  colaborador: Colaborador;
  jornadas: JornadaDia[];
  minutosTrabalhados: number;
  minutosPrevistos: number;
  saldoPeriodoMinutos: number;
  saldoAcumuladoMinutos: number;
  diasCompletos: number;
  diasComPendencia: number;
  /**
   * Dias de trabalho sem batida nenhuma que NÃO viraram falta (antes de
   * 01/10/2026 a falta não era cobrada): estão fora da conta do saldo, e
   * o rodapé tem de dizer isso em vez de mostrar um 0h00 verde.
   */
  diasSemBatidaForaDaConta: string[];
  /** A compensação do sábado juntada no período (10 min por dia útil fechado). */
  compensacaoMinutos: number;
  /** Quantas folgas de sábado o período tem — cada uma consome até 4h da compensação. */
  folgasDeSabado: number;
  /** O saldo de compensação que veio do mês anterior ao período (`compensacao_sabado`). */
  compensacaoAnteriorMinutos: number;
  /** Bateu alguma marcação hoje — presença, sem julgar a hora. */
  registrouHoje: boolean;
  /** Já passou da entrada dela (com a tolerância) e não bateu. É o "Sem bater hoje". */
  semBaterHoje: boolean;
}

// ============================================================
// UNIDADES DA REDE
// ============================================================

export interface InfoLoja {
  nome: Loja;
  tipo: 'Matriz' | 'Filial' | 'Central';
  cidade: string;
  gerente: string;
  telefone: string;
  grupoId?: string;
  /** Onde a cidade fica — a previsão do tempo do Início (`tempo.ts`). */
  coordenadas: { latitude: number; longitude: number };
}

/** Cadastro único das unidades, usado pelo Painel da Rede e pelo RH. */
export const INFORMACOES_LOJAS: InfoLoja[] = [
  {
    nome: 'Pirassununga',
    tipo: 'Matriz',
    cidade: 'Pirassununga - SP',
    gerente: 'Carlos Malachias / Marcos',
    telefone: '(19) 3561-1000',
    grupoId: 'grupo-loja-pirassununga',
    coordenadas: { latitude: -21.996, longitude: -47.426 },
  },
  {
    nome: 'Porto Ferreira',
    tipo: 'Filial',
    cidade: 'Porto Ferreira - SP',
    gerente: 'Roberto Fagundes',
    telefone: '(19) 3581-2000',
    grupoId: 'grupo-loja-porto-ferreira',
    coordenadas: { latitude: -21.854, longitude: -47.479 },
  },
  {
    nome: 'Palmeiras',
    tipo: 'Filial',
    cidade: 'Santa Cruz das Palmeiras - SP',
    gerente: 'Márcio Prado',
    telefone: '(19) 3672-3000',
    grupoId: 'grupo-loja-palmeiras',
    coordenadas: { latitude: -21.827, longitude: -47.248 },
  },
  {
    nome: 'Descalvado',
    tipo: 'Filial',
    cidade: 'Descalvado - SP',
    gerente: 'Fernanda Alves',
    telefone: '(19) 3583-4000',
    grupoId: 'grupo-loja-descalvado',
    coordenadas: { latitude: -21.904, longitude: -47.62 },
  },
  {
    nome: 'Santa Rita',
    tipo: 'Filial',
    cidade: 'Santa Rita do Passa Quatro - SP',
    gerente: 'André Villanova',
    telefone: '(19) 3582-5000',
    grupoId: 'grupo-loja-santa-rita',
    coordenadas: { latitude: -21.711, longitude: -47.478 },
  },
  {
    nome: 'Rede',
    tipo: 'Central',
    cidade: 'Operações Centrais',
    gerente: 'Vanessa / Marcelo',
    telefone: '(19) 3561-9900',
    grupoId: 'grupo-avisos-da-rede',
    // A central de operações fica com a matriz, em Pirassununga
    coordenadas: { latitude: -21.996, longitude: -47.426 },
  },
];

/**
 * A SENHA DE PRIMEIRO ACESSO DO MODO LOCAL — e só dele.
 *
 * No modo rede ela deixou de existir (13/10/2026): cada pessoa que ainda
 * não entrou tem a sua, sorteada no banco (senha-de-ativacao-aleatoria.sql),
 * e o RH a entrega no cupom. Quem soubesse o login de alguém ativava a conta
 * dele com esta. O banco ainda a reconhece, mas só para tratá-la como "sem
 * senha" quando um aplicativo antigo a envia.
 */
export const SENHA_PADRAO_PRIMEIRO_ACESSO = '123456';
