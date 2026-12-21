/**
 * GERAR O MÊS DA ESCALA a partir do que já está nela (Elias, 21/12/2026).
 *
 * A planilha da Dani NÃO segue um ciclo fixo: cada pessoa faz o sábado numa
 * sequência própria. O que se mantém é o TAMANHO da turma — cerca de 12 por
 * sábado em Pirassununga e 6 em Porto Ferreira — e a folga da semana com
 * sábado, quase sempre no mesmo dia da semana para cada pessoa. É isso que o
 * gerador repete:
 *
 *   - a turma de cada sábado tem, por loja e setor, o mesmo tamanho das
 *     últimas semanas (a loja não fica sem caixa nem sem motoboy);
 *   - entra primeiro quem está há mais tempo sem fazer sábado ("quem fez o
 *     sábado descansa, a turma seguinte entra"); no empate, quem fez menos;
 *   - quem faz o sábado folga um dia útil da mesma semana, no dia em que
 *     costuma folgar (segunda, se não houver histórico), fora de feriado;
 *   - quem está de férias na semana não entra na turma.
 *
 * É um RASCUNHO: quem monta revisa antes de salvar. Nunca toca dia que já
 * existe na escala, nem dia antes de `aPartirDe` (o passado não muda).
 *
 * Só regra pura: quem chama passa as pessoas, o histórico e o feriado.
 */
import type { Loja } from '../tipos';
import { diaDaSemana, segundaDaSemana, type CodigoDaEscala, type DiaDaEscala } from './escala';

export interface PessoaParaGerar {
  colaboradorId: string;
  loja: Loja;
  setor: string;
  fazRodizio: boolean;
}

