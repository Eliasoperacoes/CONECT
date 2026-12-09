/**
 * A TABELA DE MARKUPS DE COMPRAS VIRA OS FATORES POR MARCA (tabelaDeMarkups.ts).
 *
 * Planilhas pequenas, montadas à mão, com a conta de cada fator escrita ao
 * lado. A planilha de verdade (846 linhas) foi conferida contra a carga de
 * 19/11: os mesmos 215 fatores, 56 que ficam e o padrão 2,07.
 */
import { test, expect } from 'bun:test';
import { lerTabelaDeMarkups, previaDaTabela, resumoDaPrevia, normalizarMarca, type TabelaDeMarkups } from './tabelaDeMarkups';
import type { FatorDaMarca } from './margens';

const CAB_MARKUPS = ['Linha', 'Subgrupo', 'Marca', 'até R$ 15', 'R$ 15 a 40', 'R$ 40 a 100', 'R$ 100 a 250', 'acima de R$ 250', 'Peças'];
const CAB_MARCA_NOVA = ['Linha', 'Subgrupo', 'até R$ 15', 'R$ 15 a 40', 'R$ 40 a 100', 'R$ 100 a 250', 'acima de R$ 250'];

const planilha = (markups: unknown[][], marcaNova: unknown[][] = [['FREIO', 'PASTILHA', 2, 2, 2, null, null]]) => ({
  Markups: [CAB_MARKUPS, ...markups],
  'Marca nova': [CAB_MARCA_NOVA, ...marcaNova],
  Leia: [['Leia'], ['Lubrificantes: markup de sempre']],
});

const fator = (marca: string, variante: string, f: number, origem: FatorDaMarca['origem'] = null): FatorDaMarca => ({
  marca,
  variante,
  fator: f,
  atualizado_em: '',
  origem,
});

const LISTA: FatorDaMarca[] = [
  fator('(PADRÃO)', '', 2.07),
  fator('BOSCH', '', 1.95),
  fator('MANN FILTER', '', 1.8),
  fator('METAL LEVE', '', 1.9, 'tela'),
  fator('ISAPA', 'PISTÃO', 2.1),
  fator('ISAPA', 'MOLAS', 2.0),
  fator('GRAZZIMETAL', 'BANDEJA', 1.8),
  fator('LUBRAX', '', 1.6),
];
const APELIDOS = [{ apelido: 'MAHLEMETALLEVE', marca: 'METAL LEVE' }];

const doFator = (t: TabelaDeMarkups, marca: string, variante = '') =>
  previaDaTabela(t, LISTA, APELIDOS).fatores.find((f) => f.marca === marca && f.variante === variante);

test('o fator da marca é a média das células, cada linha pesando as peças dela', () => {
  const t = lerTabelaDeMarkups(
    planilha([
      // (2,00 + 2,20) / 2 = 2,10 com 10 peças; 1,80 com 30 peças
      ['FREIO', 'PASTILHA', 'BOSCH', 2.0, 2.2, null, null, null, 10],
      ['FILTRO', 'FILTRO AR', 'BOSCH', null, null, 1.8, null, null, 30],
    ])
  );
  // (2,10 × 10 + 1,80 × 30) / 40 = 1,875 → 1,88 (empate exato sobe, como o round do Postgres)
  expect(doFator(t, 'BOSCH')).toMatchObject({ antes: 1.95, depois: 1.88, pecas: 40, daPlanilha: 'BOSCH' });
});

test('empate na terceira casa sobe, mesmo quando o ponto flutuante dá 1,88499…', () => {
  // (1,88 + 1,89) / 2 = 1,885 exato; no computador, 1,8849999999999998. Foi o
  // que deixou CAUPLAS, FORTEC e RM 0,01 abaixo na carga de 19/11.
  const t = lerTabelaDeMarkups(planilha([['FREIO', 'PASTILHA', 'BOSCH', 1.88, 1.89, null, null, null, 1]]));
  expect(doFator(t, 'BOSCH')?.depois).toBe(1.89);
});

