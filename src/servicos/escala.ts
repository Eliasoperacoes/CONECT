/**
 * A ESCALA DA REDE — o que cada dia de cada pessoa prevê, pela planilha da Dani.
 *
 * Desde 14/12/2026 (Elias, 21/12/2026) a escala sai de uma planilha por loja:
 *
 *   - 5x2 (Descalvado, Palmeiras, Santa Rita): segunda a sexta, sábado folga.
 *     É fixa: depois da última planilha, vale o padrão (`diaNoPadrao`).
 *   - RODÍZIO DE SÁBADO (Pirassununga, Porto Ferreira): 42h por semana, 8h24
 *     por dia útil. Quem trabalha o sábado (8h às 12h) folga um dia útil da
 *     mesma semana e, nessa semana, faz 9h por dia: mesma entrada e saída,
 *     almoço 36 min mais curto.
 *
 * A célula da planilha guarda só o CÓDIGO do dia (Trabalha, Folga, 8h às 12h,
 * Férias...). O dia de 9h não está escrito: sai de a semana ter sábado
 * trabalhado. Por isso as regras olham a SEMANA, e não só o dia.
 *
 * O ABONO (decisão do Elias): para quem faz rodízio, o previsto do dia é o da
 * escala, e o que falta para a jornada da semana é ABONADO — a empresa paga,
 * não entra no banco. Quem não faz rodízio (e a 5x2) tem o dia útil inteiro
 * como previsto: o que trabalhar a menos vai para o banco. O meio período
 * de 24 e 31/12 (8h às 12h) prevê 4h para todos (Elias, 28/12/2026).
 *
 * Só regras puras e tipos: vai inteiro para a função de servidor.
 */

/** O que a planilha diz de um dia. */
export type CodigoDaEscala =
  | 'trabalha'
  | 'folga'
  /** "8h às 12h": 24 e 31/12 */
  | 'meio_periodo'
  | 'ferias'
  | 'falta'
  | 'nao_se_aplica'
  | 'feriado';

/** O horário de um dia útil da pessoa, como a planilha escreve. */
export interface HorarioDaEscala {
  entrada: string;
  saida: string;
  /** Saída e volta do almoço; os dois ou nenhum (jornada direta). */
  intervaloSaida?: string;
  intervaloRetorno?: string;
}

/**
 * Uma pessoa na escala, num período.
 *
 * O PERÍODO EXISTE PARA O PASSADO NÃO MUDAR (Elias, 21/12/2026: a escala se
 * edita "só de hoje em diante"). Trocar o horário ou o rodízio de alguém cria
 * um período novo a partir do dia da troca; os dias de antes continuam lidos
 * pelo período em que caíram. Sem isso, mudar o almoço hoje refaria a conta
 * de toda dia pendente das últimas semanas.
 */
export interface PessoaNaEscala {
  colaboradorId: string;
  /** Faz rodízio de sábado: o que faltar para a semana é abonado. */
  fazRodizio: boolean;
  horario: HorarioDaEscala;
  /** AAAA-MM-DD: o primeiro dia deste período. Sem ele, vale desde sempre (a importação). */
  desde?: string;
  /** A pessoa SAIU da escala a partir de `desde`: volta ao turno da ficha. */
  fora?: boolean;
}

/** Um dia de uma pessoa na escala. */
export interface DiaDaEscala {
  colaboradorId: string;
  /** AAAA-MM-DD */
  dia: string;
  codigo: CodigoDaEscala;
}

/** O dia útil da jornada nova: 8h24. */
export const MINUTOS_DIA_UTIL_DA_ESCALA = 8 * 60 + 24;
/** O sábado e o meio período: 8h às 12h. */
export const HORARIO_DO_SABADO_DA_ESCALA = { entrada: '08:00', saida: '12:00' } as const;
export const MINUTOS_DO_SABADO_DA_ESCALA = 4 * 60;
/** Na semana com sábado, o almoço encurta 36 min e o dia útil vira 9h. */
export const ENCURTAMENTO_DO_ALMOCO_NA_SEMANA_COM_SABADO = 36;
/** O primeiro dia da escala nova. Antes dele, vale o regime antigo (o turno da ficha). */
export const INICIO_DA_ESCALA = '2026-12-14';

/**
 * O PRIMEIRO DIA DO ALMOÇO DE 1H36 (Elias, 14/12/2026). A história da data
 * está em `tipos.ts`, que a usa nos turnos A–D; ela mora aqui porque a escala
 * também precisa dela e este arquivo não importa nada.
 */
export const ALMOCO_DE_1H36 = '2026-12-15';
const ALMOCO_NOVO = 96;
const ALMOCO_ANTIGO = 90;

