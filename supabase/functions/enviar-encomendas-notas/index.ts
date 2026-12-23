// @ts-nocheck
/**
 * GERADO — NÃO EDITE. Fonte: src/servidor/funcaoEnviarEncomendasNotas.ts
 * Para atualizar: bun scripts/gerar-funcao-apurar.ts, e cole este arquivo
 * inteiro em Edge Functions → enviar-encomendas-notas → Code.
 */
// src/servidor/bancoNoServidor.ts
var chaveDoAmbiente = (antiga, novas, faltando) => {
  const valor = Deno.env.get(antiga);
  if (valor)
    return valor;
  const lista = Deno.env.get(novas);
  if (lista) {
    try {
      const chaves = JSON.parse(lista);
      const primeira = chaves.default ?? Object.values(chaves)[0];
      if (primeira)
        return primeira;
    } catch {
      return lista;
    }
  }
  throw new Error(faltando);
};
var chaveDeServico = () => chaveDoAmbiente("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS", "Sem chave de serviço no ambiente da função.");
var chavePublica = () => chaveDoAmbiente("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS", "Sem chave pública no ambiente da função.");
var responder = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

// src/servidor/chaveDeFora.ts
var mesmaChave = (recebida, certa) => {
  const a = new TextEncoder().encode(recebida);
  const b = new TextEncoder().encode(certa);
  let diferenca = a.length ^ b.length;
  for (let i = 0;i < Math.max(a.length, b.length); i++)
    diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
};

