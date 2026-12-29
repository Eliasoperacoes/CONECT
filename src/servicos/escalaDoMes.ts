/**
 * A ESCALA DO MÊS, para a aba "Escala de folgas" (Elias, 21/12/2026).
 *
 * Desde 14/12 a escala de Pirassununga e Porto Ferreira vem da planilha da
 * Dani, importada para o banco. O quadro de sábados que a aba mostrava perdeu
 * a função: quem trabalha e quem folga em cada sábado já está na escala. A aba
 * passa a MOSTRAR essa escala — uma linha por pessoa, uma coluna por dia — e
 * mais tarde vai servir para montá-la.
 *
 * NÃO HÁ REGRA NOVA AQUI. O que cada dia é sai de `jornadaDaEscalaDe`, a
 * mesma consulta que a apuração e o espelho de ponto fazem. Se esta tela
 * calculasse o dia de 9h ou a folga por conta própria, o dia que ela mostra e
 * o dia que a apuração cobra divergiriam no primeiro ajuste da regra.
 *
 * Só as lojas do RODÍZIO entram (Elias, 21/12: "escala é só pra Porto e
 * Pirassununga"). Descalvado, Palmeiras e Santa Rita não abrem no sábado: a
 * escala delas é o padrão de segunda a sexta, e não há o que escalar.
 */
import type { Colaborador, Feriado, Loja } from '../tipos';
import { feriadoEm } from './feriadosCache';
import { diasNaEscalaDe, pessoaNaEscalaDe } from './escalaVigente';
import {
  diaDaSemana,
  horarioDaPessoaNoDia,
  jornadaDaEscala,
  minutosDoHorario,
  type CodigoDaEscala,
  type DiaDaEscala,
  type HorarioDaEscala,
  type PessoaNaEscala,
} from './escala';

/** O que a célula de um dia mostra. */
export type MarcaDoDia =
  | 'trabalha'
  /** Dia útil da semana com sábado: almoço encurtado, 9h. */
  | 'trabalha_9h'
  /** Sábado trabalhado (8h às 12h). */
  | 'sabado'
  | 'folga'
  /** Folga em dia útil de quem não faz rodízio: desconta do banco. */
  | 'folga_banco'
  /** 8h às 12h em dia útil (24 e 31/12). */
  | 'meio_periodo'
  | 'ferias'
  | 'falta'
  | 'feriado'
  | 'nao_se_aplica'
  /** O dia não está na escala: a planilha do mês ainda não foi importada. */
  | 'sem_planilha'
  /** A pessoa não estava na escala nesse dia (entrou depois ou saiu): turno da ficha. */
  | 'fora_da_escala';

export interface DiaDaPessoaNaEscala {
  dia: string;
  marca: MarcaDoDia;
  /** O dia foi mexido no rascunho, ainda não salvo. */
  alterado?: boolean;
  /** O horário do dia, quando é de trabalho. */
  horario: HorarioDaEscala | null;
  previstoMinutos: number;
}

export interface PessoaDoMes {
  colaborador: Colaborador;
  fazRodizio: boolean;
  horario: HorarioDaEscala;
  dias: DiaDaPessoaNaEscala[];
  sabadosTrabalhados: number;
}

export interface EscalaDoMes {
  /** Segunda a sábado do mês, em AAAA-MM-DD. O domingo não é dia de escala. */
  dias: string[];
  /** Quem está na escala, quem faz rodízio primeiro, depois por nome. */
  pessoas: PessoaDoMes[];
  /** Quantos trabalham em cada dia (trabalha, 9h, sábado, meio período). */
  trabalhamNoDia: Record<string, number>;
  /** Há dia do mês sem planilha importada para alguém do rodízio. */
  faltaPlanilha: boolean;
  /** As lojas da escala que aparecem (as do rodízio, dentro da equipe). */
  lojas: Loja[];
}

/**
 * A SIGLA E O NOME DE CADA MARCA — um lugar só para a tela, o papel e a
 * planilha. Se cada um escrevesse o seu, o "F" da tela e o "Folga" do papel
 * divergiriam na primeira troca.
 */
