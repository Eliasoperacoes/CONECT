/**
 * Catálogo de ferramentas — CONECTA / Malachias Autopeças
 *
 * Toda tela e toda aba do sistema estão listadas aqui, uma vez só, com o
 * nível mínimo que as enxerga por padrão. O painel de administração lê esta
 * lista para montar a grade de permissões; nenhuma tela decide sozinha quem
 * a vê.
 *
 * ===================================================================
 * O QUE ISTO CONTROLA — E O QUE NÃO CONTROLA
 * ===================================================================
 *
 * Controla QUAIS FERRAMENTAS a pessoa enxerga.
 *
 * NÃO controla QUAIS DADOS aparecem dentro delas. Quem o gerente vê no
 * Quadro de Equipe, de quem ele aprova hora, qual saldo ele consegue abrir
 * — isso continua vindo da alçada (`organograma.temAlcadaSobre`) e da RLS
 * do banco, e não de marcar uma caixinha aqui.
 *
 * A separação é proposital e não pode ser afrouxada. Se ligar uma
 * ferramenta desse painel passasse a mostrar dado de quem não é seu, o
 * administrador daria acesso a folha de ponto da rede inteira sem perceber,
 * só arrastando um interruptor. Ferramenta é porta; alçada é o que existe
 * dentro da sala.
 *
 * ===================================================================
 * ACRESCENTAR UMA FERRAMENTA NOVA
 * ===================================================================
 *
 * Cadastre-a aqui. Ela aparece sozinha no painel de permissões, já com o
 * padrão que você definir, e o `chave` é o que a tela pergunta em
 * `permissoes.podeUsar(...)`. Não há segunda lista para manter.
 */
import {
  NivelHierarquico,
  NIVEL_COLABORADOR,
  NIVEL_LIDER_SETOR,
  NIVEL_GERENTE,
  NIVEL_DIRETORIA,
  NIVEL_TI,
} from '../tipos';

/** Onde a ferramenta mora, para o painel agrupar a grade. */
export type AreaDaFerramenta = 'principal' | 'gestao' | 'administracao';

export interface Ferramenta {
  /** Identificador estável. É o que fica gravado na configuração. */
  chave: string;
  nome: string;
  /** O que ela faz, em uma linha, para quem configura entender o efeito */
  descricao: string;
  area: AreaDaFerramenta;
  /** Quem enxerga por padrão, quando ninguém configurou nada */
  nivelPadrao: NivelHierarquico;
  /**
   * Teto do padrão, quando a ferramenta não faz sentido para cima.
   *
   * O caso que obrigou a existir: gerente não bate ponto. Sem teto, o padrão
   * é "deste nível para cima" e a aba de bater ponto apareceria para a
   * gerência, a diretoria e o TI.
   */
  nivelMaximoPadrao?: NivelHierarquico;
  /**
   * Ferramenta que não pode ser desligada de quem está no topo. É o que
   * impede o administrador de se trancar para fora do próprio painel.
   */
  sempreParaTI?: boolean;
  /** Aviso mostrado no painel quando a ferramenta mexe em dado sensível */
  cuidado?: string;
}