// src/servidor/recadosNoCelular.ts
var RECADOS_POR_AVISO = 100;
var avisarNoCelular = async (recados) => {
  if (recados.length === 0)
    return;
  const segredo = Deno.env.get("APURAR_SEGREDO");
  if (!segredo) {
    console.error("Aviso dos recados: sem APURAR_SEGREDO no ambiente; o recado ficou só no chat.");
    return;
  }
  try {
    for (let i = 0;i < recados.length; i += RECADOS_POR_AVISO) {
      const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/enviar-aviso`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: chavePublica(), "x-apurar-segredo": segredo },
        body: JSON.stringify({ recadosDoServidor: recados.slice(i, i + RECADOS_POR_AVISO) })
      });
      if (!r.ok)
        console.error("Aviso dos recados: enviar-aviso respondeu", r.status);
    }
  } catch (e) {
    console.error("Aviso dos recados falhou:", e instanceof Error ? e.message : e);
  }
};

// src/servidor/funcaoEnviarEncomendasNotas.ts
var POR_LOTE = 200;
var EVENTOS_POR_BUSCA = 500;
var ESPERA_MS = 30000;

class ErroDoBanco extends Error {
  constructor(nome, status, codigo) {
    super(`${nome}: ${status} ${codigo}`);
    this.status = status;
    this.codigo = codigo;
  }
}
var rpc = async (nome, args) => {
  const servico = chaveDeServico();
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json" },
    body: JSON.stringify(args)
  });
  if (!r.ok) {
    const codigo = (await r.json().catch(() => ({}))).code ?? "sem código";
    throw new ErroDoBanco(nome, r.status, codigo);
  }
  return await r.json();
};
var lerResposta = (corpo, enviados) => {
  const recusadas = corpo?.recusadas;
  if (!Array.isArray(recusadas))
    return null;
  return recusadas.map((r) => ({
    conecta_id: String(r?.conecta_id ?? ""),
    motivo: String(r?.motivo ?? "recusada").slice(0, 300)
  })).filter((r) => enviados.has(r.conecta_id));
};
var motivoDaFalha = (e) => e instanceof Error && e.name === "TimeoutError" ? "sem resposta em 30 s" : "sem conexão";
var enviar = async (destino, chave) => {
  const lote = await rpc("encomendas_envio_notas_lote", { p_limite: POR_LOTE });
  const novas = (lote.encomendas ?? []).map((e) => String(e.conecta_id));
  const canceladas = (lote.canceladas ?? []).map((c) => String(c.conecta_id));
  if (novas.length === 0 && canceladas.length === 0)
    return { enviadas: 0, cancelamentos: 0, falhas: 0, erro: "" };
  const enviados = new Set([...novas, ...canceladas]);
  let falhas;
  let motivoGeral = "";
  try {
    const r = await fetch(destino, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-chave": chave },
      body: JSON.stringify({ encomendas: lote.encomendas ?? [], canceladas: lote.canceladas ?? [] }),
      signal: AbortSignal.timeout(ESPERA_MS)
    });
    falhas = r.ok ? lerResposta(await r.json().catch(() => null), enviados) : null;
    if (!r.ok)
      motivoGeral = `o sistema das notas respondeu ${r.status}`;
    else if (!falhas)
      motivoGeral = "resposta fora do contrato";
  } catch (e) {
    falhas = null;
    motivoGeral = motivoDaFalha(e);
  }
  if (!falhas)
    falhas = [...enviados].map((conecta_id) => ({ conecta_id, motivo: motivoGeral }));
  const recusadas = new Set(falhas.map((f) => f.conecta_id));
  const resultado = await rpc("encomendas_envio_notas_resultado", {
    p_aceitas: novas.filter((id) => !recusadas.has(id)),
    p_canceladas_aceitas: canceladas.filter((id) => !recusadas.has(id)),
    p_falhas: falhas
  });
  return { enviadas: resultado.aceitas, cancelamentos: resultado.canceladas, falhas: resultado.falhas, erro: motivoGeral };
};
var lerEventos = (corpo, depois) => {
  const c = corpo;
  if (!c || !Array.isArray(c.eventos) || c.eventos.length > EVENTOS_POR_BUSCA)
    return null;
  if (typeof c.ultimo !== "number" || !Number.isSafeInteger(c.ultimo) || c.ultimo < depois)
    return null;
  if (c.eventos.length > 0 && c.ultimo === depois)
    return null;
  return { eventos: c.eventos, ultimo: c.ultimo };
};
var buscar = async (origem, chave) => {
  const vazio = { eventos: 0, aplicadas: 0, repetidas: 0, recusadas: 0 };
  const depois = Number(await rpc("encomendas_notas_marcador", {}));
  const url = new URL(origem);
  url.searchParams.set("depois", String(depois));
  url.searchParams.set("limite", String(EVENTOS_POR_BUSCA));
  let lido;
  try {
    const r = await fetch(url.toString(), { headers: { "x-chave": chave }, signal: AbortSignal.timeout(ESPERA_MS) });
    if (!r.ok)
      return { ...vazio, erro: `a fila de lá respondeu ${r.status}` };
    lido = lerEventos(await r.json().catch(() => null), depois);
  } catch (e) {
    return { ...vazio, erro: motivoDaFalha(e) };
  }
  if (!lido)
    return { ...vazio, erro: "fila fora do contrato" };
  if (lido.eventos.length === 0)
    return { ...vazio, erro: "" };
  let feito;
  try {
    feito = await rpc("encomendas_receber_das_notas", { p_atualizacoes: lido.eventos });
  } catch (e) {
    if (e instanceof ErroDoBanco && e.codigo === "55000")
      return { ...vazio, eventos: lido.eventos.length, erro: "integração desligada no CONECTA" };
    throw e;
  }
  await avisarNoCelular(Array.isArray(feito.recados) ? feito.recados : []);
  await rpc("encomendas_notas_marcador_salvar", { p_marcador: lido.ultimo });
  return {
    eventos: lido.eventos.length,
    aplicadas: feito.aplicadas ?? 0,
    repetidas: feito.repetidas ?? 0,
    recusadas: Array.isArray(feito.recusadas) ? feito.recusadas.length : 0,
    erro: ""
  };
};
Deno.serve(async (req) => {
  if (req.method !== "POST")
    return responder({ erro: "Use POST." }, 405);
  const segredo = Deno.env.get("APURAR_SEGREDO");
  if (!segredo || !mesmaChave(req.headers.get("x-apurar-segredo") ?? "", segredo)) {
    return responder({ erro: "Não autorizado." }, 401);
  }
  const destino = Deno.env.get("NOTAS_RECEBER_URL") ?? "";
  const origem = Deno.env.get("NOTAS_EVENTOS_URL") ?? "";
  const chave = Deno.env.get("NOTAS_ENVIO_CHAVE") ?? "";
  if (!destino.startsWith("https://") || !origem.startsWith("https://") || !chave) {
    return responder({ erro: "Falta NOTAS_RECEBER_URL ou NOTAS_EVENTOS_URL (https), ou NOTAS_ENVIO_CHAVE, nos Secrets." }, 503);
  }
  try {
    const envio = await enviar(destino, chave).catch((e) => {
      console.error("Envio das encomendas:", e instanceof Error ? e.message : e);
      return { enviadas: 0, cancelamentos: 0, falhas: 0, erro: "o envio falhou no CONECTA" };
    });
    const busca = await buscar(origem, chave).catch((e) => {
      console.error("Busca dos eventos:", e instanceof Error ? e.message : e);
      return { eventos: 0, aplicadas: 0, repetidas: 0, recusadas: 0, erro: "a busca falhou no CONECTA" };
    });
    const resumo = {
      enviadas: envio.enviadas,
      cancelamentos: envio.cancelamentos,
      falhas: envio.falhas,
      eventos: busca.eventos,
      aplicadas: busca.aplicadas,
      repetidas: busca.repetidas,
      recusadas: busca.recusadas,
      ...envio.erro ? { erroNoEnvio: envio.erro } : {},
      ...busca.erro ? { erroNaBusca: busca.erro } : {}
    };
    if (envio.erro || busca.erro)
      console.error("Sistema das notas:", JSON.stringify(resumo));
    else if (envio.enviadas || envio.cancelamentos || busca.eventos)
      console.log("Sistema das notas:", JSON.stringify(resumo));
    return responder(resumo, envio.erro || busca.erro ? 502 : 200);
  } catch (e) {
    console.error("Sistema das notas:", e instanceof Error ? e.message : e);
    return responder({ erro: "A conversa falhou; o agendamento tenta de novo." }, 500);
  }
});
export {
  ESPERA_MS,
  EVENTOS_POR_BUSCA,
  POR_LOTE
};
