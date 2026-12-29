/**
 * Ficha do colaborador — CONECTA
 *
 * Fonte única dos dados individuais de uma pessoa.
 *
 * O motivo de existir: cada tela montava a sua própria lista de campos, e
 * quando o CNPJ entrou no cadastro ele apareceu só no formulário. O espelho
 * de ponto, o quadro de equipe e a fila de aprovação continuaram mostrando
 * nome e cargo, como sempre. Campo novo = campo esquecido em quatro lugares.
 *
 * Aqui é o lugar onde se decide O QUE é a ficha. Quem precisa dos dados
 * chama `montarFicha` e mostra; quem precisa de um bloco pronto para
 * documento chama `linhasDeIdentificacao`. Campo novo entra uma vez só.
 */
import { Colaborador, ROTULO_NIVEL, turnoDe, minutosDeDiaUtilDe } from '../tipos';
import { formatarCpf } from './cpf';

/**
 * O QUE O DOCUMENTO PRECISA E A FICHA NÃO TEM: o CPF (em `cpf_colaborador`,
 * que nem todo aparelho lê) e a razão social do empregador (em
 * `estabelecimentos`, pelo CNPJ da ficha). Quem abre o documento busca
 * antes (`carregarDocumentosDoEspelho`) e entrega aqui.
 */
export interface DocumentosDoEmpregado {
  cpf?: string | null;
  empregador?: string | null;
}

export interface CampoDaFicha {
  /** Chave estável — serve de `key` no React e de coluna em exportação */
  chave: string;
  rotulo: string;
  /** Já formatado para leitura humana. Vazio quando não há dado. */
  valor: string;
  /** Dado de contato pessoal, para telas que queiram separar do funcional */
  sensivel?: boolean;
}

/** Data ISO (aaaa-mm-dd) para o formato que a rede lê. */
const paraDataBR = (iso?: string): string => {
  if (!iso) return '';
  const partes = iso.slice(0, 10).split('-');
  if (partes.length !== 3) return iso;
  const [ano, mes, dia] = partes;
  return `${dia}/${mes}/${ano}`;
};

/** Minutos de jornada viram "8h" ou "7h30" — ninguém lê 450 minutos. */
export const formatarJornada = (minutos?: number): string => {
  if (!minutos || minutos <= 0) return '';
  const horas = Math.floor(minutos / 60);
  const resto = minutos % 60;
  return resto === 0 ? `${horas}h` : `${horas}h${String(resto).padStart(2, '0')}`;
};

/**
 * Todos os campos individuais, na ordem em que fazem sentido para quem lê.
 *
 * Por padrão devolve só o que está preenchido: uma ficha cheia de "—" não
 * informa nada. Com `incluirVazios`, devolve tudo — é o que o espelho de
 * ponto usa, porque num documento trabalhista o campo em branco também é
 * informação (mostra que falta cadastrar).
 */
