/**
 * A escala do mês no papel e na planilha (Elias, 21/12/2026). Dados INVENTADOS.
 */
import { test, expect } from 'bun:test';
import { registrarEscala } from './escalaVigente';
import { montarEscalaDoMes } from './escalaDoMes';
import { documentoDaEscalaDoMes, linhasDaEscalaEmCsv } from './documentoDaEscala';

const pessoa = (id: string, nome: string, loja: string) =>
  ({ id, nome, login: id, cargo: 'Balconista', setor: 'Balcão', loja, nivel: 1, ativo: true }) as any;
const HORARIO = { entrada: '08:00', saida: '18:00', intervaloSaida: '11:00', intervaloRetorno: '12:36' };

const montar = () => {
  registrarEscala(
    [
      { colaboradorId: 'a', fazRodizio: true, horario: HORARIO },
      { colaboradorId: 'b', fazRodizio: true, horario: HORARIO },
    ],
    [
      { colaboradorId: 'a', dia: '2027-01-09', codigo: 'trabalha' },
      { colaboradorId: 'b', dia: '2027-01-09', codigo: 'folga' },
    ]
  );
  return montarEscalaDoMes(
    [pessoa('a', 'Ana <b>Teste</b>', 'Pirassununga'), pessoa('b', 'Bruno', 'Porto Ferreira')],
    2027,
    0,
    () => undefined
  );
};

test('uma folha por loja, com o sábado trabalhado e o nome escapado', () => {
  const html = documentoDaEscalaDoMes(montar(), 'Janeiro de 2027');
  expect(html.match(/class="folha"/g)?.length).toBe(2);
  expect(html).toContain('Pirassununga');
  expect(html).toContain('Porto Ferreira');
  expect(html).toContain('m-sabado');
  expect(html).not.toContain('<b>Teste</b>');
  expect(html).toContain('Ana &lt;b&gt;Teste&lt;/b&gt;');
});

test('a planilha tem uma linha por pessoa e o nome de cada dia', () => {
  const linhas = linhasDaEscalaEmCsv(montar());
  expect(linhas).toHaveLength(3);
  const ana = linhas.find((l) => l.includes('Pirassununga'))!;
  expect(ana).toContain('Sábado trabalhado');
  expect(ana.split(';').length).toBe(linhas[0].split(';').length);
});
