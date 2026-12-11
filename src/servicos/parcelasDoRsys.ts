/**
 * AS PARCELAS QUE CHEGAM DO RSYS — o que a função `receber-parcelas-cartao`
 * aceita do Painel de compras (especificação, seção 3).
 *
 * O Painel manda `{ parcelas: [...], removidas: [id, ...] }` em lotes de
 * até 500. Aqui cada parcela é conferida campo a campo ANTES de chegar ao
 * banco: uma linha torta derrubaria o lote inteiro lá (a gravação é numa
 * transação só), então ela sai daqui como "recusada", com o motivo, e as
 * outras seguem. O Painel compara `gravadas` com as que leu.
 *
 * SÓ OS CAMPOS DA TABELA PASSAM. O que vier a mais no envio (um nome de
 * cliente, um número de cartão) é descartado aqui — não depende do Painel
 * lembrar de não mandar.
 */
import { LOJAS_DA_CONFERENCIA } from './conferenciaCartoes';

export const LIMITE_DO_LOTE = 500;
/** As remoções são só ids: cabem mais por envio. */
export const LIMITE_DE_REMOVIDAS = 5000;

/** Uma parcela como vai para `cartoes_receber_parcelas` (cartoes-parcelas.sql). */
export interface LinhaParcelaRsys {
  id: string;
  loja: string;
  empresa: number;
  departamento: string | null;
  maquininha_rsys: string;
  forma_pagamento: string | null;
  bandeira: string | null;
  tipo: string | null;
  autorizacao: string | null;
  data_venda: string;
  lancado_em: string | null;
  valor_venda: number | null;
  parcelas: number | null;
  parcela: number;
  valor_parcela: number;
  vencimento: string;
  taxa: number | null;
  lancamento_caixa: number | null;
  duplicata: string | null;
  nf: number | null;
  serie: string | null;
  pedido: number | null;
  usuario_rsys: number | null;
  aviso_rsys: string | null;
}

export interface Recusada {
  id: string | null;
  motivo: string;
}

export interface LoteConferido {
  parcelas: LinhaParcelaRsys[];
  removidas: string[];
  recusadas: Recusada[];
}

export type ResultadoDoLote = { ok: true; lote: LoteConferido } | { ok: false; status: number; erro: string };

/** "empresa-NumMovimento": uma linha por parcela no RSYS. */
const ID = /^(\d+)-\d+$/;
const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATA_HORA = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
/** Cabe em numeric(12, 2) com folga. */
const VALOR_MAXIMO = 1e9;
const TEXTO_MAXIMO = 200;

/** Uma data que existe no calendário (31/02 não passa: derrubaria o lote no banco). */
const dataValida = (v: unknown): v is string => {
  if (typeof v !== 'string') return false;
  const m = DATA.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};

class Campo extends Error {}

/** Os leitores de campo: devolvem o valor ou lançam o motivo. */
const texto = (o: Record<string, unknown>, campo: string, obrigatorio = false): string | null => {
  const v = o[campo];
  if (v === null || v === undefined || v === '') {
    if (obrigatorio) throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== 'string') throw new Campo(`${campo} não é texto`);
  if (v.length > TEXTO_MAXIMO) throw new Campo(`${campo} longo demais`);
  return v;
};

const inteiro = (o: Record<string, unknown>, campo: string, obrigatorio = false): number | null => {
  const v = o[campo];
  if (v === null || v === undefined) {
    if (obrigatorio) throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw new Campo(`${campo} não é um número inteiro`);
  return v;
};

const valor = (o: Record<string, unknown>, campo: string, obrigatorio = false): number | null => {
  const v = o[campo];
  if (v === null || v === undefined) {
    if (obrigatorio) throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) >= VALOR_MAXIMO) throw new Campo(`${campo} não é um valor`);
  return v;
};

const data = (o: Record<string, unknown>, campo: string): string => {
  const v = o[campo];
  if (v === null || v === undefined || v === '') throw new Campo(`Sem ${campo}`);
  if (!dataValida(v)) throw new Campo(`${campo} não é uma data (AAAA-MM-DD)`);
  return v;
};

const dataHora = (o: Record<string, unknown>, campo: string): string | null => {
  const v = o[campo];
  if (v === null || v === undefined || v === '') return null;
  const m = typeof v === 'string' ? DATA_HORA.exec(v) : null;
  if (!m || !dataValida(m[1])) throw new Campo(`${campo} não é data e hora`);
  return v as string;
};