export const montarFicha = (
  c: Colaborador,
  opcoes: {
    incluirVazios?: boolean;
    responsavel?: Colaborador | null;
    /**
     * O dia a que o documento se refere. O espelho de novembro de 2026
     * mostra o turno de novembro (com os 10 minutos), e não o de hoje —
     * ver `FIM_DOS_10_MINUTOS`. Sem data, é o horário vigente.
     */
    data?: string;
  } = {}
): CampoDaFicha[] => {
  const campos: CampoDaFicha[] = [
    { chave: 'nome', rotulo: 'Nome completo', valor: c.nome },
    { chave: 'matricula', rotulo: 'Matrícula', valor: c.matricula || '' },
    { chave: 'cnpj', rotulo: 'CNPJ do empregador', valor: c.cnpj || '' },
    { chave: 'cargo', rotulo: 'Cargo', valor: c.cargo },
    { chave: 'setor', rotulo: 'Setor', valor: c.setor },
    { chave: 'loja', rotulo: 'Loja', valor: c.loja },
    {
      chave: 'nivel',
      rotulo: 'Nível de acesso',
      valor: `N${c.nivel} · ${ROTULO_NIVEL[c.nivel] || 'Colaborador'}`,
    },
    // Quem responde pela pessoa. Não é enfeite da ficha: é quem aprova a
    // hora dela, e quem lê um espelho precisa saber de quem partiu o aval.
    {
      chave: 'responsavel',
      rotulo: 'Responde a',
      valor: opcoes.responsavel ? opcoes.responsavel.nome : '',
    },
    { chave: 'admissao', rotulo: 'Admissão', valor: paraDataBR(c.dataAdmissao) },
    {
      chave: 'jornada',
      rotulo: 'Jornada diária',
      /**
       * O MESMO NÚMERO QUE O ESPELHO PREVÊ.
       *
       * Era `minutosDoTurno(turnoDe(c))`, o turno — e o espelho cobra a
       * FICHA quando ela tem jornada própria. A ficha da estagiária de
       * 4h45 dizia 5h00, e o espelho dela previa 4h45: a ficha
       * desmentindo o documento que ela assina.
       */
      valor: formatarJornada(minutosDeDiaUtilDe(c, opcoes.data)),
    },
    // O turno não é enfeite: é dele que sai o horário cobrado na batida e o
    // previsto do dia. Num espelho de ponto, é o que explica o saldo.
    { chave: "turno", rotulo: "Turno", valor: turnoDe(c, opcoes.data).nome },
    { chave: 'ramal', rotulo: 'Ramal', valor: c.ramal || '' },
    { chave: 'telefone', rotulo: 'Telefone', valor: c.telefone || '', sensivel: true },
    { chave: 'email', rotulo: 'E-mail', valor: c.email || '', sensivel: true },
    { chave: 'login', rotulo: 'Login', valor: c.login },
  ];

  return opcoes.incluirVazios ? campos : campos.filter((campo) => campo.valor !== '');
};

/**
 * O cabeçalho de identificação de um documento (espelho de ponto, extrato,
 * holerite). Sempre com os vazios, e sempre com o mesmo conjunto: é o que
 * identifica a pessoa e o empregador contra quem a jornada corre.
 */
export const linhasDeIdentificacao = (
  c: Colaborador,
  responsavel?: Colaborador | null,
  /** O começo do período do documento: o turno e a jornada daquele tempo. */
  data?: string,
  /** O CPF e o empregador, que não moram na ficha (ver `DocumentosDoEmpregado`). */
  documentos?: DocumentosDoEmpregado
): CampoDaFicha[] => {
  const tudo = montarFicha(c, { incluirVazios: true, responsavel, data });
  const daFicha = (chave: string): CampoDaFicha =>
    tudo.find((campo) => campo.chave === chave) || { chave, rotulo: chave, valor: '' };

  return [
    daFicha('nome'),
    // Portaria 671/2021, art. 84, II: o espelho identifica o trabalhador
    // pelo nome e pelo CPF
    { chave: 'cpf', rotulo: 'CPF', valor: documentos?.cpf ? formatarCpf(documentos.cpf) : '' },
    // Art. 84, I: o empregador pelo nome e pelo CNPJ — lado a lado no
    // cabeçalho, que se lê em pares
    { chave: 'empregador', rotulo: 'Empregador', valor: documentos?.empregador || '' },
    daFicha('cnpj'),
    daFicha('matricula'),
    daFicha('cargo'),
    daFicha('setor'),
    daFicha('loja'),
    daFicha('turno'),
    daFicha('responsavel'),
    daFicha('admissao'),
    daFicha('jornada'),
  ];
};

/** Uma linha só, para cabeçalho de card: "Matrícula 1042 · Balcão · Pirassununga" */
export const resumoDaFicha = (c: Colaborador): string =>
  [c.matricula ? `Matrícula ${c.matricula}` : '', c.cargo, c.setor, c.loja]
    .filter(Boolean)
    .join(' · ');

/** Contato em uma linha, na ordem em que a rede procura a pessoa. */
export const contatoEmLinha = (c: Colaborador): string =>
  [c.ramal ? `Ramal ${c.ramal}` : '', c.telefone || '', c.email || '']
    .filter(Boolean)
    .join(' · ');
