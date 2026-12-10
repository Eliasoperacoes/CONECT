/**
 * OS SALDOS DO BANCO DE HORAS EM EXCEL (Elias, 10/12/2026).
 *
 * Uma linha por colaborador: nome completo, filial e o saldo TOTAL — o
 * mesmo número da coluna "Banco de horas" da tela, que vem de
 * `obterSaldoAcumulado` (só o aprovado). A conta não mora aqui: a planilha
 * recebe o saldo pronto, para não virar uma segunda regra de saldo.
 */
import { formatarSaldo } from './ponto';

export interface SaldoDeColaborador {
  colaborador: { nome: string; loja: string };
  saldoAcumuladoMinutos: number;
}

export const COLUNAS_DOS_SALDOS = ['Nome completo', 'Filial', 'Saldo de horas (total)'] as const;

/** As linhas da planilha, por filial e nome. */
export const linhasDosSaldos = (lista: SaldoDeColaborador[]): Record<(typeof COLUNAS_DOS_SALDOS)[number], string>[] =>
  lista
    .slice()
    .sort(
      (a, b) =>
        a.colaborador.loja.localeCompare(b.colaborador.loja, 'pt-BR') ||
        a.colaborador.nome.localeCompare(b.colaborador.nome, 'pt-BR')
    )
    .map((r) => ({
      'Nome completo': r.colaborador.nome,
      Filial: r.colaborador.loja,
      'Saldo de horas (total)': formatarSaldo(r.saldoAcumuladoMinutos),
    }));

/** "Saldos de horas - 10-12-2026.xlsx" (a data é a do dia, aaaa-mm-dd). */
export const nomeDaPlanilhaDeSaldos = (hoje: string): string => {
  const [a, m, d] = hoje.split('-');
  return `Saldos de horas - ${d}-${m}-${a}.xlsx`;
};

/** Baixa a planilha. A biblioteca só chega a quem exporta (planilhaFuncionarios.ts). */
export const exportarSaldos = async (lista: SaldoDeColaborador[], hoje: string): Promise<void> => {
  const XLSX = await import('xlsx');
  const livro = XLSX.utils.book_new();
  const folha = XLSX.utils.json_to_sheet(linhasDosSaldos(lista), { header: [...COLUNAS_DOS_SALDOS] });
  folha['!cols'] = [{ wch: 40 }, { wch: 18 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(livro, folha, 'Saldos');
  XLSX.writeFile(livro, nomeDaPlanilhaDeSaldos(hoje));
};