test('o nome da planilha acha a marca da lista: sem acento nem pontuação, ou pelo apelido; senão é nova', () => {
  const t = lerTabelaDeMarkups(
    planilha([
      ['FILTRO', 'FILTRO OLEO', 'Mann-Filter', 1.7, null, null, null, null, 5],
      ['MOTOR', 'PISTAO', 'MAHLE METAL LEVE', 2.3, null, null, null, null, 5],
      ['MOTOR', 'JUNTA', 'Sabó Nova', 2.4, null, null, null, null, 5],
    ])
  );
  const p = previaDaTabela(t, LISTA, APELIDOS);
  expect(p.fatores.find((f) => f.marca === 'MANN FILTER')).toMatchObject({ antes: 1.8, depois: 1.7, daPlanilha: 'Mann-Filter' });
  expect(p.fatores.find((f) => f.marca === 'METAL LEVE')).toMatchObject({ antes: 1.9, depois: 2.3 });
  expect(p.fatores.find((f) => f.marca === 'SABÓ NOVA')).toMatchObject({ antes: null, depois: 2.4 });
  // Duas linhas da planilha que dão na mesma marca viram um fator só
  expect(p.fatores.filter((f) => f.marca === 'METAL LEVE')).toHaveLength(1);
});

test('lubrificantes ficam de fora: o fator de sempre continua', () => {
  const t = lerTabelaDeMarkups(
    planilha([
      ['LUBRIFICANTES', 'OLEO MOTOR', 'LUBRAX', 1.3, 1.3, null, null, null, 50],
      ['FREIO', 'PASTILHA', 'BOSCH', 2.0, null, null, null, null, 1],
    ])
  );
  const p = previaDaTabela(t, LISTA, APELIDOS);
  expect(p.fatores.find((f) => f.marca === 'LUBRAX')).toBeUndefined();
  expect(p.ficam.map((f) => f.marca)).toContain('LUBRAX');
});

test('marca por tipo de peça: só pela regra, cada tipo do seu subgrupo; sem regra, fica e avisa', () => {
  const t = lerTabelaDeMarkups(
    planilha([
      ['MOTOR', 'PISTOES E ANEIS', 'ISAPA', 2.5, null, null, null, null, 10],
      ['SUSPENSAO', 'MOLA', 'ISAPA', 1.9, null, null, null, null, 10],
      ['FREIO', 'OUTRO', 'ISAPA', 4.0, null, null, null, null, 10],
      ['ESCAPE', 'CANO', 'GRAZZIMETAL', 2.2, null, null, null, null, 10],
    ])
  );
  const p = previaDaTabela(t, LISTA, APELIDOS);
  expect(doFator(t, 'ISAPA', 'PISTÃO')).toMatchObject({ antes: 2.1, depois: 2.5 });
  expect(doFator(t, 'ISAPA', 'MOLAS')).toMatchObject({ antes: 2.0, depois: 1.9 });
  // O subgrupo sem regra (FREIO / OUTRO) não cria uma ISAPA sem tipo
  expect(p.fatores.find((f) => f.marca === 'ISAPA' && f.variante === '')).toBeUndefined();
  expect(p.fatores.find((f) => f.marca === 'GRAZZIMETAL')).toBeUndefined();
  expect(p.avisos.some((a) => a.includes('GRAZZIMETAL') && a.includes('tipo de peça'))).toBe(true);
  // Tipo cuja linha sumiu da planilha: avisa e fica
  expect(p.avisos.some((a) => a.startsWith('ISAPA (SAPATA)'))).toBe(true);
});

