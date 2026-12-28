/**
 * A ESCALA VIGENTE — a escala do banco, carregada para as regras consultarem.
 *
 * Quem carrega: o aplicativo (vinda do banco, como os feriados) e as funções
 * de servidor que apuram e alertam (`apurar-ponto`, `lembrar-pendencias`).
 * Quem consulta: `turnoDe` (o horário do dia, em tipos.ts) e a apuração
 * (`apuracaoDoDia.ts`: o previsto e as batidas esperadas). É o mesmo registro
 * para os dois — o horário e o previsto não podem vir de lugares diferentes.
 *
 * Sem escala carregada, nada muda: quem não está na escala segue o turno da
 * ficha, como sempre.
 *
 * CADA PESSOA TEM PERÍODOS (21/12/2026): a escala passou a ser editada na
 * tela, "só de hoje em diante". Trocar o horário cria um período novo a
 * partir do dia da troca, e sair da escala é um período `fora`. Toda
 * pergunta sobre um dia olha o período em que o dia cai.
 *
 * NÃO IMPORTA NADA além da regra pura da escala e de tipos: tipos.ts importa
 * este módulo, e um ciclo derrubaria o carregamento do aplicativo.
 */
import type { Turno } from '../tipos';
import {
  abonoDaSemana,
  diaDaSemana,
  diaNoPadrao,
  jornadaDaEscala,
  type DiaDaEscala,
  type CalendarioDoDia,
  type JornadaDaEscala,
  type PessoaNaEscala,
} from './escala';

interface Registro {
  /** Do mais antigo ao mais novo. */
  periodos: PessoaNaEscala[];
  dias: DiaDaEscala[];
  porDia: Set<string>;
}

let registros = new Map<string, Registro>();

const inicioDe = (p: PessoaNaEscala): string => p.desde ?? '';

/** Troca a escala vigente inteira (o que veio do banco). */
export const registrarEscala = (pessoas: PessoaNaEscala[], dias: DiaDaEscala[]): void => {
  const novos = new Map<string, Registro>();
  for (const pessoa of pessoas) {
    const r = novos.get(pessoa.colaboradorId) ?? { periodos: [], dias: [], porDia: new Set<string>() };
    r.periodos.push(pessoa);
    novos.set(pessoa.colaboradorId, r);
  }
  for (const r of novos.values()) r.periodos.sort((a, b) => inicioDe(a).localeCompare(inicioDe(b)));
  for (const d of dias) {
    const r = novos.get(d.colaboradorId);
    if (!r) continue;
    r.dias.push(d);
    r.porDia.add(d.dia);
  }
  registros = novos;
};

/** O período em que o dia cai, se a pessoa estiver NA escala nele (não `fora`). */
const periodoNoDia = (r: Registro | undefined, dia: string): PessoaNaEscala | null => {
  if (!r) return null;
  let vigente: PessoaNaEscala | null = null;
  for (const p of r.periodos) if (inicioDe(p) <= dia) vigente = p;
  return vigente && !vigente.fora ? vigente : null;
};

/** A pessoa na escala NESTE DIA (horário e rodízio do período), ou nulo. */
export const pessoaNaEscalaDe = (colaboradorId: string | undefined, dia: string): PessoaNaEscala | null =>
  colaboradorId ? periodoNoDia(registros.get(colaboradorId), dia) : null;

/** Os dias da pessoa na escala (o que veio do banco) — para a tela que edita e o gerador. */
export const diasNaEscalaDe = (colaboradorId: string): DiaDaEscala[] => [...(registros.get(colaboradorId)?.dias ?? [])];

/** Todos os períodos da pessoa, do mais antigo ao mais novo — para a tela que edita. */
export const periodosNaEscalaDe = (colaboradorId: string): PessoaNaEscala[] => [...(registros.get(colaboradorId)?.periodos ?? [])];

/** Esta pessoa tem este dia na escala — importado, ou pelo padrão de quem não faz rodízio? */
export const estaNaEscala = (colaboradorId: string | undefined, dia: string | undefined): boolean => {
  if (!colaboradorId || !dia) return false;
  const r = registros.get(colaboradorId);
  const p = periodoNoDia(r, dia);
  return !!p && (r!.porDia.has(dia) || !!diaNoPadrao(p, dia));
};

/** O que a escala diz deste dia desta pessoa — ou nulo, quando ela não está na escala nesse dia. */
export const jornadaDaEscalaDe = (colaboradorId: string | undefined, dia: string, calendario?: CalendarioDoDia): JornadaDaEscala | null => {
  if (!estaNaEscala(colaboradorId, dia)) return null;
  const r = registros.get(colaboradorId!)!;
  return jornadaDaEscala(periodoNoDia(r, dia)!, r.dias, dia, calendario);
};

/**
 * O abono da semana (segunda AAAA-MM-DD) desta pessoa, ou nulo fora da escala.
 * Vale o período do primeiro dia da semana em que ela está na escala: quem
 * entra numa quarta tem a semana contada pelo período novo.
 */
export const abonoDaSemanaDe = (colaboradorId: string | undefined, segunda: string, calendario?: CalendarioDoDia): number | null => {
  const r = colaboradorId ? registros.get(colaboradorId) : undefined;
  if (!r) return null;
  const [a, m, d] = segunda.split('-').map(Number);
  for (let i = 0; i < 6; i++) {
    const dia = new Date(Date.UTC(a, m - 1, d + i)).toISOString().slice(0, 10);
    const p = periodoNoDia(r, dia);
    if (p) return abonoDaSemana(p, r.dias, segunda, calendario);
  }
  return null;
};

/**
 * O TURNO DO DIA PELA ESCALA, para `turnoDe`: só nos dias úteis com horário
 * (trabalha e meio período). O sábado segue o horário de sábado da rede
 * (08:00 às 12:00, o mesmo da escala); folga, férias e feriado não têm turno.
 */
export const turnoDaEscala = (colaboradorId: string | undefined, dia: string | undefined): Turno | null => {
  if (!colaboradorId || !dia || !estaNaEscala(colaboradorId, dia)) return null;
  const semana = diaDaSemana(dia);
  if (semana < 1 || semana > 5) return null;
  const j = jornadaDaEscalaDe(colaboradorId, dia);
  if (!j?.horario) return null;
  const h = j.horario;
  return {
    chave: 'ESCALA',
    nome: `Escala · ${h.entrada} às ${h.saida}`,
    entrada: h.entrada,
    saida: h.saida,
    ...(h.intervaloSaida && h.intervaloRetorno ? { intervalo: { saida: h.intervaloSaida, retorno: h.intervaloRetorno, desconta: true } } : {}),
    perfil: 'integral',
    sabado: true,
  };
};
