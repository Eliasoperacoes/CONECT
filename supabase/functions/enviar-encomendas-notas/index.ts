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

// src/servidor/funcaoEnviarEncomendasNotas.ts
var POR_LOTE = 200;
var ESPERA_MS = 30000;
var rpc = async (nome, args) => {
  const servico = chaveDeServico();
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${nome}`, {
    method: "POST",
    headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json" },
    body: JSON.stringify(args)
  });
  if (!r.ok)
    throw new Error(`${nome}: ${r.status} ${(await r.json().catch(() => ({}))).code ?? "sem código"}`);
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
Deno.serve(async (req) => {
  if (req.method !== "POST")
    return responder({ erro: "Use POST." }, 405);
  const segredo = Deno.env.get("APURAR_SEGREDO");
  if (!segredo || !mesmaChave(req.headers.get("x-apurar-segredo") ?? "", segredo)) {
    return responder({ erro: "Não autorizado." }, 401);
  }
  const destino = Deno.env.get("NOTAS_RECEBER_URL") ?? "";
  const chave = Deno.env.get("NOTAS_ENVIO_CHAVE") ?? "";
  if (!destino.startsWith("https://") || !chave) {
    return responder({ erro: "Falta NOTAS_RECEBER_URL (https) ou NOTAS_ENVIO_CHAVE nos Secrets." }, 503);
  }
  try {
    const lote = await rpc("encomendas_envio_notas_lote", { p_limite: POR_LOTE });
    const novas = (lote.encomendas ?? []).map((e) => String(e.conecta_id));
    const canceladas = (lote.canceladas ?? []).map(String);
    if (novas.length === 0 && canceladas.length === 0)
      return responder({ enviadas: 0, cancelamentos: 0, falhas: 0 });
    const enviados = new Set([...novas, ...canceladas]);
    let falhas;
    let motivoGeral = "";
    try {
      const r = await fetch(destino, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-chave": chave },
        body: JSON.stringify({ encomendas: lote.encomendas ?? [], canceladas }),
        signal: AbortSignal.timeout(ESPERA_MS)
      });
      falhas = r.ok ? lerResposta(await r.json().catch(() => null), enviados) : null;
      if (!r.ok)
        motivoGeral = `o sistema das notas respondeu ${r.status}`;
      else if (!falhas)
        motivoGeral = "resposta fora do contrato";
    } catch (e) {
      falhas = null;
      motivoGeral = e instanceof Error && e.name === "TimeoutError" ? "sem resposta em 30 s" : "sem conexão";
    }
    if (!falhas) {
      falhas = [...enviados].map((conecta_id) => ({ conecta_id, motivo: motivoGeral }));
    }
    const recusadas = new Set(falhas.map((f) => f.conecta_id));
    const resultado = await rpc("encomendas_envio_notas_resultado", {
      p_aceitas: novas.filter((id) => !recusadas.has(id)),
      p_canceladas_aceitas: canceladas.filter((id) => !recusadas.has(id)),
      p_falhas: falhas
    });
    const resumo = { enviadas: resultado.aceitas, cancelamentos: resultado.canceladas, falhas: resultado.falhas };
    if (motivoGeral)
      console.error("Envio das encomendas falhou:", motivoGeral, JSON.stringify(resumo));
    else
      console.log("Encomendas enviadas:", JSON.stringify(resumo));
    return responder(resumo, motivoGeral ? 502 : 200);
  } catch (e) {
    console.error("Envio das encomendas:", e instanceof Error ? e.message : e);
    return responder({ erro: "O envio falhou; o agendamento tenta de novo." }, 500);
  }
});
export {
  ESPERA_MS,
  POR_LOTE
};
