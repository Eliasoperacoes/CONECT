/**
 * AS LINHAS DO BANCO E O QUE ELAS VIRAM — num lugar só.
 *
 * Moravam dentro de `nuvem.ts`, que carrega o cliente do navegador. A
 * função de servidor `apurar-ponto` lê as mesmas tabelas e precisa
 * convertê-las IGUAL ao aplicativo: um campo lido de um jeito lá e de
 * outro aqui seria a apuração do servidor divergindo da tela.
 *
 * Só importa tipos: vai inteiro para o servidor.
 */
import {
  AjusteJornada,
  AvisoRede,
  CategoriaPublicacao,
  DestinoPublicacao,
  PrioridadeAviso,
  TipoPublicacao,
  Colaborador,
  CompensacaoDoMes,
  EstadoAjuste,
  Feriado,
  JustificativaAusencia,
  Loja,
  MetodoMarcacao,
  MotivoForaDaJornada,
  NivelHierarquico,
  RegistroPonto,
  Setor,
  TipoAjuste,
  TipoMarcacao,
  HorarioProprio,
  ContratoAnterior,
  Afastamento,
  MotivoAfastamento,
} from '../tipos';
import type { CodigoDaEscala, DiaDaEscala, PessoaNaEscala } from './escala';

/** Linha da tabela `colaboradores`, como ela vem do banco. */
/** Um afastamento como o banco guarda (afastamentos.sql). */
export interface LinhaAfastamento {
  id: string;
  colaborador_id: string;
  inicio: string;
  fim: string | null;
  motivo: string;
  observacao: string | null;
  registrado_por_id: string | null;
  registrado_por_nome: string | null;
  criado_em: string;
}

export const paraAfastamento = (l: LinhaAfastamento): Afastamento => ({
  id: l.id,
  colaboradorId: l.colaborador_id,
  inicio: l.inicio,
  fim: l.fim || undefined,
  motivo: l.motivo as MotivoAfastamento,
  observacao: l.observacao || undefined,
  registradoPorId: l.registrado_por_id || undefined,
  registradoPorNome: l.registrado_por_nome || undefined,
  criadoEm: l.criado_em,
});

export const paraLinhaAfastamento = (a: Afastamento) => ({
  id: a.id,
  colaborador_id: a.colaboradorId,
  inicio: a.inicio,
  fim: a.fim || null,
  motivo: a.motivo,
  observacao: a.observacao?.trim() || null,
  registrado_por_id: a.registradoPorId || null,
  registrado_por_nome: a.registradoPorNome || null,
});

/**
 * O horário próprio como o banco guarda (jsonb, horario-proprio.sql).
 *
 * `desde` e `anteriores` (30/11/2026) vão no mesmo jsonb: a regra do banco
 * confere só a entrada, a saída e o intervalo, e o histórico não precisa
 * de coluna — é o mesmo dado, com data (`trocarHorarioProprio`).
 */
export interface LinhaHorarioProprio {
  entrada: string;
  saida: string;
  intervalo_saida?: string | null;
  intervalo_retorno?: string | null;
  desde?: string | null;
  anteriores?: Array<{
    entrada: string;
    saida: string;
    intervalo_saida?: string | null;
    intervalo_retorno?: string | null;
    ate: string;
  }> | null;
}

const intervaloDaLinha = (l: { intervalo_saida?: string | null; intervalo_retorno?: string | null }) =>
  l.intervalo_saida && l.intervalo_retorno ? { intervaloSaida: l.intervalo_saida, intervaloRetorno: l.intervalo_retorno } : {};

export const deLinhaHorarioProprio = (l?: LinhaHorarioProprio | null): HorarioProprio | undefined =>
  l?.entrada && l.saida
    ? {
        entrada: l.entrada,
        saida: l.saida,
        ...intervaloDaLinha(l),
        ...(l.desde ? { desde: l.desde } : {}),
        ...(l.anteriores?.length
          ? {
              anteriores: l.anteriores
                .filter((a) => a?.entrada && a.saida && a.ate)
                .map((a) => ({ entrada: a.entrada, saida: a.saida, ...intervaloDaLinha(a), ate: a.ate })),
            }
          : {}),
      }
    : undefined;