export const FERRAMENTAS: Ferramenta[] = [
  // --- O dia a dia de qualquer pessoa ---
  {
    chave: 'conversas',
    nome: 'Conversas',
    descricao: 'Chat individual com os colegas da rede.',
    area: 'principal',
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'grupos',
    nome: 'Grupos e canais',
    descricao: 'Canais da loja e da rede.',
    area: 'principal',
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'compartilhar_whatsapp',
    nome: 'Compartilhar no WhatsApp',
    descricao:
      'Mandar mensagens do chat para fora, pelo WhatsApp do próprio aparelho.',
    area: 'principal',
    // O balconista é quem atende o cliente e fala com o fornecedor. Travar
    // no nível 2 tiraria a função justamente de quem precisa dela.
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado:
      'É informação saindo da empresa. Fica registrado na Auditoria quem mandou e o quê, mas o envio em si acontece no WhatsApp da pessoa e não volta para cá.',
  },
  {
    chave: 'ponto',
    nome: 'Meu ponto',
    descricao:
      'Bater o ponto pelo QR e ver o próprio extrato. Some a aba "Ponto" da barra.',
    area: 'principal',
    nivelPadrao: NIVEL_COLABORADOR,
    // Gerente para cima não bate ponto. A aba some por padrão, mas continua
    // podendo ser ligada aqui se algum dia precisar.
    nivelMaximoPadrao: NIVEL_LIDER_SETOR,
    cuidado:
      'Da gerência para cima não se bate ponto: vem desmarcado de propósito. Marcar devolve a aba para o nível escolhido.',
  },
  {
    chave: 'eu',
    nome: 'Meu perfil',
    descricao: 'Foto, presença, dados cadastrais e preferências.',
    area: 'principal',
    nivelPadrao: NIVEL_COLABORADOR,
  },

  // --- Quem responde por alguém ---
  {
    chave: 'painel_gestao',
    nome: 'Minha Equipe',
    descricao:
      'Banco de horas, pendências e ficha de quem responde à pessoa. Mostra apenas a equipe dela.',
    area: 'gestao',
    nivelPadrao: NIVEL_LIDER_SETOR,
  },
  {
    chave: 'espelho_equipe',
    nome: 'Espelho de ponto da equipe',
    descricao:
      'O espelho dia a dia de quem responde à pessoa, com correção de horário. Mostra apenas a equipe dela.',
    area: 'gestao',
    nivelPadrao: NIVEL_LIDER_SETOR,
    cuidado:
      'Quem tem isto corrige marcação da própria equipe — registro trabalhista, com autoria e motivo obrigatórios. Apagar batida continua só do RH.',
  },
  {
    chave: 'escala_folgas',
    nome: 'Escala de folgas',
    descricao:
      'O calendário de folgas de sábado e férias da equipe, com lançamento pela liderança.',
    area: 'gestao',
    nivelPadrao: NIVEL_LIDER_SETOR,
    cuidado:
      'Quem tem isto LANÇA folga e férias já aprovadas para a equipe. O limite de uma folga de sábado por mês continua valendo.',
  },
  {
    chave: 'aprovar_jornadas',
    nome: 'Aprovar jornadas',
    descricao: 'A fila de horas extras e saídas antecipadas aguardando decisão.',
    area: 'gestao',
    nivelPadrao: NIVEL_LIDER_SETOR,
  },
  /**
   * "QUADRO DE EQUIPE" SAIU DO SISTEMA.
   *
   * Era uma parede de 89 cartões que ninguém abria, com filtros que já
   * não achavam quem se procurava. O que ela tinha de útil — achar uma
   * pessoa por cidade e por cargo — foi para onde a procura de fato
   * acontece: a janela de Nova conversa.
   *
   * A chave sai do catálogo junto. Permissão de uma tela que não existe
   * é linha morta que alguém um dia lê como se valesse alguma coisa.
   */
  {
    chave: 'visao_lojas',
    nome: 'Visão & Lojas',
    descricao: 'Números da rede inteira: total por loja, por setor e quem está online.',
    area: 'gestao',
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado: 'Mostra a rede toda, não só a loja de quem abre.',
  },
  {
    chave: 'organograma',
    nome: 'Organograma',
    descricao:
      'A cadeia de responsabilidade. Alterar aqui muda quem aprova a hora de quem.',
    area: 'gestao',
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado: 'Editar continua restrito a RH, Diretoria e TI, mesmo para quem enxerga.',
  },
  {
    chave: 'banco_horas_rh',
    nome: 'Banco de Horas (RH)',
    descricao:
      'O painel de RH: espelho de ponto, correção de marcação e QR das lojas.',
    area: 'gestao',
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado:
      'Espelho da REDE INTEIRA. Para o líder ver só a equipe dele, use "Espelho de ponto da equipe".',
  },
  {
    chave: 'qr_ponto',
    nome: 'QR do Ponto',
    descricao:
      'Gerar e imprimir o cartaz de ponto. O gerente vê apenas a própria loja; RH e TI, as cinco.',
    area: 'gestao',
    nivelPadrao: NIVEL_GERENTE,
    cuidado:
      'Gerar um código novo invalida o cartaz antigo na hora — quem estiver com a foto dele não bate mais.',
  },
  {
    chave: 'cotar_b2b',
    nome: 'Cotar peça (B2B)',
    descricao: 'Preço de venda, prazo e similares da peça nos fornecedores B2B, na seção Ferramentas.',
    area: 'principal',
    // Quem cota de fato é Balcão, Callcenter e Gerente para cima (podeCotar,
    // par de posso_cotar no banco); aqui só a porta, ligada para todos
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'solicitacoes_cotador',
    nome: 'Solicitações de cotação (cotador)',
    descricao:
      'O painel do comprador: as peças que o vendedor pediu para cotar por fora do B2B, para responder com fornecedor, venda e prazo.',
    area: 'gestao',
    // Quem responde de fato é Compras e TI (podeAtenderFila, par de responder_solicitacao)
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'encomendas_cotador',
    nome: 'Encomendas (cotador)',
    descricao:
      'As peças que o vendedor encomendou pela cotação: a situação de cada uma, cancelar até o horário de corte e confirmar o recebimento.',
    area: 'principal',
    // Quem encomenda de fato é quem cota (podeCotar, par de encomendar no banco)
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'painel_compras_cotador',
    nome: 'Painel de Compras (cotador)',
    descricao:
      'A primeira tela de Compras: solicitações abertas, encomendas para pedir, fornecedores que fecham o mínimo, chegadas e a atividade do dia — cada número leva à etapa dele.',
    area: 'gestao',
    // Quem vê de fato é Compras e TI (podeAtenderFila, par de encomendas_de_compras)
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'relatorios_cotador',
    nome: 'Relatórios do cotador',
    descricao:
      'Relatórios e insights por período: o tempo de cada etapa e o gargalo, vendedores, peças mais encomendadas, procura sem encomenda, fornecedores e lojas; exporta para Excel.',
    area: 'gestao',
    // Quem vê de fato é Compras e Gerência (podeVerHistoricoDeTodos, par de cotacoes_do_periodo)
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: 'Mostra o valor encomendado por vendedor e, para quem vê custo, a margem.',
  },
  {
    chave: 'pedidos_cotador',
    nome: 'Pedidos de compras (cotador)',
    descricao:
      'O painel de Compras: as encomendas por fornecedor com a conta do pedido mínimo, pedido realizado, chegada e conferência.',
    area: 'gestao',
    // Quem muda de fato é Compras e TI (podeAtenderFila, par de marcar_pedido_realizado)
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'historico_cotador',
    nome: 'Histórico de cotação (cotador)',
    descricao:
      'Tudo o que foi cotado nos B2Bs e pedido ao comprador. O vendedor vê o dele; Compras e Gerência, o de todos.',
    area: 'principal',
    // Quem vê de quem é do banco (historico_de_cotacao); aqui só a porta
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'fretes_cotador',
    nome: 'Fretes dos fornecedores (cotador)',
    descricao:
      'O frete por peça de cada B2B, somado ao custo antes da margem, na seção Ferramentas. Quem altera é Compras.',
    area: 'gestao',
    // Quem altera de fato é Compras e TI (podeAtenderFila, par de alterar_frete)
    nivelPadrao: NIVEL_COLABORADOR,
  },
  {
    chave: 'margens_cotador',
    nome: 'Margens por marca (cotador)',
    descricao:
      'O fator de cada marca que transforma o custo do B2B em preço de venda (custo × fator, para cima em ,90), na seção Ferramentas. Compras atualiza pela Tabela de Markups; o Gerente também ajusta marca a marca.',
    area: 'gestao',
    // Quem entra de fato é Compras e Gerente para cima (atualizaPelaPlanilha,
    // par de posso_atualizar_margens); aqui só a porta, ligada para todos.
    // O fator de uma marca, na mão, continua exigindo nível ≥ 3 no banco.
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: 'O fator junto com a venda revela o custo do fornecedor.',
  },
  {
    chave: 'conferencia_cartoes',
    nome: 'Conferência de cartões',
    descricao:
      'Cruza as parcelas de cartão do RSYS com o extrato do banco ou da maquininha e aponta as divergências, na seção Ferramentas.',
    area: 'gestao',
    // Quem entra de fato é a lista de responsáveis por loja (cartoes_lojas_que_confiro
    // no banco), e Diretoria, TI e RH para editar a lista; aqui só a porta, ligada
    // para todos (a dupla, 11/12/2026: o acesso vem da lista, não do nível)
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: 'Mostra valores de venda no cartão e os números de registro do RSYS.',
  },
  {
    chave: 'rh_pessoal',
    nome: 'RH · Pessoas e documentos',
    descricao: 'Indicadores, holerite, atestado, advertência, escala e espelho.',
    area: 'gestao',
    // Quem cuida de pessoas. O padrão é o líder de setor porque é o nível da
    // Dani; quem realmente entra é quem cuida de pessoas.
    nivelPadrao: NIVEL_LIDER_SETOR,
  },
  /**
   * "AVISOS & DIREÇÃO" DEIXOU DE SER PERMISSÃO.
   *
   * A Central saiu de dentro de "Gerenciar" e virou aba própria, de
   * todo mundo. Ela é onde a pessoa ENCONTRA o que foi publicado para
   * ela — e exigir permissão para isso era publicar um comunicado para
   * 89 pessoas e deixar umas 70 sem tela onde vê-lo.
   *
   * Quem PUBLICA continua restrito, por `publicaComunicado`. Ler o que
   * foi endereçado a você não é privilégio.
   *
   * A chave sai do catálogo porque permissão sem tela é linha morta
   * que alguém um dia lê como se valesse alguma coisa.
   */

  // --- Administração do sistema ---
  {
    chave: 'adm_colaboradores',
    nome: 'ADM · Colaboradores',
    descricao: 'Cadastrar, editar e desligar pessoas.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_planilha',
    nome: 'ADM · Carga por planilha',
    descricao: 'Importar colaboradores em lote.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_lojas',
    nome: 'ADM · Lojas',
    descricao: 'Unidades da rede.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_canais',
    nome: 'ADM · Canais',
    descricao: 'Criar e configurar os canais de mensagem.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_avisos',
    nome: 'ADM · Avisos',
    descricao: 'Publicar e remover comunicados da direção.',
    area: 'administracao',
    nivelPadrao: NIVEL_DIRETORIA,
  },
  {
    chave: 'adm_parametros',
    nome: 'ADM · Parâmetros',
    descricao: 'Ajustes gerais do sistema.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_permissoes',
    nome: 'ADM · Permissões',
    descricao: 'Esta tela: define quais ferramentas cada nível enxerga.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true,
    cuidado: 'Desligar isto trancaria o administrador para fora da própria configuração.',
  },
  {
    chave: 'adm_auditoria',
    nome: 'ADM · Auditoria',
    descricao: 'O registro do que cada pessoa fez no sistema.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
  },
  {
    chave: 'adm_banco',
    nome: 'ADM · Banco de dados',
    descricao: 'Uso de espaço e regra de limpeza do histórico.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true,
  },
  {
    chave: 'adm_backup',
    nome: 'ADM · Backup',
    descricao: 'Exportar e restaurar os dados do sistema.',
    area: 'administracao',
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true,
    cuidado: 'Dá acesso ao conteúdo inteiro do sistema em arquivo.',
  },
];

