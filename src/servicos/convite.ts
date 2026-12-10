/**
 * O CONVITE DA CENTRAL (central-convite.sql, Elias 10/12/2026).
 *
 * Uma publicação que pergunta: chega no chat individual de cada pessoa com
 * botões de resposta que quem publica escreve (SIM / NÃO, QUERO / NÃO
 * QUERO…), tem prazo, e a lista de quem respondeu o quê sai em Excel. O
 * primeiro uso é a lista de presença da confraternização.
 *
 * Quem o convite alcança é `publicoAlvo` (mural.ts), a mesma conta do "N
 * de M leram". A resposta é conferida no banco (responder_publicacao): o
 * convite tem de alcançar a pessoa, a resposta tem de ser uma das opções
 * e o prazo não pode ter passado. Aqui só o que a tela mostra.
 */
import type { AvisoRede, Colaborador } from '../tipos';
import { publicoAlvo } from './mural';

export const OPCOES_PADRAO = ['SIM', 'NÃO'];
export const MINIMO_DE_OPCOES = 2;
export const MAXIMO_DE_OPCOES = 4;
export const TAMANHO_DA_OPCAO = 30;

const FUSO = 'America/Sao_Paulo';

/** A publicação pede resposta? */
export const ehConvite = (p: Pick<AvisoRede, 'opcoesResposta'>): boolean => (p.opcoesResposta?.length ?? 0) >= MINIMO_DE_OPCOES;

/** O prazo já passou? Convite sem prazo não existe (o banco recusa), mas a tela não quebra. */
export const prazoEncerrado = (p: Pick<AvisoRede, 'prazoResposta'>, agora: Date = new Date()): boolean =>
  !!p.prazoResposta && agora.getTime() > new Date(p.prazoResposta).getTime();

/** "sex, 12/12 às 18:00" */
export const prazoPorExtenso = (iso: string): string => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit' });
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
  return `${dia.replace('.', '')} às ${hora}`;
};

/** As opções como vão gravadas: sem espaço sobrando, as vazias fora. */
export const limparOpcoes = (opcoes: string[]): string[] => opcoes.map((o) => o.trim().replace(/\s+/g, ' ')).filter(Boolean);

/**
 * O CONVITE ESTÁ PRONTO PARA SAIR? Devolve o problema, ou nulo.
 * `prazo` é o instante (ISO) do fim do prazo.
 */
export const problemaDoConvite = (opcoes: string[], prazo: string | null, agora: Date = new Date()): string | null => {
  const limpas = limparOpcoes(opcoes);
  if (limpas.length < MINIMO_DE_OPCOES) return `Escreva pelo menos ${MINIMO_DE_OPCOES} opções de resposta.`;
  if (limpas.length > MAXIMO_DE_OPCOES) return `No máximo ${MAXIMO_DE_OPCOES} opções de resposta.`;
  const longa = limpas.find((o) => o.length > TAMANHO_DA_OPCAO);
  if (longa) return `A opção "${longa}" passa de ${TAMANHO_DA_OPCAO} letras: cabe num botão?`;
  const vistas = new Set<string>();
  for (const o of limpas) {
    const chave = o.toLocaleUpperCase('pt-BR');
    if (vistas.has(chave)) return `A opção "${o}" está repetida.`;
    vistas.add(chave);
  }
  if (!prazo || Number.isNaN(new Date(prazo).getTime())) return 'Escolha o prazo final para responder.';
  if (new Date(prazo).getTime() <= agora.getTime()) return 'O prazo final já passou: escolha uma data e hora à frente.';
  return null;
};

/**
 * O "dd/mm/aaaa" + "hh:mm" do formulário, que é hora de Brasília, como
 * instante. O aparelho pode estar em outro fuso: a conta não usa o dele.
 */
export const prazoDoFormulario = (data: string, hora: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  // Brasília não tem horário de verão desde 2019: sempre −03:00
  const instante = new Date(`${data}T${hora}:00-03:00`);
  return Number.isNaN(instante.getTime()) ? null : instante.toISOString();
};