/**
 * O HORÁRIO DA PESSOA NAQUELE DIA (Elias, 22/12/2026).
 *
 * A planilha escreve o horário de hoje: almoço de 1h36, dia de 8h24. Mas a
 * escala vale desde 14/12, e em 14/12 o almoço ainda era de 1h30 — o dia
 * tinha 8h30. Contar o 14/12 pelo horário da planilha deu 504 de previsto
 * onde eram 510: a data da mudança do almoço não foi respeitada.
 *
 * Antes de `ALMOCO_DE_1H36`, quem tem almoço de 1h36 na escala volta 6 min
 * mais cedo.
 *
 * Quem chegou às 8h24 por outro caminho também fez 8h30 em 14/12, "normal
 * como o resto da rede" (Elias, 22/12/2026, sobre Descalvado e Palmeiras). A
 * planilha tirou os 6 min de uma ponta, que ficou fora da meia hora: entrada
 * às 08:36 (era 08:30), saída às 17:54 (era 18:00) ou volta do almoço às
 * 13:06 (era 13:00). É essa ponta que volta. Horário de outro tamanho (7h54,
 * 8h30) fica como está: não era o 8h24 da rede.
 */
export const horarioDaPessoaNoDia = (h: HorarioDaEscala, dia: string): HorarioDaEscala => {
  if (dia >= ALMOCO_DE_1H36) return h;
  const almoco = h.intervaloSaida && h.intervaloRetorno ? emMinutos(h.intervaloRetorno) - emMinutos(h.intervaloSaida) : 0;
  if (almoco === ALMOCO_NOVO) return { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloSaida!) + ALMOCO_ANTIGO) };
  if (minutosDoHorario(h) !== MINUTOS_DIA_UTIL_DA_ESCALA) return h;
  const SEIS = ALMOCO_NOVO - ALMOCO_ANTIGO;
  if (emMinutos(h.entrada) % 30 === SEIS) return { ...h, entrada: deMinutos(emMinutos(h.entrada) - SEIS) };
  if (emMinutos(h.saida) % 30 === 30 - SEIS) return { ...h, saida: deMinutos(emMinutos(h.saida) + SEIS) };
  if (h.intervaloRetorno && emMinutos(h.intervaloRetorno) % 30 === SEIS) {
    return { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloRetorno) - SEIS) };
  }
  return h;
};

// ---------------------------------------------------------------
// LER A PLANILHA
// ---------------------------------------------------------------

/**
 * O código de uma célula da planilha. As planilhas não escrevem igual: a do
 * rodízio diz "Trabalha", a da 5x2 diz "T"; uma escreve "8h às 12h", a outra
 * "08h00 - 12h00". Domingo não é dia de escala: devolve null.
 */
export const lerCodigoDaPlanilha = (texto: unknown): CodigoDaEscala | null => {
  const t = String(texto ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  if (!t || t === 'domingo') return null;
  if (t === 'trabalha' || t === 't') return 'trabalha';
  if (t === 'folga') return 'folga';
  if (t === 'ferias') return 'ferias';
  if (t === 'falta') return 'falta';
  if (t === 'nao se aplica') return 'nao_se_aplica';
  if (['natal', 'ano novo', 'carnaval', 'feriado'].includes(t)) return 'feriado';
  if (/^0?8h(00)?\s*(as|-|–)\s*12h(00)?$/.test(t)) return 'meio_periodo';
  throw new Error(`Código de escala desconhecido: "${String(texto)}"`);
};

const HORA = /(\d{1,2})h(\d{2})?/g;
const doisDigitos = (h: string, m?: string) => `${h.padStart(2, '0')}:${m ?? '00'}`;

/**
 * O horário de uma pessoa, do texto da planilha: "07h30 – 17h30 · almoço
 * 12h36 – 14h12 · semana c/ sábado: ...". O que vem depois de "semana" é o
 * almoço encurtado, que a regra calcula sozinha. Sem quatro horários (ou dois,
 * para quem vai direto), devolve null — ex.: "cobre quem folga".
 */
export const lerHorarioDaPlanilha = (texto: unknown): HorarioDaEscala | null => {
  const base = String(texto ?? '').split(/semana/i)[0];
  const horas = [...base.matchAll(HORA)].map((m) => doisDigitos(m[1], m[2]));
  if (horas.length >= 4) return { entrada: horas[0], saida: horas[1], intervaloSaida: horas[2], intervaloRetorno: horas[3] };
  if (horas.length === 2 && /sem almo/i.test(base)) return { entrada: horas[0], saida: horas[1] };
  return null;
};

// ---------------------------------------------------------------
// A CONTA DO DIA
// ---------------------------------------------------------------

export const emMinutos = (hora: string): number => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};
const deMinutos = (min: number): string =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Dia da semana de AAAA-MM-DD (0 domingo … 6 sábado), sem depender de fuso. */
export const diaDaSemana = (dia: string): number => {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
};