export const paraLinhaHorarioProprio = (h?: HorarioProprio | null): LinhaHorarioProprio | null =>
  h
    ? {
        entrada: h.entrada,
        saida: h.saida,
        intervalo_saida: h.intervaloSaida || null,
        intervalo_retorno: h.intervaloRetorno || null,
        ...(h.desde ? { desde: h.desde } : {}),
        ...(h.anteriores?.length
          ? {
              anteriores: h.anteriores.map((a) => ({
                entrada: a.entrada,
                saida: a.saida,
                intervalo_saida: a.intervaloSaida || null,
                intervalo_retorno: a.intervaloRetorno || null,
                ate: a.ate,
              })),
            }
          : {}),
      }
    : null;

/**
 * O CONTRATO ANTERIOR como o banco guarda (jsonb, contrato-com-data.sql,
 * 22/12/2026): uma lista, do mais antigo ao mais novo, cada um até `ate`.
 * O que vier torto fica de fora — sem `ate`, não se sabe até quando valeu.
 */
export interface LinhaContratoAnterior {
  ate: string;
  cargo: string;
  setor: string;
  turno?: string | null;
  carga_horaria_diaria_minutos?: number | null;
  carga_semanal_minutos?: number | null;
  trabalha_sabado?: boolean | null;
  tem_intervalo?: boolean | null;
  horario_proprio?: LinhaHorarioProprio | null;
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export const deLinhaContratosAnteriores = (l?: LinhaContratoAnterior[] | null): ContratoAnterior[] | undefined => {
  const lidos = (Array.isArray(l) ? l : [])
    .filter((a) => a && typeof a.ate === 'string' && DIA.test(a.ate) && typeof a.cargo === 'string' && typeof a.setor === 'string')
    .map((a) => ({
      ate: a.ate,
      cargo: a.cargo,
      setor: a.setor,
      ...(a.turno ? { turno: a.turno } : {}),
      ...(a.carga_horaria_diaria_minutos != null ? { cargaHorariaDiariaMinutos: a.carga_horaria_diaria_minutos } : {}),
      ...(a.carga_semanal_minutos != null ? { cargaSemanalMinutos: a.carga_semanal_minutos } : {}),
      ...(a.trabalha_sabado != null ? { trabalhaSabado: a.trabalha_sabado } : {}),
      ...(a.tem_intervalo != null ? { temIntervalo: a.tem_intervalo } : {}),
      ...(a.horario_proprio ? { horarioProprio: deLinhaHorarioProprio(a.horario_proprio) } : {}),
    }))
    .sort((a, b) => a.ate.localeCompare(b.ate));
  return lidos.length ? lidos : undefined;
};

export const paraLinhaContratosAnteriores = (c?: ContratoAnterior[] | null): LinhaContratoAnterior[] | null =>
  c?.length
    ? c.map((a) => ({
        ate: a.ate,
        cargo: a.cargo,
        setor: a.setor,
        turno: a.turno ?? null,
        carga_horaria_diaria_minutos: a.cargaHorariaDiariaMinutos ?? null,
        carga_semanal_minutos: a.cargaSemanalMinutos ?? null,
        trabalha_sabado: a.trabalhaSabado ?? null,
        tem_intervalo: a.temIntervalo ?? null,
        horario_proprio: paraLinhaHorarioProprio(a.horarioProprio),
      }))
    : null;

export interface LinhaColaborador {
  id: string;
  nome: string;
  login: string;
  cargo: string;
  setor: string;
  loja: string;
  nivel: number;
  foto: string | null;
  cnpj: string | null;
  presenca: string;
  visto_por_ultimo: string | null;
  ramal: string | null;
  telefone: string | null;
  email: string | null;
  matricula: string | null;
  departamento: string | null;
  responsavel_id: string | null;
  data_admissao: string | null;
  /** Ausente até rodar `ponto-desde.sql`. */
  ponto_desde?: string | null;
  observacoes: string | null;
  carga_horaria_diaria_minutos: number | null;
  turno: string | null;
  /** O horário digitado (turno 'P'). Ausente até rodar `horario-proprio.sql`. */
  horario_proprio?: LinhaHorarioProprio | null;
  /** Os contratos de antes do atual. Ausente até rodar `contrato-com-data.sql`. */
  contratos_anteriores?: LinhaContratoAnterior[] | null;
  /** Ausente até rodar `turno-escolhido-uma-vez.sql`. */
  turno_confirmado_em?: string | null;
  carga_semanal_minutos: number | null;
  trabalha_sabado: boolean | null;
  tem_intervalo: boolean | null;
  ativo: boolean;
  criado_em: string;
}

/**
 * A linha do banco como Colaborador. A FOTO vem pronta de quem chama: no
 * aplicativo é o endereço assinado do balde (`nuvem.ts`); no servidor
 * ela não importa.
 */
export const paraColaboradorDaLinha = (linha: LinhaColaborador, foto: string): Colaborador => ({
  id: linha.id,
  nome: linha.nome,
  login: linha.login,
  cargo: linha.cargo,
  setor: linha.setor as Setor,
  loja: linha.loja as Loja,
  nivel: linha.nivel as NivelHierarquico,
  foto,
  presenca: (linha.presenca || 'desconectado') as Colaborador['presenca'],
  vistoPorUltimo: linha.visto_por_ultimo || 'Agora',
  ramal: linha.ramal || undefined,
  telefone: linha.telefone || undefined,
  email: linha.email || undefined,
  matricula: linha.matricula || undefined,
  cnpj: linha.cnpj || undefined,
  departamento: linha.departamento || undefined,
  responsavelId: linha.responsavel_id || undefined,
  dataAdmissao: linha.data_admissao || undefined,
  pontoDesde: linha.ponto_desde || undefined,
  observacoes: linha.observacoes || undefined,
  // `null` no banco quer dizer "vale o turno". Sem o `?? undefined` ele
  // chega como null e vence o turno valendo ZERO — foi o que zerou o
  // previsto de todo dia útil da Lyvia.
  cargaHorariaDiariaMinutos: linha.carga_horaria_diaria_minutos ?? undefined,
  turno: linha.turno || undefined,
  horarioProprio: deLinhaHorarioProprio(linha.horario_proprio),
  contratosAnteriores: deLinhaContratosAnteriores(linha.contratos_anteriores),
  turnoConfirmadoEm: linha.turno_confirmado_em || undefined,
  /**
   * A jornada da pessoa. Vazio no banco quer dizer "vale o padrão do
   * setor" — e não zero: uma carga semanal de zero minutos faria a pessoa
   * fechar todo ciclo com crédito da semana inteira.
   */
  cargaSemanalMinutos: linha.carga_semanal_minutos ?? undefined,
  trabalhaSabado: linha.trabalha_sabado ?? undefined,
  temIntervalo: linha.tem_intervalo ?? undefined,
  // Não volta do banco: é segredo de entrega, e a tela do RH mostra a
  // partir do que ela própria guardou
  senhaAtivacao: undefined,
  ativo: linha.ativo,
  criadoEm: linha.criado_em,
});

/** Linha da tabela `registros_ponto`, como ela vem do banco. */
export interface LinhaRegistroPonto {
  id: string;
  colaborador_id: string;
  data: string;
  tipo: string;
  horario: string;
  hora_formatada: string;
  metodo: string;
  loja: string;
  ajustado_por_id: string | null;
  ajustado_por_nome: string | null;
  justificativa: string | null;
  criado_em: string;
  // O carimbo do comprovante (cpf-e-comprovante.sql): ausente antes do SQL rodar
  nsr?: number | string | null;
  registrado_em?: string | null;
  cnpj_empregador?: string | null;
  codigo_verificacao?: string | null;
}

export const paraRegistroPonto = (linha: LinhaRegistroPonto): RegistroPonto => ({
  id: linha.id,
  colaboradorId: linha.colaborador_id,
  data: linha.data,
  tipo: linha.tipo as TipoMarcacao,
  horario: linha.horario,
  horaFormatada: linha.hora_formatada,
  metodo: linha.metodo as MetodoMarcacao,
  loja: linha.loja as Loja,
  criadoEm: linha.criado_em,
  ajustadoPorId: linha.ajustado_por_id || undefined,
  ajustadoPorNome: linha.ajustado_por_nome || undefined,
  justificativa: linha.justificativa || undefined,
  nsr: linha.nsr != null ? Number(linha.nsr) : undefined,
  registradoEm: linha.registrado_em || undefined,
  cnpjEmpregador: linha.cnpj_empregador || undefined,
  codigoVerificacao: linha.codigo_verificacao || undefined,
});

/** Linha de `marcacoes_originais` (marcacao-original.sql), como vem do banco. */
export interface LinhaMarcacaoOriginal {
  nsr: number | string;
  colaborador_id: string;
  registrado_em: string;
  data: string;
  loja: string;
  metodo: string;
  cnpj_empregador: string;
  codigo_verificacao: string;
  registro_id: string | null;
  tipo_pedido: string | null;
  fora_da_jornada: string | null;
}

/**
 * O COMPROVANTE DE UMA MARCAÇÃO QUE FICOU FORA DA JORNADA, no formato da
 * batida — é o que o comprovante (`montarComprovante`) e a tela já sabem
 * ler. Não entra no cache do ponto: não é linha do tratamento.
 */
/**
 * O ID DO COMPROVANTE DE UMA ORIGINAL: "original-<CNPJ>-<NSR>". O NSR é
 * numerado por CNPJ (registrador-por-estabelecimento.sql), e o mesmo
 * número existe nos dois estabelecimentos — só o par diz qual marcação é.
 * É por este id que o aviso do comprovante volta a ela (enviar-aviso,
 * caminho 7, lê o mesmo formato).
 */
export const idDaOriginal = (cnpj: string, nsr: number | string): string =>
  `original-${(cnpj || '').replace(/\D/g, '')}-${nsr}`;

export const lerIdDaOriginal = (id: string): { cnpj: string; nsr: number } | null => {
  const m = /^original-(\d*)-(\d+)$/.exec(id);
  return m ? { cnpj: m[1], nsr: Number(m[2]) } : null;
};

export const comprovanteDaOriginal = (o: LinhaMarcacaoOriginal): RegistroPonto => {
  const quando = new Date(o.registrado_em);
  return {
    id: idDaOriginal(o.cnpj_empregador, o.nsr),
    colaboradorId: o.colaborador_id,
    data: o.data,
    // Sem lugar entre as quatro: o rótulo do comprovante vem de `foraDaJornada`
    tipo: (o.tipo_pedido || 'entrada') as TipoMarcacao,
    horario: o.registrado_em,
    horaFormatada: quando.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
    }),
    metodo: o.metodo as MetodoMarcacao,
    loja: o.loja as Loja,
    criadoEm: o.registrado_em,
    nsr: Number(o.nsr),
    registradoEm: o.registrado_em,
    cnpjEmpregador: o.cnpj_empregador || undefined,
    codigoVerificacao: o.codigo_verificacao,
    // A original que entrou na jornada não é "fora da jornada": vazio fica vazio,
    // ou o comprovante da entrada de ontem diria "Marcação fora da jornada"
    foraDaJornada: o.fora_da_jornada ? (o.fora_da_jornada as MotivoForaDaJornada) : undefined,
  };
};