/** Uma parcela do envio, conferida. Lança `Campo` com o motivo. */
const conferirParcela = (bruta: unknown): LinhaParcelaRsys => {
  if (typeof bruta !== 'object' || bruta === null || Array.isArray(bruta)) throw new Campo('Não é uma parcela');
  const o = bruta as Record<string, unknown>;

  const id = texto(o, 'id', true)!;
  const m = ID.exec(id);
  if (!m) throw new Campo('id fora do formato empresa-NumMovimento');
  const empresa = inteiro(o, 'empresa', true)!;
  if (String(empresa) !== String(Number(m[1]))) throw new Campo(`A empresa ${empresa} não é a do id`);

  const loja = texto(o, 'loja', true)!;
  if (!LOJAS_DA_CONFERENCIA.includes(loja as never)) throw new Campo(`Loja desconhecida: ${loja}`);

  const parcela = inteiro(o, 'parcela', true)!;
  if (parcela < 1) throw new Campo('parcela começa em 1');

  return {
    id,
    loja,
    empresa,
    departamento: texto(o, 'departamento'),
    maquininha_rsys: texto(o, 'maquininha_rsys', true)!,
    forma_pagamento: texto(o, 'forma_pagamento'),
    bandeira: texto(o, 'bandeira'),
    tipo: texto(o, 'tipo'),
    autorizacao: texto(o, 'autorizacao'),
    data_venda: data(o, 'data_venda'),
    lancado_em: dataHora(o, 'lancado_em'),
    valor_venda: valor(o, 'valor_venda'),
    parcelas: inteiro(o, 'parcelas'),
    parcela,
    valor_parcela: valor(o, 'valor_parcela', true)!,
    vencimento: data(o, 'vencimento'),
    taxa: valor(o, 'taxa'),
    lancamento_caixa: inteiro(o, 'lancamento_caixa'),
    duplicata: texto(o, 'duplicata'),
    nf: inteiro(o, 'nf'),
    serie: texto(o, 'serie'),
    pedido: inteiro(o, 'pedido'),
    usuario_rsys: inteiro(o, 'usuario_rsys'),
    aviso_rsys: texto(o, 'aviso_rsys'),
  };
};

/**
 * O LOTE INTEIRO. Erro no envelope (não é JSON de lote, lote grande
 * demais) recusa tudo, com o status para a resposta; erro numa parcela
 * recusa só ela.
 *
 *   - id repetido no mesmo lote: vale a última (o banco recusaria o lote);
 *   - id em `parcelas` E em `removidas`: a remoção vence, e a parcela volta
 *     como recusada — é engano do envio, e fica à vista.
 */
export const conferirLote = (corpo: unknown): ResultadoDoLote => {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) {
    return { ok: false, status: 400, erro: 'O corpo tem que ser { "parcelas": [...], "removidas": [...] }.' };
  }
  const { parcelas = [], removidas = [] } = corpo as { parcelas?: unknown; removidas?: unknown };
  if (!Array.isArray(parcelas) || !Array.isArray(removidas)) {
    return { ok: false, status: 400, erro: '"parcelas" e "removidas" têm que ser listas.' };
  }
  if (parcelas.length > LIMITE_DO_LOTE) {
    return { ok: false, status: 413, erro: `Lote com ${parcelas.length} parcelas: o limite é ${LIMITE_DO_LOTE}.` };
  }
  if (removidas.length > LIMITE_DE_REMOVIDAS) {
    return { ok: false, status: 413, erro: `${removidas.length} removidas: o limite é ${LIMITE_DE_REMOVIDAS}.` };
  }

  const recusadas: Recusada[] = [];

  const idsRemovidos = new Set<string>();
  for (const r of removidas) {
    if (typeof r === 'string' && ID.test(r)) idsRemovidos.add(r);
    else recusadas.push({ id: typeof r === 'string' ? r : null, motivo: 'Removida com id fora do formato empresa-NumMovimento' });
  }

  const porId = new Map<string, LinhaParcelaRsys>();
  for (const bruta of parcelas) {
    try {
      const p = conferirParcela(bruta);
      if (idsRemovidos.has(p.id)) {
        recusadas.push({ id: p.id, motivo: 'Também está em "removidas": a remoção vale' });
        continue;
      }
      porId.delete(p.id); // a última vence, e vai para o fim
      porId.set(p.id, p);
    } catch (e) {
      if (!(e instanceof Campo)) throw e;
      const id = (bruta as { id?: unknown } | null)?.id;
      recusadas.push({ id: typeof id === 'string' ? id : null, motivo: e.message });
    }
  }

  return { ok: true, lote: { parcelas: [...porId.values()], removidas: [...idsRemovidos], recusadas } };
};
