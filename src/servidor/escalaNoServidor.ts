/**
 * A ESCALA IMPORTADA NAS FUNÇÕES DE SERVIDOR (21/12/2026).
 *
 * A apuração (`apurar-ponto`) e o aviso de quem não bateu
 * (`lembrar-pendencias`) perguntam a `turnoDe` e à apuração o horário e o
 * previsto do dia — e as duas consultam a escala vigente. Sem carregá-la
 * aqui, o servidor apuraria pela ficha e avisaria "não bateu" a quem está de
 * folga pela escala.
 *
 * Opcional: antes de `escala-importada.sql` as tabelas não existem, a leitura
 * volta vazia e tudo segue pela ficha, como antes.
 */
import { registrarEscala } from '../servicos/escalaVigente';
import { segundaDaSemana } from '../servicos/escala';
import { paraDiaDaEscala, paraPessoaNaEscala, type LinhaEscalaDia, type LinhaEscalaPessoa } from '../servicos/linhasDoBanco';

type Ler = <T>(caminho: string, opcional?: boolean) => Promise<T[]>;

/** O domingo da semana do dia (a semana vai de segunda a domingo). */
export const domingoDaSemana = (dia: string): string => {
  const [a, m, d] = segundaDaSemana(dia).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + 6)).toISOString().slice(0, 10);
};

/**
 * Carrega a escala dos dias de `desde` a `ate`, ampliados para semanas
 * inteiras: o dia de 9h e o abono dependem do sábado da semana.
 */
export const carregarEscala = async (ler: Ler, desde: string, ate: string): Promise<{ pessoas: number; dias: number }> => {
  const [pessoas, dias] = await Promise.all([
    ler<LinhaEscalaPessoa>('escala_pessoas?select=colaborador_id,faz_rodizio,entrada,saida,intervalo_saida,intervalo_retorno&order=colaborador_id', true),
    ler<LinhaEscalaDia>(
      `escala_dias?select=colaborador_id,dia,codigo&dia=gte.${segundaDaSemana(desde)}&dia=lte.${domingoDaSemana(ate)}&order=colaborador_id,dia`,
      true
    ),
  ]);
  registrarEscala(pessoas.map(paraPessoaNaEscala), dias.map(paraDiaDaEscala));
  return { pessoas: pessoas.length, dias: dias.length };
};