/*
  O carimbo NÃO vai de volta ao banco: quem o escreve é o gatilho
  `carimbar_batida`, e numa alteração ele devolve o original de qualquer jeito.
*/
export const paraLinhaPonto = (r: RegistroPonto) => ({
  id: r.id,
  colaborador_id: r.colaboradorId,
  data: r.data,
  tipo: r.tipo,
  horario: r.horario,
  hora_formatada: r.horaFormatada,
  metodo: r.metodo,
  loja: r.loja,
  ajustado_por_id: r.ajustadoPorId ?? null,
  ajustado_por_nome: r.ajustadoPorNome ?? null,
  justificativa: r.justificativa ?? null,
});

/** Linha da tabela `ajustes_jornada`. */
export interface LinhaAjuste {
  id: string;
  colaborador_id: string;
  data: string;
  tipo: string;
  minutos: number;
  minutos_trabalhados: number;
  minutos_previstos: number;
  estado: string;
  aprovador_id: string | null;
  aprovador_nome: string | null;
  decidido_em: string | null;
  observacao: string | null;
  criado_em: string;
  origem?: string | null;
  motivo_colaborador?: string | null;
  anexo_caminho?: string | null;
}

export const paraAjuste = (linha: LinhaAjuste): AjusteJornada => ({
  id: linha.id,
  colaboradorId: linha.colaborador_id,
  data: linha.data,
  tipo: linha.tipo as TipoAjuste,
  minutos: linha.minutos,
  minutosTrabalhados: linha.minutos_trabalhados,
  minutosPrevistos: linha.minutos_previstos,
  estado: linha.estado as EstadoAjuste,
  aprovadorId: linha.aprovador_id || undefined,
  aprovadorNome: linha.aprovador_nome || undefined,
  decididoEm: linha.decidido_em || undefined,
  observacao: linha.observacao || undefined,
  /**
   * ESTES TRÊS NÃO VOLTAVAM DO BANCO (até 01/10/2026). Gravava-se o motivo
   * que a pessoa escreveu, mas a leitura o descartava — e o próximo que
   * reescrevesse o pedido pendente (a revisão da fila, a reapuração)
   * gravava o pedido de novo SEM motivo, apagando-o do banco.
   */
  origem: (linha.origem as AjusteJornada['origem']) || undefined,
  motivoColaborador: linha.motivo_colaborador || undefined,
  anexoCaminho: linha.anexo_caminho || undefined,
  criadoEm: linha.criado_em,
});