test('o padrão sai da aba Marca nova, cada subgrupo pesando as peças dele na aba Markups', () => {
  const t = lerTabelaDeMarkups(
    planilha(
      [
        ['FREIO', 'PASTILHA', 'BOSCH', 2.0, null, null, null, null, 30],
        ['FILTRO', 'FILTRO AR', 'BOSCH', 2.0, null, null, null, null, 10],
      ],
      [
        ['FREIO', 'PASTILHA', 2.0, 2.2, null, null, null], // média 2,10, pesa 30
        ['FILTRO', 'FILTRO AR', 1.8, null, null, null, null], // pesa 10
        ['LUBRIFICANTES', 'OLEO', 1.2, null, null, null, null], // fora
      ]
    )
  );
  // (2,10 × 30 + 1,80 × 10) / 40 = 2,025 → 2,03
  expect(doFator(t, '(PADRÃO)')).toMatchObject({ antes: 2.07, depois: 2.03, pecas: 40 });
});

test('a planilha vence o ajuste da tela, e a prévia conta quais eram', () => {
  const t = lerTabelaDeMarkups(planilha([['MOTOR', 'PISTAO', 'METAL LEVE', 2.3, null, null, null, null, 5]]));
  const p = previaDaTabela(t, LISTA, APELIDOS);
  expect(p.fatores.find((f) => f.marca === 'METAL LEVE')).toMatchObject({ antes: 1.9, depois: 2.3, ajustadoNaTela: true });
  expect(resumoDaPrevia(p)).toMatchObject({ sobem: 1, ajustadasNaTela: 1 });
  // O que a planilha não toca fica, com o fator de hoje
  expect(p.ficam.map((f) => f.marca)).toEqual(expect.arrayContaining(['BOSCH', 'LUBRAX', 'GRAZZIMETAL']));
});

test('o resumo: sobem, descem, iguais e novas', () => {
  const t = lerTabelaDeMarkups(
    planilha([
      ['FREIO', 'PASTILHA', 'BOSCH', 1.95, null, null, null, null, 1],
      ['FILTRO', 'FILTRO OLEO', 'MANN FILTER', 1.5, null, null, null, null, 1],
      ['MOTOR', 'JUNTA', 'NOVA', 2.0, null, null, null, null, 1],
    ])
  );
  // BOSCH igual, MANN desce, NOVA é nova, (PADRÃO) 2,07 → 2,00 desce
  expect(resumoDaPrevia(previaDaTabela(t, LISTA, APELIDOS))).toEqual({ sobem: 0, descem: 2, iguais: 1, novas: 1, ajustadasNaTela: 0 });
});

test('a leitura: número em texto com vírgula, célula vazia, peças vazias contam 1', () => {
  const t = lerTabelaDeMarkups(planilha([['FREIO', 'PASTILHA', ' BOSCH ', '2,10', '', null, null, null, null]]));
  expect(t.markups).toEqual([{ linha: 'FREIO', subgrupo: 'PASTILHA', marca: 'BOSCH', markups: [2.1], pecas: 1 }]);
});

test('planilha fora do formato para antes de gravar, dizendo o que mudou', () => {
  const { Leia: _leia, ...semMarcaNova } = planilha([]);
  expect(() => lerTabelaDeMarkups({ Markups: semMarcaNova.Markups })).toThrow('não tem a aba "Marca nova"');
  expect(() => lerTabelaDeMarkups({ ...planilha([]), Markups: [['Linha', 'Marca', 'Subgrupo'], ['A', 'B', 'C']] })).toThrow(
    'A aba "Markups" mudou de formato'
  );
  // Markup em porcentagem (107) não é fator: aponta a linha
  expect(() => lerTabelaDeMarkups(planilha([['FREIO', 'PASTILHA', 'BOSCH', 107, null, null, null, null, 1]]))).toThrow(
    'Aba Markups, linha 2 (BOSCH)'
  );
  expect(() => lerTabelaDeMarkups(planilha([['FREIO', 'PASTILHA', 'BOSCH', null, null, null, null, null, 1]]))).toThrow(
    'nenhum markup'
  );
});

test('a marca normalizada: sem acento, espaço nem pontuação', () => {
  expect(['Mann-filter', 'MANN FILTER', 'Sabó', 'Cofap Ânel', 'vbl/rm 2m'].map(normalizarMarca)).toEqual([
    'MANNFILTER',
    'MANNFILTER',
    'SABO',
    'COFAPANEL',
    'VBLRM2M',
  ]);
});