export const ROTULO_DA_MARCA: Record<MarcaDoDia, { sigla: string; nome: string }> = {
  trabalha: { sigla: '', nome: 'Trabalha' },
  trabalha_9h: { sigla: '9h', nome: 'Dia de 9h (semana com sábado)' },
  sabado: { sigla: 'S', nome: 'Sábado trabalhado' },
  folga: { sigla: 'F', nome: 'Folga' },
  folga_banco: { sigla: 'F', nome: 'Folga que desconta do banco' },
  meio_periodo: { sigla: '½', nome: '8h às 12h' },
  ferias: { sigla: 'Fé', nome: 'Férias' },
  falta: { sigla: 'X', nome: 'Falta' },
  feriado: { sigla: '—', nome: 'Feriado' },
  nao_se_aplica: { sigla: '–', nome: 'Não se aplica' },
  sem_planilha: { sigla: '?', nome: 'Planilha não importada' },
  fora_da_escala: { sigla: '·', nome: 'Fora da escala (turno da ficha)' },
};

/** O horário como a tela e o papel escrevem. */
export const textoDoHorario = (h: HorarioDaEscala): string =>
  h.intervaloSaida && h.intervaloRetorno
    ? `${h.entrada}–${h.saida} · almoço ${h.intervaloSaida}–${h.intervaloRetorno}`
    : `${h.entrada}–${h.saida}`;

const DIAS_DE_TRABALHO = new Set<MarcaDoDia>(['trabalha', 'trabalha_9h', 'sabado', 'meio_periodo']);
export const trabalhaNoDia = (marca: MarcaDoDia): boolean => DIAS_DE_TRABALHO.has(marca);

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** Segunda a sábado de um mês (mes de 0 a 11). */
export const diasDaEscalaNoMes = (ano: number, mes: number): string[] => {
  const dias: string[] = [];
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  for (let d = 1; d <= ultimo; d++) {
    const dia = `${ano}-${doisDigitos(mes + 1)}-${doisDigitos(d)}`;
    if (diaDaSemana(dia) !== 0) dias.push(dia);
  }
  return dias;
};

/** De onde vem o feriado: o cache do aparelho; os testes passam uma lista. */
export type FeriadoDaLoja = (dia: string, loja: Loja) => Feriado | undefined;

/** O feriado de loja fechada vence a escala — o mesmo critério da apuração. */
const fechadoNaLoja = (loja: Loja, feriado: FeriadoDaLoja) => (dia: string): boolean => {
  const f = feriado(dia, loja);
  return !!f && f.minutosPrevistos === 0;
};

/** O que a célula mostra, a partir do que a escala diz do dia. */
export const marcaDoDia = (
  colaboradorId: string,
  dia: string,
  loja: Loja,
  feriado: FeriadoDaLoja = feriadoEm,
  /** Os dias da pessoa — os do banco, ou os do rascunho por cima deles. */
  diasDaPessoa: DiaDaEscala[] = diasNaEscalaDe(colaboradorId)
): DiaDaPessoaNaEscala => {
  const p = pessoaNaEscalaDe(colaboradorId, dia);
  if (!p) return { dia, marca: 'fora_da_escala', horario: null, previstoMinutos: 0 };
  // A mesma conta de jornadaDaEscalaDe (apuração e espelho), sobre os dias dados
  const j = jornadaDaEscala(p, diasDaPessoa, dia, fechadoNaLoja(loja, feriado));
  if (!j) return { dia, marca: 'sem_planilha', horario: null, previstoMinutos: 0 };
  const sabado = diaDaSemana(dia) === 6;
  const base = { dia, horario: j.horario, previstoMinutos: j.previstoMinutos };

  switch (j.codigo) {
    case 'folga':
      return { ...base, marca: j.previstoMinutos > 0 ? 'folga_banco' : 'folga' };
    case 'meio_periodo':
      return { ...base, marca: sabado ? 'sabado' : 'meio_periodo' };
    case 'trabalha': {
      if (sabado) return { ...base, marca: 'sabado' };
      /*
        O dia de 9h é o dia que ficou MAIS LONGO que o horário da própria
        pessoa (o almoço encurtado da semana com sábado). Comparar com 8h24
        fixas marcaria como 9h quem tem horário de 8h30 o ano inteiro.
      */
      const maisLongo = j.previstoMinutos > minutosDoHorario(horarioDaPessoaNoDia(p.horario, dia));
      return { ...base, marca: maisLongo ? 'trabalha_9h' : 'trabalha' };
    }
    default:
      return { ...base, marca: j.codigo };
  }
};

/**
 * Monta o mês da escala para a equipe de quem olha.
 *
 * A EQUIPE CHEGA PRONTA: quem esta pessoa pode ver é a alçada
 * (`podeDecidirSobre`), filtrada pela tela. Aqui só se separa quem está na
 * escala de uma loja do rodízio.
 */
/** O rascunho da tela: `id|dia` → o código novo (nulo: volta ao padrão). */
export type RascunhoDaEscala = Map<string, CodigoDaEscala | null>;
export const chaveDoRascunho = (colaboradorId: string, dia: string): string => `${colaboradorId}|${dia}`;