export const paraLinhaAjuste = (a: AjusteJornada) => ({
  id: a.id,
  colaborador_id: a.colaboradorId,
  data: a.data,
  tipo: a.tipo,
  minutos: a.minutos,
  minutos_trabalhados: a.minutosTrabalhados,
  minutos_previstos: a.minutosPrevistos,
  estado: a.estado,
  aprovador_id: a.aprovadorId ?? null,
  aprovador_nome: a.aprovadorNome ?? null,
  decidido_em: a.decididoEm ?? null,
  observacao: a.observacao ?? null,
  origem: a.origem ?? 'pendencia',
  motivo_colaborador: a.motivoColaborador ?? null,
  anexo_caminho: a.anexoCaminho ?? null,
});

/**
 * Linha da tabela `justificativas_ausencia`.
 *
 * Atestado, falta e comparecimento: o que não passa por batida nenhuma e o
 * fluxo automático da jornada nunca enxerga.
 */
export const paraLinhaJustificativa = (j: JustificativaAusencia) => ({
  id: j.id,
  colaborador_id: j.colaboradorId,
  data_inicio: j.dataInicio,
  data_fim: j.dataFim,
  tipo: j.tipo,
  observacao: j.observacao ?? null,
  anexo_caminho: j.anexoCaminho ?? null,
  anexo_nome: j.anexoNome ?? null,
  estado: j.estado,
  aprovador_id: j.aprovadorId ?? null,
  aprovador_nome: j.aprovadorNome ?? null,
  decidido_em: j.decididoEm ?? null,
  motivo_recusa: j.motivoRecusa ?? null,
});

