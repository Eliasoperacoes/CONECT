import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { linhasDosSaldos, nomeDaPlanilhaDeSaldos, COLUNAS_DOS_SALDOS } from './planilhaDeSaldos';

const pessoa = (nome: string, loja: string, saldoAcumuladoMinutos: number) => ({
  colaborador: { nome, loja },
  saldoAcumuladoMinutos,
});

describe('planilha de saldos do banco de horas', () => {
  test('uma linha por pessoa, com nome completo, filial e o saldo com sinal', () => {
    const linhas = linhasDosSaldos([
      pessoa('Antônio Carlos Ferreira', 'Pirassununga', 130),
      pessoa('João Pedro Santos', 'Leme', -45),
      pessoa('Ana Lúcia Souza', 'Leme', 0),
    ]);
    expect(linhas).toEqual([
      { 'Nome completo': 'Ana Lúcia Souza', Filial: 'Leme', 'Saldo de horas (total)': '0h00' },
      { 'Nome completo': 'João Pedro Santos', Filial: 'Leme', 'Saldo de horas (total)': '-0h45' },
      { 'Nome completo': 'Antônio Carlos Ferreira', Filial: 'Pirassununga', 'Saldo de horas (total)': '+2h10' },
    ]);
  });

  test('as colunas são as pedidas, nesta ordem', () => {
    expect([...COLUNAS_DOS_SALDOS]).toEqual(['Nome completo', 'Filial', 'Saldo de horas (total)']);
    expect(Object.keys(linhasDosSaldos([pessoa('A', 'Leme', 60)])[0])).toEqual([...COLUNAS_DOS_SALDOS]);
  });

  test('saldo acima de 24h não vira dias', () => {
    expect(linhasDosSaldos([pessoa('A', 'Leme', 30 * 60 + 5)])[0]['Saldo de horas (total)']).toBe('+30h05');
  });

  test('o nome do arquivo leva a data do dia', () => {
    expect(nomeDaPlanilhaDeSaldos('2026-12-10')).toBe('Saldos de horas - 10-12-2026.xlsx');
  });

  test('a tela exporta o saldo que ela mesma mostra, sem refazer a conta', () => {
    // O saldo vem pronto do resumo (obterSaldoAcumulado); uma segunda conta
    // aqui divergiria da tela no primeiro ajuste de regra
    const fonte = readFileSync(new URL('./planilhaDeSaldos.ts', import.meta.url), 'utf8');
    expect(fonte).not.toMatch(/estado\s*===\s*'aprovado'|minutosComSinal|lerAjustes/);
    const tela = readFileSync(new URL('../componentes/BancoDeHoras.tsx', import.meta.url), 'utf8');
    expect(tela).toMatch(/exportarSaldos\(\s*resumos\b/);
  });
});