export interface PedidoDeGeracao {
  pessoas: PessoaParaGerar[];
  /** Os dias que já estão na escala (o histórico e o que já existe no mês). */
  existentes: DiaDaEscala[];
  ano: number;
  /** 0 a 11 */
  mes: number;
  /** AAAA-MM-DD: o primeiro dia que pode ser gerado (hoje). */
  aPartirDe: string;
  /** Feriado de loja fechada: não recebe folga, e sábado de feriado não tem turma. */
  ehFeriado?: (dia: string, loja: Loja) => boolean;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const somarDias = (dia: string, n: number): string => {
  const [a, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};
const TRABALHA_NO_SABADO = new Set<CodigoDaEscala>(['trabalha', 'meio_periodo']);
/** A chave interna é `id|dia`; o dia vem depois do ÚLTIMO separador, mesmo que o id tenha um. */
const diaDaChave = (chave: string): string => chave.slice(chave.lastIndexOf('|') + 1);

/** As segundas das semanas (segunda a sábado) que têm algum dia no mês. */
const semanasDoMes = (ano: number, mes: number): string[] => {
  const primeiro = `${ano}-${doisDigitos(mes + 1)}-01`;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).toISOString().slice(0, 10);
  const segundas: string[] = [];
  for (let s = segundaDaSemana(primeiro); s <= ultimo; s = somarDias(s, 7)) {
    // A semana cujo único dia no mês é o domingo não é semana de escala do mês
    if (somarDias(s, 5) >= primeiro) segundas.push(s);
  }
  return segundas;
};

/**
 * Quantos de cada setor costumam fazer o sábado: a média das últimas quatro
 * semanas com sábado na escala, arredondada. Sem histórico, ninguém — e a
 * tela diz isso, em vez de inventar uma turma.
 */
const tamanhoDaTurma = (pessoas: PessoaParaGerar[], porDia: Map<string, CodigoDaEscala>, antesDe: string): Map<string, number> => {
  const sabados = [...new Set([...porDia.keys()].map(diaDaChave).filter((d) => d < antesDe && diaDaSemana(d) === 6))]
    .sort()
    .slice(-4);
  const tamanho = new Map<string, number>();
  if (!sabados.length) return tamanho;
  const grupos = new Map<string, PessoaParaGerar[]>();
  for (const p of pessoas) grupos.set(`${p.loja}|${p.setor}`, [...(grupos.get(`${p.loja}|${p.setor}`) ?? []), p]);
  for (const [grupo, membros] of grupos) {
    const soma = sabados.reduce(
      (t, s) => t + membros.filter((p) => TRABALHA_NO_SABADO.has(porDia.get(`${p.colaboradorId}|${s}`)!)).length,
      0
    );
    tamanho.set(grupo, Math.round(soma / sabados.length));
  }
  return tamanho;
};

/** O dia útil (1 a 5) em que a pessoa costuma folgar na semana em que faz o sábado. */
const diaDeFolgaPreferido = (p: PessoaParaGerar, porDia: Map<string, CodigoDaEscala>, dias: string[]): number => {
  const conta = [0, 0, 0, 0, 0, 0];
  for (const dia of dias) {
    const semana = diaDaSemana(dia);
    if (semana < 1 || semana > 5 || porDia.get(`${p.colaboradorId}|${dia}`) !== 'folga') continue;
    const sabado = somarDias(segundaDaSemana(dia), 5);
    if (TRABALHA_NO_SABADO.has(porDia.get(`${p.colaboradorId}|${sabado}`)!)) conta[semana]++;
  }
  let melhor = 1;
  for (let s = 2; s <= 5; s++) if (conta[s] > conta[melhor]) melhor = s;
  return melhor;
};

export const proporMes = (pedido: PedidoDeGeracao): DiaDaEscala[] => {
  const { ano, mes, aPartirDe } = pedido;
  const ehFeriado = pedido.ehFeriado ?? (() => false);
  const rodizio = pedido.pessoas.filter((p) => p.fazRodizio);
  const porDia = new Map<string, CodigoDaEscala>(pedido.existentes.map((d) => [`${d.colaboradorId}|${d.dia}`, d.codigo]));
  const diasExistentes = [...new Set(pedido.existentes.map((d) => d.dia))];
  const semanas = semanasDoMes(ano, mes);
  if (!semanas.length || !rodizio.length) return [];

  const tamanho = tamanhoDaTurma(rodizio, porDia, semanas[0]);
  const preferido = new Map(rodizio.map((p) => [p.colaboradorId, diaDeFolgaPreferido(p, porDia, diasExistentes)]));

  // Quando cada um fez o último sábado, e quantos fez — atualizado a cada semana gerada
  const ultimoSabado = new Map<string, string>();
  const sabadosFeitos = new Map<string, number>();
  for (const [chave, codigo] of porDia) {
    const id = chave.slice(0, chave.lastIndexOf('|'));
    const dia = diaDaChave(chave);
    if (diaDaSemana(dia) !== 6 || !TRABALHA_NO_SABADO.has(codigo)) continue;
    if (dia > (ultimoSabado.get(id) ?? '')) ultimoSabado.set(id, dia);
    sabadosFeitos.set(id, (sabadosFeitos.get(id) ?? 0) + 1);
  }

  const novos: DiaDaEscala[] = [];
  const pode = (id: string, dia: string) => dia >= aPartirDe && !porDia.has(`${id}|${dia}`);
  const marcar = (id: string, dia: string, codigo: CodigoDaEscala) => {
    if (!pode(id, dia)) return;
    porDia.set(`${id}|${dia}`, codigo);
    novos.push({ colaboradorId: id, dia, codigo });
  };

  for (const segunda of semanas) {
    const dias = [0, 1, 2, 3, 4, 5].map((i) => somarDias(segunda, i));
    const sabado = dias[5];
    const deFerias = (p: PessoaParaGerar) => dias.some((d) => porDia.get(`${p.colaboradorId}|${d}`) === 'ferias');

    // A TURMA DO SÁBADO, por loja e setor
    const turma = new Set<string>();
    const grupos = new Map<string, PessoaParaGerar[]>();
    for (const p of rodizio) grupos.set(`${p.loja}|${p.setor}`, [...(grupos.get(`${p.loja}|${p.setor}`) ?? []), p]);
    for (const [grupo, membros] of grupos) {
      const loja = membros[0].loja;
      const jaDecididos = membros.filter((p) => porDia.has(`${p.colaboradorId}|${sabado}`));
      // Sábado já na escala (de outra planilha, ou montado à mão): a turma é a que está lá
      for (const p of jaDecididos) if (TRABALHA_NO_SABADO.has(porDia.get(`${p.colaboradorId}|${sabado}`)!)) turma.add(p.colaboradorId);
      if (ehFeriado(sabado, loja)) continue;
      const faltam = (tamanho.get(grupo) ?? 0) - jaDecididos.filter((p) => turma.has(p.colaboradorId)).length;
      const candidatos = membros
        .filter((p) => !jaDecididos.includes(p) && !deFerias(p) && pode(p.colaboradorId, sabado))
        .sort(
          (a, b) =>
            (ultimoSabado.get(a.colaboradorId) ?? '').localeCompare(ultimoSabado.get(b.colaboradorId) ?? '') ||
            (sabadosFeitos.get(a.colaboradorId) ?? 0) - (sabadosFeitos.get(b.colaboradorId) ?? 0) ||
            a.colaboradorId.localeCompare(b.colaboradorId)
        );
      for (const p of candidatos.slice(0, Math.max(0, faltam))) turma.add(p.colaboradorId);
    }

    for (const p of rodizio) {
      const id = p.colaboradorId;
      const naTurma = turma.has(id);
      // O sábado que já estava na escala já entrou na conta lá em cima
      const sabadoNovo = pode(id, sabado);
      marcar(id, sabado, naTurma ? 'trabalha' : 'folga');
      if (naTurma && sabadoNovo) {
        ultimoSabado.set(id, sabado);
        sabadosFeitos.set(id, (sabadosFeitos.get(id) ?? 0) + 1);
      }

      // Quem faz o sábado folga um dia útil da semana — se ainda não tem folga nela
      const uteis = dias.slice(0, 5);
      const jaFolga = uteis.some((d) => porDia.get(`${id}|${d}`) === 'folga');
      if (naTurma && !jaFolga) {
        const ordem = [preferido.get(id)!, 1, 2, 3, 4, 5].map((s) => uteis[s - 1]);
        const dia = ordem.find((d) => pode(id, d) && !ehFeriado(d, p.loja));
        if (dia) marcar(id, dia, 'folga');
      }
      for (const d of uteis) marcar(id, d, 'trabalha');
    }
  }
  return novos.sort((a, b) => a.dia.localeCompare(b.dia) || a.colaboradorId.localeCompare(b.colaboradorId));
};