export const paraJustificativa = (linha: Record<string, unknown>): JustificativaAusencia => ({
  id: String(linha.id),
  colaboradorId: String(linha.colaborador_id),
  dataInicio: String(linha.data_inicio),
  dataFim: String(linha.data_fim),
  tipo: linha.tipo as JustificativaAusencia['tipo'],
  observacao: (linha.observacao as string) || undefined,
  anexoCaminho: (linha.anexo_caminho as string) || undefined,
  anexoNome: (linha.anexo_nome as string) || undefined,
  estado: linha.estado as JustificativaAusencia['estado'],
  aprovadorId: (linha.aprovador_id as string) || undefined,
  aprovadorNome: (linha.aprovador_nome as string) || undefined,
  decididoEm: (linha.decidido_em as string) || undefined,
  motivoRecusa: (linha.motivo_recusa as string) || undefined,
  criadoEm: String(linha.criado_em),
});

/** Linha da tabela `feriados`. */
/** Uma pessoa na escala importada (escala-importada.sql). */
export interface LinhaEscalaPessoa {
  colaborador_id: string;
  faz_rodizio: boolean;
  entrada: string;
  saida: string;
  intervalo_saida: string | null;
  intervalo_retorno: string | null;
  /** O primeiro dia do período (escala-editavel.sql). */
  desde?: string | null;
  /** Saiu da escala a partir de `desde`. */
  fora?: boolean | null;
}
export const paraPessoaNaEscala = (l: LinhaEscalaPessoa): PessoaNaEscala => ({
  colaboradorId: l.colaborador_id,
  fazRodizio: l.faz_rodizio === true,
  horario: {
    entrada: l.entrada,
    saida: l.saida,
    ...(l.intervalo_saida && l.intervalo_retorno ? { intervaloSaida: l.intervalo_saida, intervaloRetorno: l.intervalo_retorno } : {}),
  },
  ...(l.desde ? { desde: String(l.desde).slice(0, 10) } : {}),
  ...(l.fora === true ? { fora: true } : {}),
});

