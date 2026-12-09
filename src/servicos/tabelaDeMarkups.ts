/**
 * A TABELA DE MARKUPS DE COMPRAS VIRA OS FATORES POR MARCA (Elias, 09/12/2026).
 *
 * Compras manda a planilha uma vez por semana ("Tabela de Markups - Compras
 * (dd-mm-aaaa).xlsx"). Ela tem o markup por linha, subgrupo, marca e cinco
 * faixas de custo; o Cotador usa UM fator por marca (margens_por_marca). A
 * conta é a da primeira carga (19/11/2026):
 *
 *   · o fator da marca é a média das células dela, cada linha da planilha
 *     pesando o número de peças daquele subgrupo;
 *   · LUBRIFICANTES ficam de fora ("markup de sempre", aba Leia) — óleo,
 *     lubrificante e bateria seguem com o fator que já têm;
 *   · o (PADRÃO), para marca sem cadastro, sai da aba "Marca nova", cada
 *     subgrupo pesando as peças dele na aba Markups;
 *   · a marca que a lista separa por tipo de peça (ISAPA pistão, sapata…) só
 *     muda pelas REGRAS_POR_TIPO; sem regra, fica como está.
 *
 * O nome da planilha acha a marca da lista como o banco acha a do B2B
 * (fatores_da_marca): pelo nome sem acento nem pontuação, ou pelo apelido.
 * Nome que não acha vira marca nova.
 *
 * A planilha vence: o fator ajustado na tela é sobrescrito, e a prévia avisa
 * quais eram (Elias, 09/12/2026). Quem grava é o banco
 * (atualizar_margens_pela_planilha); aqui só se lê a planilha e se monta a
 * prévia.
 */
import { MARCA_PADRAO, FATOR_MINIMO, FATOR_MAXIMO, type FatorDaMarca, type Apelido } from './margens';

export interface LinhaDeMarkup {
  linha: string;
  subgrupo: string;
  marca: string;
  /** Os markups das faixas preenchidas (a célula vazia não conta). */
  markups: number[];
  pecas: number;
}

export interface LinhaDeMarcaNova {
  linha: string;
  subgrupo: string;
  markups: number[];
}

export interface TabelaDeMarkups {
  markups: LinhaDeMarkup[];
  marcaNova: LinhaDeMarcaNova[];
}

/** Uma linha do que vai ser gravado, com o fator de antes para a prévia. */
export interface FatorDaPlanilha {
  marca: string;
  variante: string;
  /** Nulo: a marca não está na lista e entra agora. */
  antes: number | null;
  depois: number;
  /** De onde veio: o nome (ou os nomes) da planilha. */
  daPlanilha: string;
  pecas: number;
  /** O fator de antes foi digitado na tela — a planilha vai sobrescrever. */
  ajustadoNaTela: boolean;
}

export interface PreviaDaTabela {
  fatores: FatorDaPlanilha[];
  /** Linhas da lista que a planilha não toca. */
  ficam: FatorDaMarca[];
  /** O que a planilha trouxe e não entra, e por quê. */
  avisos: string[];
}

/** As linhas da planilha que não entram na conta ("markup de sempre", aba Leia). */
export const LINHAS_FORA = ['LUBRIFICANTES'];

/**
 * A MARCA QUE A LISTA SEPARA POR TIPO DE PEÇA, e de onde cada tipo sai na
 * planilha. Sem `subgrupos`, vale a marca inteira da planilha.
 */
export const REGRAS_POR_TIPO: { marca: string; variante: string; daPlanilha: string; subgrupos?: string[] }[] = [
  { marca: 'ISAPA', variante: 'PISTÃO', daPlanilha: 'ISAPA', subgrupos: ['PISTOES E ANEIS'] },
  { marca: 'ISAPA', variante: 'MOLAS', daPlanilha: 'ISAPA', subgrupos: ['MOLA'] },
  { marca: 'ISAPA', variante: 'SAPATA', daPlanilha: 'ISAPA', subgrupos: ['TAMBOR E LONA'] },
  { marca: 'ISAPA', variante: 'MECANISMOS', daPlanilha: 'ISAPA', subgrupos: ['MECANISMO / CAIXA'] },
  { marca: 'MAGNETI MARELLI', variante: 'CARBURADORES', daPlanilha: 'MAHLE MAGNETI MARELLI - CARBURADORES' },
  { marca: 'MAGNETI MARELLI', variante: 'RADIADORES', daPlanilha: 'MAGNETI MARELLI - RADIADORES' },
  // A lista tem SABO JUNTAS e SABO RETENTORES; a planilha, SABO com o subgrupo dos dois
  { marca: 'SABO JUNTAS', variante: '', daPlanilha: 'SABO', subgrupos: ['JUNTAS E RETENTORES'] },
  { marca: 'SABO RETENTORES', variante: '', daPlanilha: 'SABO', subgrupos: ['JUNTAS E RETENTORES'] },
];

