/**
 * A EDIÇÃO DA ESCALA NA TELA (Elias, 21/12/2026).
 *
 * Quem pode, o que se gera e o que se grava. As regras que valem moram no
 * banco (escala-editavel.sql): a função que grava confere a alçada, o dia e o
 * código, e recusa um a um. O que está aqui só evita oferecer na tela o que o
 * banco vai recusar.
 */
import { cuidaDePessoas, type Colaborador } from '../tipos';
import { bancoDados } from './bancoDados';
import { servicoPonto, dataDeHoje } from './ponto';
import { feriadoEm } from './feriadosCache';
import { nuvem } from './nuvem';
import { diasNaEscalaDe, pessoaNaEscalaDe } from './escalaVigente';
import { diaDaSemana, type CodigoDaEscala } from './escala';
import { proporMes } from './gerarEscala';
import { chaveDoRascunho, type EscalaDoMes, type RascunhoDaEscala } from './escalaDoMes';

/**
 * QUEM PODE ALTERAR A ESCALA DESTA PESSOA: o RH, ou quem decide a jornada
 * dela — menos ela mesma. Par de `posso_editar_escala()` no banco; a do banco
 * é a que vale. Mudou uma, mude a outra.
 */
export const podeEditarEscalaDe = (pessoa: Colaborador, eu: Colaborador = bancoDados.obterColaboradorAtual()): boolean =>
  cuidaDePessoas(eu) || (pessoa.id !== eu.id && servicoPonto.podeDecidirSobre(pessoa));

/** O dia aceita alteração? De hoje em diante, fora do domingo, com a pessoa na escala nele. */
export const diaAceitaAlteracao = (colaboradorId: string, dia: string, hoje: string = dataDeHoje()): boolean =>
  dia >= hoje && diaDaSemana(dia) !== 0 && !!pessoaNaEscalaDe(colaboradorId, dia);

const feriadoFechado = (dia: string, loja: Colaborador['loja']): boolean => {
  const f = feriadoEm(dia, loja);
  return !!f && f.minutosPrevistos === 0;
};

/**
 * O rascunho do mês pelo gerador (`proporMes`), só de quem esta pessoa pode
 * alterar e só nos dias em que cada um está na escala. Nada é gravado: vai
 * para o rascunho da tela, e quem monta revisa antes de salvar.
 */
export const gerarRascunhoDoMes = (escala: EscalaDoMes, ano: number, mes: number): RascunhoDaEscala => {
  const editaveis = escala.pessoas.filter((p) => podeEditarEscalaDe(p.colaborador));
  const propostos = proporMes({
    pessoas: editaveis.map((p) => ({
      colaboradorId: p.colaborador.id,
      loja: p.colaborador.loja,
      setor: p.colaborador.setor,
      fazRodizio: p.fazRodizio,
    })),
    existentes: editaveis.flatMap((p) => diasNaEscalaDe(p.colaborador.id)),
    ano,
    mes,
    aPartirDe: dataDeHoje(),
    ehFeriado: feriadoFechado,
  });
  return new Map(
    propostos
      .filter((d) => diaAceitaAlteracao(d.colaboradorId, d.dia))
      .map((d) => [chaveDoRascunho(d.colaboradorId, d.dia), d.codigo] as [string, CodigoDaEscala])
  );
};

/** Grava o rascunho de uma vez. O banco devolve o que recusou, com o motivo de cada um. */
export const salvarRascunho = (rascunho: RascunhoDaEscala) =>
  nuvem.salvarDiasDaEscala(
    [...rascunho].map(([chave, codigo]) => ({
      colaboradorId: chave.slice(0, chave.lastIndexOf('|')),
      dia: chave.slice(chave.lastIndexOf('|') + 1),
      codigo,
    }))
  );