/** As colunas de `escala_pessoas` que o aplicativo e o servidor leem — uma lista só. */
export const COLUNAS_DA_ESCALA_PESSOAS = 'colaborador_id,faz_rodizio,entrada,saida,intervalo_saida,intervalo_retorno,desde,fora';

/** Um dia da escala importada. O código é o do banco (o check já o restringe). */
export interface LinhaEscalaDia {
  colaborador_id: string;
  dia: string;
  codigo: string;
}
export const paraDiaDaEscala = (l: LinhaEscalaDia): DiaDaEscala => ({
  colaboradorId: l.colaborador_id,
  dia: String(l.dia).slice(0, 10),
  codigo: codigoDaEscalaDoBanco(l.codigo),
});
const CODIGOS_DA_ESCALA: readonly CodigoDaEscala[] = ['trabalha', 'folga', 'meio_periodo', 'ferias', 'falta', 'nao_se_aplica', 'feriado'];
const codigoDaEscalaDoBanco = (codigo: string): CodigoDaEscala => {
  if (!(CODIGOS_DA_ESCALA as readonly string[]).includes(codigo)) throw new Error(`Código de escala desconhecido no banco: "${codigo}"`);
  return codigo as CodigoDaEscala;
};

export const paraFeriado = (l: Record<string, unknown>): Feriado => ({
  id: String(l.id),
  data: String(l.data),
  nome: String(l.nome),
  loja: (l.loja as Loja) || undefined,
  minutosPrevistos: Number(l.minutos_previstos) || 0,
  criadoEm: String(l.criado_em),
});

/** Linha da tabela `compensacao_sabado` — o fechamento do mês de uma pessoa. */
export interface LinhaCompensacao {
  colaborador_id: string;
  mes: string;
  anterior: number;
  juntada: number;
  folgas: number;
  consumida: number;
  saldo_final: number;
}

export const paraCompensacao = (l: LinhaCompensacao): CompensacaoDoMes => ({
  colaboradorId: l.colaborador_id,
  mes: l.mes,
  anterior: l.anterior,
  juntada: l.juntada,
  folgas: l.folgas,
  consumida: l.consumida,
  saldoFinal: l.saldo_final,
});

export const paraLinhaCompensacao = (c: CompensacaoDoMes): LinhaCompensacao => ({
  colaborador_id: c.colaboradorId,
  mes: c.mes,
  anterior: c.anterior,
  juntada: c.juntada,
  folgas: c.folgas,
  consumida: c.consumida,
  saldo_final: c.saldoFinal,
});