/**
 * A marca sem acento, espaço nem pontuação: "Mann-filter" e "MANN FILTER"
 * são a mesma. É o `normalizar_marca()` do banco (cotador-precificacao.sql),
 * repetido aqui DE PROPÓSITO para a prévia achar a marca sem ir ao banco;
 * tabelaDeMarkupsNoBanco.test.ts confere os dois lado a lado. Mudou um,
 * mude o outro.
 */
const DE = 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ';
const PARA = 'AAAAAEEEEIIIIOOOOOUUUUC';
export const normalizarMarca = (marca: string): string =>
  [...(marca ?? '').toUpperCase()]
    .map((ch) => {
      const i = DE.indexOf(ch);
      return i >= 0 ? PARA[i] : ch;
    })
    .join('')
    .replace(/[^A-Z0-9]/g, '');

const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());

/** O cabeçalho comparado sem acento, espaço nem maiúscula: "Peças" = "pecas". */
const rotulo = (v: unknown): string => normalizarMarca(texto(v));

const CABECALHO_MARKUPS = ['Linha', 'Subgrupo', 'Marca', '(5 faixas de custo)', 'Peças'];
const CABECALHO_MARCA_NOVA = ['Linha', 'Subgrupo', '(5 faixas de custo)'];

const conferirCabecalho = (aba: string, cab: unknown[], antes: string[], depois: string[], esperado: string[]) => {
  const n = antes.length + 5 + depois.length;
  const ok =
    antes.every((r, i) => rotulo(cab[i]) === rotulo(r)) &&
    depois.every((r, i) => rotulo(cab[antes.length + 5 + i]) === rotulo(r)) &&
    cab.slice(n).every((c) => texto(c) === '');
  if (!ok) {
    throw new Error(
      `A aba "${aba}" mudou de formato. As colunas esperadas são: ${esperado.join(', ')}. ` +
        `Vieram: ${cab.map(texto).filter(Boolean).join(', ')}.`
    );
  }
};