/** A segunda-feira da semana do dia (a semana vai de segunda a domingo). */
export const segundaDaSemana = (dia: string): string => {
  const [a, m, d] = dia.split('-').map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  data.setUTCDate(data.getUTCDate() - ((data.getUTCDay() + 6) % 7));
  return data.toISOString().slice(0, 10);
};

/** Os minutos do relógio do horário: saída − entrada − almoço. */
export const minutosDoHorario = (h: HorarioDaEscala): number =>
  emMinutos(h.saida) -
  emMinutos(h.entrada) -
  (h.intervaloSaida && h.intervaloRetorno ? emMinutos(h.intervaloRetorno) - emMinutos(h.intervaloSaida) : 0);

/** O que a escala prevê num dia: o horário (ou nenhum) e os minutos. */
export interface JornadaDaEscala {
  codigo: CodigoDaEscala;
  /** Nulo quando o dia não é de trabalho. */
  horario: HorarioDaEscala | null;
  /** O que o dia cobra no banco de horas. */
  previstoMinutos: number;
}

/**
 * A semana desta pessoa tem sábado trabalhado? É o que faz o dia útil virar
 * 9h. `diasDaPessoa` são os dias dela na escala (qualquer período).
 *
 * O sábado de turma reduzida (26/12 e 02/01) vem escrito "8h às 12h", e não
 * "Trabalha" — é sábado trabalhado do mesmo jeito (a planilha conta 9h nos
 * dias úteis dessa semana).
 */
export const semanaComSabado = (diasDaPessoa: DiaDaEscala[], dia: string): boolean => {
  const segunda = segundaDaSemana(dia);
  return diasDaPessoa.some(
    (d) => diaDaSemana(d.dia) === 6 && segundaDaSemana(d.dia) === segunda && (d.codigo === 'trabalha' || d.codigo === 'meio_periodo')
  );
};

/**
 * O QUE O CALENDÁRIO DIZ DO DIA, para a loja da pessoa: nulo no dia comum,
 * zero na loja fechada, os minutos do dia no meio expediente (24 e 31/12:
 * 240).
 *
 * A loja fechada vence o código: feriado é feriado mesmo quando a planilha
 * escreve "Trabalha" (o Carnaval em Porto Ferreira). Trabalhar nele é feriado
 * trabalhado — hora extra em dobro na apuração —, não dia útil da escala.
 *
 * O meio expediente limita a folga de quem não faz rodízio: a folga desconta
 * o que o dia valia, e não o dia inteiro (Elias, 28/12/2026).
 */
export type CalendarioDoDia = (dia: string) => number | null;
const diaComum: CalendarioDoDia = () => null;

/** O calendário a partir da pergunta "que feriado vale neste dia" — a mesma para a apuração, o espelho e a tela. */
export const calendarioPelosFeriados =
  (feriadoNoDia: (dia: string) => { minutosPrevistos: number } | undefined): CalendarioDoDia =>
  (dia) =>
    feriadoNoDia(dia)?.minutosPrevistos ?? null;

const codigoNoDia = (d: DiaDaEscala, calendario: CalendarioDoDia): CodigoDaEscala =>
  calendario(d.dia) === 0 ? 'feriado' : d.codigo;

/**
 * O PADRÃO DE QUEM NÃO FAZ RODÍZIO, para o dia que a planilha não traz.
 *
 * As lojas da 5x2 não abrem no sábado, e a escala delas é sempre a mesma
 * (Elias, 21/12/2026): segunda a sexta trabalha no horário da pessoa, sábado
 * folga. Não há planilha mensal para isso. Sem o padrão, o primeiro dia depois
 * da última planilha importada voltaria ao turno da ficha.
 *
 * O dia importado vence o padrão (24 e 31/12 de 8h às 12h, uma folga avulsa).
 * O domingo fica de fora, como na planilha. Quem faz rodízio não tem padrão:
 * sem planilha, o dia dele não está na escala. Férias e atestado não vêm
 * daqui: a apuração os vê antes da escala (`situacaoEfetiva`).
 */
export const diaNoPadrao = (pessoa: PessoaNaEscala, dia: string): DiaDaEscala | null => {
  if (pessoa.fazRodizio || dia < INICIO_DA_ESCALA) return null;
  const semana = diaDaSemana(dia);
  if (semana < 1 || semana > 6) return null;
  return { colaboradorId: pessoa.colaboradorId, dia, codigo: semana === 6 ? 'folga' : 'trabalha' };
};

