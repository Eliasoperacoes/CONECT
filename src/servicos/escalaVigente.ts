/**
 * A ESCALA VIGENTE — a escala importada, carregada para as regras consultarem.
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
  type EhFeriado,
  type JornadaDaEscala,
  type PessoaNaEscala,
} from './escala';

interface Registro {
  pessoa: PessoaNaEscala;
  dias: DiaDaEscala[];
  porDia: Set<string>;
}

let registros = new Map<string, Registro>();

/** Troca a escala vigente inteira (o que veio do banco). */
export const registrarEscala = (pessoas: PessoaNaEscala[], dias: DiaDaEscala[]): void => {
  const novos = new Map<string, Registro>();
  for (const pessoa of pessoas) novos.set(pessoa.colaboradorId, { pessoa, dias: [], porDia: new Set() });
  for (const d of dias) {
    const r = novos.get(d.colaboradorId);
    if (!r) continue;
    r.dias.push(d);
    r.porDia.add(d.dia);
  }
  registros = novos;
};

/** A pessoa na escala vigente (horário e rodízio), ou nulo. */
export const pessoaNaEscalaDe = (colaboradorId: string | undefined): PessoaNaEscala | null =>
  (colaboradorId && registros.get(colaboradorId)?.pessoa) || null;

/** Esta pessoa tem este dia na escala — importado, ou pelo padrão de quem não faz rodízio? */
export const estaNaEscala = (colaboradorId: string | undefined, dia: string | undefined): boolean => {
  const r = colaboradorId && dia ? registros.get(colaboradorId) : undefined;
  return !!r && (r.porDia.has(dia!) || !!diaNoPadrao(r.pessoa, dia!));
};

/** O que a escala diz deste dia desta pessoa — ou nulo, quando ela não está na escala nesse dia. */
export const jornadaDaEscalaDe = (colaboradorId: string | undefined, dia: string, ehFeriado?: EhFeriado): JornadaDaEscala | null => {
  if (!estaNaEscala(colaboradorId, dia)) return null;
  const r = registros.get(colaboradorId!)!;
  return jornadaDaEscala(r.pessoa, r.dias, dia, ehFeriado);
};

/** O abono da semana (segunda AAAA-MM-DD) desta pessoa, ou nulo fora da escala. */
export const abonoDaSemanaDe = (colaboradorId: string | undefined, segunda: string, ehFeriado?: EhFeriado): number | null => {
  const r = colaboradorId ? registros.get(colaboradorId) : undefined;
  return r ? abonoDaSemana(r.pessoa, r.dias, segunda, ehFeriado) : null;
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