const idDaChave = (chave: string): string => chave.slice(0, chave.lastIndexOf('|'));

/**
 * O MESMO CÓDIGO EM VÁRIOS DIAS DE UMA VEZ (a seleção da tela). "Padrão"
 * (nulo) só vale para quem não faz rodízio: para quem faz, dia sem escala é
 * dia sem planilha — esses ficam como estão, e voltam contados em `pulados`.
 */
export const aplicarNoRascunho = (
  rascunho: RascunhoDaEscala,
  chaves: Iterable<string>,
  codigo: CodigoDaEscala | null,
  fazRodizio: (colaboradorId: string) => boolean
): { rascunho: RascunhoDaEscala; aplicados: number; pulados: number } => {
  const novo: RascunhoDaEscala = new Map(rascunho);
  let aplicados = 0;
  let pulados = 0;
  for (const chave of chaves) {
    if (codigo === null && fazRodizio(idDaChave(chave))) {
      pulados++;
      continue;
    }
    novo.set(chave, codigo);
    aplicados++;
  }
  return { rascunho: novo, aplicados, pulados };
};

/** Os dias do banco com o rascunho por cima: o que a escala vai ser depois de salvar. */
export const diasComRascunho = (colaboradorId: string, rascunho: RascunhoDaEscala): DiaDaEscala[] => {
  const mudancas = [...rascunho].filter(([k]) => k.slice(0, k.lastIndexOf('|')) === colaboradorId);
  if (!mudancas.length) return diasNaEscalaDe(colaboradorId);
  const porDia = new Map(diasNaEscalaDe(colaboradorId).map((d) => [d.dia, d]));
  for (const [k, codigo] of mudancas) {
    const dia = k.slice(k.lastIndexOf('|') + 1);
    if (codigo) porDia.set(dia, { colaboradorId, dia, codigo });
    else porDia.delete(dia);
  }
  return [...porDia.values()];
};

export const montarEscalaDoMes = (
  equipe: Colaborador[],
  ano: number,
  mes: number,
  feriado: FeriadoDaLoja = feriadoEm,
  rascunho: RascunhoDaEscala = new Map()
): EscalaDoMes => {
  const dias = diasDaEscalaNoMes(ano, mes);

  /*
    Quem esteve na escala em algum dia do mês, com o período do ÚLTIMO desses
    dias: é o horário e o rodízio que valem agora (ou valiam quando saiu).
  */
  const naEscala = equipe
    .map((c) => {
      let p: PessoaNaEscala | null = null;
      for (const dia of dias) p = pessoaNaEscalaDe(c.id, dia) ?? p;
      return { c, p };
    })
    .filter((x): x is { c: Colaborador; p: PessoaNaEscala } => !!x.p);
  const lojasDoRodizio = new Set(naEscala.filter((x) => x.p.fazRodizio).map((x) => x.c.loja));

  const pessoas: PessoaDoMes[] = naEscala
    .filter((x) => lojasDoRodizio.has(x.c.loja))
    .map(({ c, p }) => {
      const seus = diasComRascunho(c.id, rascunho);
      const doMes = dias.map((dia) => ({
        ...marcaDoDia(c.id, dia, c.loja, feriado, seus),
        ...(rascunho.has(chaveDoRascunho(c.id, dia)) ? { alterado: true } : {}),
      }));
      return {
        colaborador: c,
        fazRodizio: p.fazRodizio,
        horario: p.horario,
        dias: doMes,
        sabadosTrabalhados: doMes.filter((d) => d.marca === 'sabado').length,
      };
    })
    .sort(
      (a, b) =>
        a.colaborador.loja.localeCompare(b.colaborador.loja) ||
        Number(b.fazRodizio) - Number(a.fazRodizio) ||
        a.colaborador.nome.localeCompare(b.colaborador.nome)
    );

  const trabalhamNoDia: Record<string, number> = {};
  for (const dia of dias) trabalhamNoDia[dia] = 0;
  for (const p of pessoas) for (const d of p.dias) if (trabalhaNoDia(d.marca)) trabalhamNoDia[d.dia]++;

  return {
    dias,
    pessoas,
    trabalhamNoDia,
    faltaPlanilha: pessoas.some((p) => p.fazRodizio && p.dias.some((d) => d.marca === 'sem_planilha')),
    lojas: [...lojasDoRodizio].filter((l) => pessoas.some((p) => p.colaborador.loja === l)).sort(),
  };
};