/**
 * O DIA DE UMA PESSOA PELA ESCALA.
 *
 * - Feriado, folga, férias, falta e "não se aplica": não é dia de trabalho.
 *   Para quem faz rodízio, prevê zero. Para quem não faz, a FOLGA EM DIA
 *   ÚTIL desconta do banco o que o dia valia: o dia inteiro, ou as 4h do
 *   meio expediente do calendário (a folga de 24 ou 31/12).
 * - Sábado trabalhado e meio período: 8h às 12h, 4h previstas para todos.
 *   Até 28/12/2026 o meio período em dia útil de quem não faz rodízio
 *   previa o dia inteiro, e quem veio de 8h às 12h em 24/12 levou 4h24 de
 *   débito. O Elias corrigiu: o dia era de 4h, para todos.
 * - Dia útil trabalhado: o horário da pessoa; na semana com sábado, quem faz
 *   rodízio volta do almoço 36 min antes e o dia tem 9h.
 */
export const jornadaDaEscala = (
  pessoa: PessoaNaEscala,
  diasDaPessoa: DiaDaEscala[],
  dia: string,
  calendario: CalendarioDoDia = diaComum
): JornadaDaEscala | null => {
  const doDia = diasDaPessoa.find((d) => d.dia === dia) ?? diaNoPadrao(pessoa, dia);
  if (!doDia) return null;
  const codigo = codigoNoDia(doDia, calendario);
  const util = diaDaSemana(dia) >= 1 && diaDaSemana(dia) <= 5;
  // O horário que valia NAQUELE dia (em 14/12, o almoço de 1h30)
  const h = horarioDaPessoaNoDia(pessoa.horario, dia);
  const diaInteiro = minutosDoHorario(h);

  if (codigo === 'feriado' || codigo === 'ferias' || codigo === 'falta' || codigo === 'nao_se_aplica') {
    return { codigo, horario: null, previstoMinutos: 0 };
  }
  if (codigo === 'folga') {
    if (!util || pessoa.fazRodizio) return { codigo, horario: null, previstoMinutos: 0 };
    return { codigo, horario: null, previstoMinutos: Math.min(diaInteiro, calendario(dia) ?? diaInteiro) };
  }
  if (codigo === 'meio_periodo' || (codigo === 'trabalha' && diaDaSemana(dia) === 6)) {
    return { codigo, horario: { ...HORARIO_DO_SABADO_DA_ESCALA }, previstoMinutos: MINUTOS_DO_SABADO_DA_ESCALA };
  }
  // Dia útil trabalhado
  if (pessoa.fazRodizio && h.intervaloSaida && h.intervaloRetorno && semanaComSabado(diasDaPessoa, dia)) {
    const curto = { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloRetorno) - ENCURTAMENTO_DO_ALMOCO_NA_SEMANA_COM_SABADO) };
    return { codigo, horario: curto, previstoMinutos: minutosDoHorario(curto) };
  }
  return { codigo, horario: { ...h }, previstoMinutos: diaInteiro };
};

/**
 * O ABONO DA SEMANA: para quem faz rodízio, o que falta para a jornada da
 * semana — 8h24 por dia útil que não é feriado (42h; 33h36 com um feriado).
 * Quem não faz rodízio não tem abono: a diferença já está no previsto.
 *
 * Férias, falta e "não se aplica" são dias neutros: não abonam (a planilha
 * os tira da jornada da semana).
 */
export const abonoDaSemana = (
  pessoa: PessoaNaEscala,
  diasDaPessoa: DiaDaEscala[],
  segunda: string,
  calendario: CalendarioDoDia = diaComum
): number => {
  if (!pessoa.fazRodizio) return 0;
  const daSemana = diasDaPessoa.filter((d) => segundaDaSemana(d.dia) === segunda);
  const neutros = new Set<CodigoDaEscala>(['feriado', 'ferias', 'falta', 'nao_se_aplica']);
  const conta = daSemana.filter((d) => !neutros.has(codigoNoDia(d, calendario)));
  // O dia útil da jornada é 8h24. No dia TRABALHADO de 14/12 (almoço de
  // 1h30) o previsto tem 6 min a mais; a jornada sobe junto, para o abono
  // não mudar. Folga em 14/12 não sobe nada: não se paga o almoço de quem
  // não veio.
  const util = (d: DiaDaEscala) => diaDaSemana(d.dia) >= 1 && diaDaSemana(d.dia) <= 5;
  const aMaisNoDia = (d: DiaDaEscala) =>
    jornadaDaEscala(pessoa, diasDaPessoa, d.dia, calendario)?.codigo === 'trabalha'
      ? minutosDoHorario(horarioDaPessoaNoDia(pessoa.horario, d.dia)) - minutosDoHorario(pessoa.horario)
      : 0;
  const jornada = conta.filter(util).reduce((soma, d) => soma + MINUTOS_DIA_UTIL_DA_ESCALA + aMaisNoDia(d), 0);
  const previsto = conta.reduce((soma, d) => soma + (jornadaDaEscala(pessoa, diasDaPessoa, d.dia, calendario)?.previstoMinutos ?? 0), 0);
  return Math.max(0, jornada - previsto);
};