/** O recado que chega no chat de cada pessoa, acima dos botões. */
export const textoDoConvite = (p: Pick<AvisoRede, 'titulo' | 'prazoResposta'>, autorNome: string): string =>
  [`📩 ${p.titulo}`, `${autorNome} pediu sua resposta.`, p.prazoResposta ? `Responda até ${prazoPorExtenso(p.prazoResposta)}.` : '']
    .filter(Boolean)
    .join('\n');

/** A resposta desta pessoa, se houver. */
export const minhaResposta = (p: AvisoRede, colaboradorId: string): string | null =>
  p.respostas?.find((r) => r.colaboradorId === colaboradorId)?.resposta ?? null;

export interface ResumoDasRespostas {
  alvo: Colaborador[];
  porOpcao: { opcao: string; pessoas: Colaborador[] }[];
  semResposta: Colaborador[];
}

/**
 * Quem respondeu o quê, entre quem o convite alcança. Resposta de quem não
 * está mais no público (mudou de loja depois) não conta: a lista é de quem
 * o convite alcança hoje.
 */
export const resumoDasRespostas = (p: AvisoRede, todos: Colaborador[]): ResumoDasRespostas => {
  const alvo = publicoAlvo(p, todos).filter((c) => c.id !== p.autorId);
  const deQuem = new Map((p.respostas || []).map((r) => [r.colaboradorId, r.resposta]));
  const porNome = (a: Colaborador, b: Colaborador) => a.nome.localeCompare(b.nome, 'pt-BR');
  return {
    alvo,
    porOpcao: (p.opcoesResposta || []).map((opcao) => ({
      opcao,
      pessoas: alvo.filter((c) => deQuem.get(c.id) === opcao).sort(porNome),
    })),
    semResposta: alvo.filter((c) => !deQuem.has(c.id)).sort(porNome),
  };
};

/** As linhas da planilha: todos que o convite alcança, por loja e nome, com ou sem resposta. */
export const linhasDaPlanilha = (p: AvisoRede, todos: Colaborador[]): Record<string, string>[] => {
  const respostas = new Map((p.respostas || []).map((r) => [r.colaboradorId, r]));
  return resumoDasRespostas(p, todos)
    .alvo.slice()
    .sort((a, b) => a.loja.localeCompare(b.loja, 'pt-BR') || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((c) => {
      const r = respostas.get(c.id);
      return {
        Nome: c.nome,
        Loja: c.loja,
        Setor: c.setor,
        Cargo: c.cargo,
        Resposta: r?.resposta ?? 'Sem resposta',
        'Respondido em': r
          ? new Date(r.respondidoEm).toLocaleString('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' })
          : '',
      };
    });
};

/** O nome do arquivo: "Lista - Confraternização 2026.xlsx", sem o que o Windows recusa. */
export const nomeDaPlanilha = (titulo: string): string => `Lista - ${titulo.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 80)}.xlsx`;

/**
 * Baixa a lista em Excel: uma aba com todos, e uma de resumo por opção. A
 * biblioteca só chega a quem exporta (planilhaFuncionarios.ts).
 */
export const exportarLista = async (p: AvisoRede, todos: Colaborador[]): Promise<void> => {
  const XLSX = await import('xlsx');
  const resumo = resumoDasRespostas(p, todos);
  const livro = XLSX.utils.book_new();
  const lista = XLSX.utils.json_to_sheet(linhasDaPlanilha(p, todos));
  lista['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 24 }, { wch: 16 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(livro, lista, 'Lista');
  const totais = XLSX.utils.json_to_sheet([
    ...resumo.porOpcao.map((o) => ({ Resposta: o.opcao, Pessoas: o.pessoas.length })),
    { Resposta: 'Sem resposta', Pessoas: resumo.semResposta.length },
    { Resposta: 'Total', Pessoas: resumo.alvo.length },
  ]);
  XLSX.utils.book_append_sheet(livro, totais, 'Resumo');
  XLSX.writeFile(livro, nomeDaPlanilha(p.titulo));
};