/** "14:32" — a hora como a conversa e a Central mostram. */
// No relógio de Brasília, e não no da máquina: este arquivo vai inteiro para o
// servidor (UTC), onde a hora sairia 3 adiantada (laudo de 13/10/2026, item 10)
export const horaDe = (iso: string): string =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });

/** Linha da tabela `avisos_rede` — uma publicação da Central. */
export interface LinhaAviso {
  id: string;
  titulo: string;
  conteudo: string;
  prioridade: string;
  autor_id: string | null;
  autor_nome: string;
  autor_cargo: string;
  loja_destino: string;
  fixado_no_topo: boolean;
  criado_em: string;
  /**
   * `null`, e não `undefined`, nas colunas novas.
   *
   * As 24 publicações que já existiam nascem com elas em branco, e a
   * coluna em branco chega aqui como `null`. Tratar isso com `??` ou
   * `!== undefined` deixaria o `null` passar — foi exatamente assim que
   * a carga horária da Lyvia virou zero.
   */
  tipo: string | null;
  categoria: string | null;
  anexo_caminho: string | null;
  anexo_nome: string | null;
  exige_confirmacao: boolean | null;
  destinos: DestinoPublicacao[] | null;
  /** O convite (central-convite.sql). Ausentes antes do script: `undefined`. */
  opcoes_resposta?: string[] | null;
  prazo_resposta?: string | null;
}

export interface LinhaRespostaPublicacao {
  publicacao_id: string;
  colaborador_id: string;
  resposta: string;
  respondido_em: string;
}

/**
 * A publicação, com quem leu e quem confirmou (de `avisos_leitura`).
 *
 * Morava dentro da sincronização da Central. O lembrete de quem não
 * confirmou (servidor) precisa ler a publicação IGUAL à tela — o alcance
 * dela (`mural.ts`) depende de `destinos` e `lojaDestino` lidos daqui.
 */
export const paraAvisoRede = (
  linha: LinhaAviso,
  lidoPorIds: string[],
  confirmacoesIds: string[],
  respostas: LinhaRespostaPublicacao[] = []
): AvisoRede => ({
  id: linha.id,
  titulo: linha.titulo,
  conteudo: linha.conteudo,
  prioridade: linha.prioridade as PrioridadeAviso,
  autorId: linha.autor_id || '',
  autorNome: linha.autor_nome,
  autorCargo: linha.autor_cargo,
  criadoEm: linha.criado_em,
  horaFormatada: horaDe(linha.criado_em),
  dataPorExtenso: new Date(linha.criado_em).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }),
  fixadoNoTopo: linha.fixado_no_topo,
  /**
   * A TRADUÇÃO ACONTECE AQUI, na borda, e não em cada tela.
   *
   * Publicação antiga não tem tipo nem categoria. Ela é um aviso
   * operacional — era a única coisa que dava para publicar quando
   * foi escrita. Deixar o campo vazio obrigaria toda tela a ter o
   * seu próprio `|| 'aviso'`, e uma delas escolheria diferente.
   */
  tipo: (linha.tipo || 'aviso') as TipoPublicacao,
  categoria: (linha.categoria || 'operacional') as CategoriaPublicacao,
  anexoCaminho: linha.anexo_caminho || undefined,
  anexoNome: linha.anexo_nome || undefined,
  exigeConfirmacao: linha.exige_confirmacao === true,
  destinos: linha.destinos || undefined,
  lojaDestino: linha.loja_destino as Loja | 'Todas',
  lidoPorIds,
  confirmacoesIds,
  // Só os convites levam os campos: a publicação comum fica como sempre foi
  ...(Array.isArray(linha.opcoes_resposta) && linha.opcoes_resposta.length
    ? {
        opcoesResposta: linha.opcoes_resposta,
        prazoResposta: linha.prazo_resposta || undefined,
        respostas: respostas.map((r) => ({
          colaboradorId: r.colaborador_id,
          resposta: r.resposta,
          respondidoEm: r.respondido_em,
        })),
      }
    : {}),
});
