// =====================================================================
//  CONECTA ↔ sistema das notas: as encomendas (23/12/2026).
//
//  O CONECTA (o aplicativo da rede) chama estas duas rotas, de minuto em
//  minuto no horário das lojas:
//
//   POST /api/public/conecta/encomendas
//        { encomendas: [...], canceladas: [{ conecta_id, destino }] }
//      → { recebidas, atualizadas, canceladas, recusadas: [{ conecta_id, motivo }] }
//      As encomendas que Compras pediu ao fornecedor no CONECTA entram aqui
//      preenchidas como as digitadas (código, descrição, fornecedor, quantidade,
//      valor de custo, vendedor da lista, observação; pedido enviado), em nome
//      do usuário de Compras CONECTA_USUARIO_ID. Mandar de novo não duplica.
//
//      A cancelada leva o destino que Compras deu quando o cliente desistiu:
//      devolver (aqui, a venda "cancelada") ou estoque.
//
//   GET  /api/public/conecta/eventos?depois=<n>&limite=<até 500>
//      → { eventos: [...], ultimo: <n> }
//      O que aconteceu com cada encomenda do CONECTA — a nota lançada, em
//      conferência, conferida, e a venda confirmada pelo RSYS —, da fila
//      `conecta_eventos`, que o banco enche sozinho. O CONECTA guarda o
//      `ultimo` e pede dali em diante.
//
//  Segurança: as duas só com o cabeçalho x-chave igual ao segredo
//  CONECTA_CHAVE (mínimo 32 caracteres; diferente das chaves do Painel).
//  Sem a chave certa: 401. Corpo fora do formato: 400, nada é gravado.
//  A fila que o CONECTA busca não leva nome de pessoa, custo nem texto livre.
// =====================================================================

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ENCOMENDAS = 500;
const MAX_BYTES = 1_000_000;
const MAX_EVENTOS = 500;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Banco = { rpc: (nome: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: { code?: string } | null }> };

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// Compara a chave sem dar pista pelo tempo de resposta
function mesmaChave(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
}

function chaveCerta(req: Request): boolean {
  const chave = process.env["CONECTA_CHAVE"] ?? "";
  return chave.length >= 32 && mesmaChave(req.headers.get("x-chave") ?? "", chave);
}

type Vendedor = { nome: string; loja: string };

// A lista do campo "Vendedor" do formulário (src/lib/nota-utils.ts): a mesma, sem cópia
async function vendedoresDaLista(lista?: Vendedor[]): Promise<Vendedor[]> {
  if (lista) return lista;
  // @ts-ignore -- o caminho existe no sistema das notas
  const { VENDEDORES } = await import("@/lib/nota-utils");
  return (VENDEDORES as Vendedor[]).map((v) => ({ nome: v.nome, loja: v.loja }));
}

async function banco(db?: Banco): Promise<Banco> {
  if (db) return db;
  // @ts-ignore -- o caminho existe no sistema das notas
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as Banco;
}

/** O corpo do CONECTA, conferido por cima; cada encomenda é conferida no banco, uma a uma. */
type Cancelada = string | { conecta_id: string; destino?: string | null };

function validarEnvio(corpo: unknown): { encomendas: Record<string, unknown>[]; canceladas: Cancelada[] } | string {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) return "corpo deve ser um objeto";
  const c = corpo as Record<string, unknown>;
  const encomendas = c.encomendas ?? [];
  const canceladas = c.canceladas ?? [];
  if (!Array.isArray(encomendas) || !Array.isArray(canceladas)) return "encomendas e canceladas devem ser listas";
  if (encomendas.length + canceladas.length > MAX_ENCOMENDAS) return "mais de 500 encomendas";
  if (encomendas.some((e) => !e || typeof e !== "object" || Array.isArray(e))) return "cada encomenda deve ser um objeto";
  const cancelada = (c: unknown) =>
    typeof c === "string" ||
    (!!c && typeof c === "object" && !Array.isArray(c) && typeof (c as { conecta_id?: unknown }).conecta_id === "string");
  if (!canceladas.every(cancelada)) return "canceladas deve ser uma lista de { conecta_id, destino }";
  return { encomendas: encomendas as Record<string, unknown>[], canceladas: canceladas as Cancelada[] };
}

export async function receberEncomendasDoConecta(req: Request, db?: Banco, vendedores?: Vendedor[]): Promise<Response> {
  if (req.method !== "POST") return json({ erro: "Use POST." }, 405);
  if (!chaveCerta(req)) return json({ erro: "Chave inválida." }, 401);
  const usuario = process.env["CONECTA_USUARIO_ID"] ?? "";
  if (!UUID.test(usuario)) return json({ erro: "Falta CONECTA_USUARIO_ID (o usuário de Compras)." }, 503);

  const bruto = await req.text();
  if (bruto.length > MAX_BYTES) return json({ erro: "Corpo grande demais." }, 413);
  let corpo: unknown;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    return json({ erro: "Corpo não é JSON." }, 400);
  }
  const ok = validarEnvio(corpo);
  if (typeof ok === "string") return json({ erro: ok }, 400);

  const { data, error } = await (await banco(db)).rpc("conecta_receber_encomendas", {
    p_encomendas: ok.encomendas,
    p_canceladas: ok.canceladas,
    p_usuario: usuario,
    // O vendedor entra pelo nome da lista daqui (o banco casa pelo nome e pela loja)
    p_vendedores: await vendedoresDaLista(vendedores),
  });
  if (error) return json({ erro: "Não consegui gravar as encomendas.", codigo: error.code ?? null }, 500);
  return json({
    recebidas: Number(data?.recebidas ?? 0),
    atualizadas: Number(data?.atualizadas ?? 0),
    canceladas: Number(data?.canceladas ?? 0),
    recusadas: Array.isArray(data?.recusadas) ? data.recusadas : [],
  });
}

export async function entregarEventosAoConecta(req: Request, db?: Banco): Promise<Response> {
  if (req.method !== "GET") return json({ erro: "Use GET." }, 405);
  if (!chaveCerta(req)) return json({ erro: "Chave inválida." }, 401);

  const params = new URL(req.url).searchParams;
  const depois = Number(params.get("depois") ?? "0");
  const limite = Number(params.get("limite") ?? String(MAX_EVENTOS));
  if (!Number.isSafeInteger(depois) || depois < 0) return json({ erro: "depois deve ser um número inteiro" }, 400);
  if (!Number.isSafeInteger(limite) || limite < 1 || limite > MAX_EVENTOS) return json({ erro: "limite de 1 a 500" }, 400);

  const { data, error } = await (await banco(db)).rpc("conecta_eventos_depois", { p_depois: depois, p_limite: limite });
  if (error) return json({ erro: "Não consegui ler a fila.", codigo: error.code ?? null }, 500);
  return json({ eventos: Array.isArray(data?.eventos) ? data.eventos : [], ultimo: Number(data?.ultimo ?? depois) });
}