export const ROTULO_AREA: Record<AreaDaFerramenta, string> = {
  principal: 'Uso geral',
  gestao: 'Gestão de equipe',
  administracao: 'Administração do sistema',
};

/** Busca pelo identificador. */
export const acharFerramenta = (chave: string): Ferramenta | undefined =>
  FERRAMENTAS.find((f) => f.chave === chave);

/**
 * O mapa padrão: para cada ferramenta, os níveis que a enxergam.
 *
 * Nasce de `nivelPadrao` — "deste nível para cima". O painel grava as
 * mudanças por cima disto, e ferramenta nova entra já com o padrão dela
 * sem precisar de migração.
 */
export const permissoesPadrao = (): Record<string, NivelHierarquico[]> => {
  const mapa: Record<string, NivelHierarquico[]> = {};
  const niveis: NivelHierarquico[] = [
    NIVEL_COLABORADOR,
    NIVEL_LIDER_SETOR,
    NIVEL_GERENTE,
    NIVEL_DIRETORIA,
    NIVEL_TI,
  ];

  for (const ferramenta of FERRAMENTAS) {
    mapa[ferramenta.chave] = niveis.filter(
      (n) =>
        n >= ferramenta.nivelPadrao &&
        (ferramenta.nivelMaximoPadrao === undefined || n <= ferramenta.nivelMaximoPadrao)
    );
  }
  return mapa;
};
