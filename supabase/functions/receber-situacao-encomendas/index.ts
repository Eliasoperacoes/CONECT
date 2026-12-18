// @ts-nocheck
/**
 * GERADO — NÃO EDITE. Fonte: src/servidor/funcaoReceberSituacaoEncomendas.ts
 * Para atualizar: bun scripts/gerar-funcao-apurar.ts, e cole este arquivo
 * inteiro em Edge Functions → receber-situacao-encomendas → Code.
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

// src/servidor/funcaoReceberSituacaoEncomendas.ts
var MAXIMO_DO_LOTE = 500;
var RECADOS_POR_AVISO = 100;
var avisarNoCelular = async (recados) => {
  const segredo = Deno.env.get("APURAR_SEGREDO");
  if (recados.length === 0)
    return;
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
Deno.serve(async (req) => {
  if (req.method !== "POST")
    return responder({ erro: "Use POST." }, 405);
  const chave = Deno.env.get("NOTAS_API_CHAVE");
  if (!chave || !mesmaChave(req.headers.get("x-chave") ?? "", chave)) {
    return responder({ erro: "Não autorizado." }, 401);
  }
  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return responder({ erro: "O corpo não é JSON." }, 400);
  }
  const atualizacoes = corpo?.atualizacoes;
  if (!Array.isArray(atualizacoes))
    return responder({ erro: 'Mande { "atualizacoes": [...] }.' }, 400);
  if (atualizacoes.length > MAXIMO_DO_LOTE)
    return responder({ erro: `Até ${MAXIMO_DO_LOTE} atualizações por vez.` }, 413);
  try {
    const servico = chaveDeServico();
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/encomendas_receber_das_notas`, {
      method: "POST",
      headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_atualizacoes: atualizacoes })
    });
    if (!r.ok) {
      const erro = await r.json().catch(() => ({}));
      if (erro.code === "55000") {
        return responder({ erro: "A integração está desligada no CONECTA. Guarde e mande de novo depois." }, 503);
      }
      throw new Error(`Recebimento das encomendas: ${r.status} ${erro.code ?? "sem código"}`);
    }
    const feito = await r.json();
    const resultado = { aplicadas: feito.aplicadas ?? 0, repetidas: feito.repetidas ?? 0, recusadas: feito.recusadas ?? [] };
    console.log("Encomendas recebidas:", JSON.stringify({ ...resultado, recusadas: resultado.recusadas.length, recados: feito.recados?.length ?? 0 }));
    await avisarNoCelular(Array.isArray(feito.recados) ? feito.recados : []);
    return responder(resultado);
  } catch (e) {
    console.error("Recebimento das encomendas falhou:", e instanceof Error ? e.message : e);
    return responder({ erro: "A gravação falhou; nada foi gravado. Mande o lote de novo." }, 500);
  }
});
export {
  MAXIMO_DO_LOTE,
  RECADOS_POR_AVISO
};