/** O markup de uma célula: 2,07 ou "2,07"; vazio → null; fora de 1 a 5 → erro com o lugar. */
const lerMarkup = (v: unknown, onde: string): number | null => {
  if (v === null || v === undefined || texto(v) === '') return null;
  const n = typeof v === 'number' ? v : Number(texto(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < FATOR_MINIMO || n > FATOR_MAXIMO) {
    throw new Error(`${onde}: o markup "${texto(v)}" não é um fator de 1,00 a 5,00.`);
  }
  return n;
};

/**
 * Lê as abas da planilha (cada aba como lista de linhas, a primeira é o
 * cabeçalho). Planilha fora do formato para aqui, com a mensagem do que
 * mudou — melhor não gravar nada do que gravar fator errado.
 */
export const lerTabelaDeMarkups = (abas: Record<string, unknown[][]>): TabelaDeMarkups => {
  const aba = (nome: string) => {
    const achada = Object.keys(abas).find((k) => rotulo(k) === rotulo(nome));
    if (!achada) throw new Error(`A planilha não tem a aba "${nome}". Confira se é a Tabela de Markups de Compras.`);
    return abas[achada];
  };

  // As duas abas antes de qualquer conta: a falta de uma é o primeiro aviso
  const abaMarkups = aba('Markups');
  const abaMarcaNova = aba('Marca nova');

  const [cabM = [], ...linhasM] = abaMarkups;
  conferirCabecalho('Markups', cabM, ['Linha', 'Subgrupo', 'Marca'], ['Peças'], CABECALHO_MARKUPS);
  const markups: LinhaDeMarkup[] = [];
  linhasM.forEach((r, i) => {
    const marca = texto(r[2]);
    if (!marca) return;
    const onde = `Aba Markups, linha ${i + 2} (${marca})`;
    const valores = r.slice(3, 8).map((v) => lerMarkup(v, onde)).filter((v): v is number => v !== null);
    if (valores.length === 0) return;
    const pecas = Math.trunc(Number(r[8]) || 0);
    markups.push({ linha: texto(r[0]), subgrupo: texto(r[1]), marca, markups: valores, pecas: pecas > 0 ? pecas : 1 });
  });
  if (markups.length === 0) throw new Error('A aba "Markups" não tem nenhum markup preenchido.');

  const [cabN = [], ...linhasN] = abaMarcaNova;
  conferirCabecalho('Marca nova', cabN, ['Linha', 'Subgrupo'], [], CABECALHO_MARCA_NOVA);
  const marcaNova: LinhaDeMarcaNova[] = [];
  linhasN.forEach((r, i) => {
    const onde = `Aba Marca nova, linha ${i + 2}`;
    const valores = r.slice(2, 7).map((v) => lerMarkup(v, onde)).filter((v): v is number => v !== null);
    if (valores.length) marcaNova.push({ linha: texto(r[0]), subgrupo: texto(r[1]), markups: valores });
  });

  return { markups, marcaNova };
};

/**
 * As abas do .xlsx, cada uma como lista de linhas. A biblioteca só chega a
 * quem abre a planilha (o mesmo cuidado de planilhaFuncionarios.ts).
 */
export const abasDoArquivo = async (conteudo: ArrayBuffer): Promise<Record<string, unknown[][]>> => {
  const XLSX = await import('xlsx');
  const livro = XLSX.read(conteudo, { type: 'array' });
  return Object.fromEntries(
    livro.SheetNames.map((nome) => [nome, XLSX.utils.sheet_to_json<unknown[]>(livro.Sheets[nome], { header: 1, defval: null, raw: true })])
  );
};

/** 2,064999… → 2,06; 2,065 → 2,07 (o erro de vírgula do ponto flutuante não decide). */
const duasCasas = (n: number): number => Math.round((n + 1e-9) * 100) / 100;

/** A média das células, cada linha pesando as peças dela. */
const mediaPonderada = (linhas: { markups: number[]; pecas: number }[]) => {
  let soma = 0;
  let pecas = 0;
  for (const l of linhas) {
    soma += (l.markups.reduce((a, b) => a + b, 0) / l.markups.length) * l.pecas;
    pecas += l.pecas;
  }
  return { fator: duasCasas(soma / pecas), pecas };
};

const chaveDoFator = (marca: string, variante: string) => `${marca}\u0000${variante}`;

/**
 * A PRÉVIA: o que a planilha grava, marca por marca, com o fator de antes.
 * `lista` e `apelidos` são os do banco agora.
 */
export const previaDaTabela = (tabela: TabelaDeMarkups, lista: FatorDaMarca[], apelidos: Apelido[]): PreviaDaTabela => {
  const fora = new Set(LINHAS_FORA.map(normalizarMarca));
  const linhas = tabela.markups.filter((l) => !fora.has(normalizarMarca(l.linha)));
  const avisos: string[] = [];

  const naLista = new Map(lista.map((f) => [chaveDoFator(f.marca, f.variante), f]));
  const marcasDaLista = new Map<string, string>();
  for (const f of lista) {
    if (f.marca !== MARCA_PADRAO && !marcasDaLista.has(normalizarMarca(f.marca))) marcasDaLista.set(normalizarMarca(f.marca), f.marca);
  }
  const existe = new Set(lista.map((f) => f.marca));
  const comTipos = new Set(lista.filter((f) => f.variante !== '').map((f) => f.marca));
  const peloApelido = new Map(apelidos.filter((a) => existe.has(a.marca)).map((a) => [a.apelido, a.marca]));

  const fatores: FatorDaPlanilha[] = [];
  const somar = (marca: string, variante: string, origem: { markups: number[]; pecas: number }[], daPlanilha: string) => {
    const { fator, pecas } = mediaPonderada(origem);
    const atual = naLista.get(chaveDoFator(marca, variante));
    fatores.push({
      marca,
      variante,
      antes: atual ? atual.fator : null,
      depois: fator,
      daPlanilha,
      pecas,
      ajustadoNaTela: atual?.origem === 'tela',
    });
  };

  // 1. As marcas por tipo de peça, pelas regras
  const usadasPorTipo = new Set(REGRAS_POR_TIPO.map((r) => normalizarMarca(r.daPlanilha)));
  for (const r of REGRAS_POR_TIPO) {
    const subgrupos = r.subgrupos && new Set(r.subgrupos.map(normalizarMarca));
    const origem = linhas.filter(
      (l) => normalizarMarca(l.marca) === normalizarMarca(r.daPlanilha) && (!subgrupos || subgrupos.has(normalizarMarca(l.subgrupo)))
    );
    const nome = `${r.marca}${r.variante ? ` (${r.variante})` : ''}`;
    if (origem.length === 0) {
      avisos.push(`${nome}: a planilha não tem ${r.daPlanilha}${r.subgrupos ? ` em ${r.subgrupos.join(', ')}` : ''}; fica como está.`);
      continue;
    }
    somar(r.marca, r.variante, origem, `${r.daPlanilha}${r.subgrupos ? ` / ${r.subgrupos.join(', ')}` : ''}`);
  }

  // 2. As demais: o nome da planilha acha a marca da lista, ou vira marca nova
  const grupos = new Map<string, { linhas: LinhaDeMarkup[]; nomes: Set<string> }>();
  const semRegra = new Set<string>();
  for (const l of linhas) {
    const chave = normalizarMarca(l.marca);
    if (usadasPorTipo.has(chave)) continue;
    const destino = marcasDaLista.get(chave) ?? peloApelido.get(chave) ?? l.marca.toUpperCase();
    if (comTipos.has(destino)) {
      semRegra.add(`${l.marca}: a lista separa ${destino} por tipo de peça e não há regra para ela; fica como está.`);
      continue;
    }
    const g = grupos.get(destino) ?? { linhas: [], nomes: new Set<string>() };
    g.linhas.push(l);
    g.nomes.add(l.marca);
    grupos.set(destino, g);
  }
  avisos.push(...semRegra);
  for (const [destino, g] of [...grupos].sort(([a], [b]) => a.localeCompare(b))) {
    somar(destino, '', g.linhas, [...g.nomes].sort().join(' + '));
  }

  // 3. O padrão: a aba Marca nova, cada subgrupo pesando as peças dele
  const pecasDoSubgrupo = new Map<string, number>();
  for (const l of linhas) {
    const k = `${normalizarMarca(l.linha)}|${normalizarMarca(l.subgrupo)}`;
    pecasDoSubgrupo.set(k, (pecasDoSubgrupo.get(k) ?? 0) + l.pecas);
  }
  const marcaNova = tabela.marcaNova
    .filter((l) => !fora.has(normalizarMarca(l.linha)))
    .map((l) => ({ markups: l.markups, pecas: pecasDoSubgrupo.get(`${normalizarMarca(l.linha)}|${normalizarMarca(l.subgrupo)}`) ?? 1 }));
  if (marcaNova.length) somar(MARCA_PADRAO, '', marcaNova, 'aba Marca nova');
  else avisos.push('A aba "Marca nova" está vazia: o fator padrão fica como está.');

  const tocados = new Set(fatores.map((f) => chaveDoFator(f.marca, f.variante)));
  const ficam = lista.filter((f) => !tocados.has(chaveDoFator(f.marca, f.variante)));
  return { fatores, ficam, avisos };
};

/** O resumo da prévia, para os cartões. */
export const resumoDaPrevia = (p: PreviaDaTabela) => ({
  sobem: p.fatores.filter((f) => f.antes !== null && f.depois > f.antes).length,
  descem: p.fatores.filter((f) => f.antes !== null && f.depois < f.antes).length,
  iguais: p.fatores.filter((f) => f.antes === f.depois).length,
  novas: p.fatores.filter((f) => f.antes === null).length,
  ajustadasNaTela: p.fatores.filter((f) => f.ajustadoNaTela && f.antes !== f.depois).length,
});
