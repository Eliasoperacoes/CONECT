// @ts-nocheck
/**
 * GERADO — NÃO EDITE. Fonte: src/servidor/funcaoReceberParcelasCartao.ts
 * Para atualizar: bun scripts/gerar-funcao-apurar.ts, e cole este arquivo
 * inteiro em Edge Functions → receber-parcelas-cartao → Code.
 */
// src/servicos/escala.ts
var MINUTOS_DIA_UTIL_DA_ESCALA = 8 * 60 + 24;
var MINUTOS_DO_SABADO_DA_ESCALA = 4 * 60;

// src/servicos/escalaVigente.ts
var registros = new Map;

// src/tipos.ts
var HORARIOS_COM_OS_10_MINUTOS = {
  A: { nome: "Turno A · 07:30 às 17:10", entrada: "07:30", saida: "17:10" },
  B: { nome: "Turno B · 08:20 às 18:00", entrada: "08:20", saida: "18:00" },
  C: { nome: "Turno C · 08:00 às 17:40 · filiais", entrada: "08:00", saida: "17:40" },
  D: { nome: "Turno D · 08:20 às 18:00 · filiais", entrada: "08:20", saida: "18:00" }
};
var TURNOS_SEM_OS_10_MINUTOS_DESDE_DEZEMBRO = Object.keys(HORARIOS_COM_OS_10_MINUTOS);
var TURNO_SABADO = { entrada: "08:00", saida: "12:00" };
var emMinutos = (hora) => {
  const [h, m] = hora.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};
var MINUTOS_SABADO = emMinutos(TURNO_SABADO.saida) - emMinutos(TURNO_SABADO.entrada);
var JORNADA_CLT_DIA_UTIL = 8 * 60;
var CARGA_HORARIA_PADRAO_MINUTOS = JORNADA_CLT_DIA_UTIL;
var MINUTOS_SEMANA_PADRAO = CARGA_HORARIA_PADRAO_MINUTOS * 5 + MINUTOS_SABADO;
var MINUTOS_SEMANA_ESTAGIO = 30 * 60;
var MINUTOS_DIA_ESTAGIO = 6 * 60;
var INFORMACOES_LOJAS = [
  {
    nome: "Pirassununga",
    tipo: "Matriz",
    cidade: "Pirassununga - SP",
    gerente: "Carlos Malachias / Marcos",
    telefone: "(19) 3561-1000",
    grupoId: "grupo-loja-pirassununga",
    coordenadas: { latitude: -21.996, longitude: -47.426 }
  },
  {
    nome: "Porto Ferreira",
    tipo: "Filial",
    cidade: "Porto Ferreira - SP",
    gerente: "Roberto Fagundes",
    telefone: "(19) 3581-2000",
    grupoId: "grupo-loja-porto-ferreira",
    coordenadas: { latitude: -21.854, longitude: -47.479 }
  },
  {
    nome: "Palmeiras",
    tipo: "Filial",
    cidade: "Santa Cruz das Palmeiras - SP",
    gerente: "Márcio Prado",
    telefone: "(19) 3672-3000",
    grupoId: "grupo-loja-palmeiras",
    coordenadas: { latitude: -21.827, longitude: -47.248 }
  },
  {
    nome: "Descalvado",
    tipo: "Filial",
    cidade: "Descalvado - SP",
    gerente: "Fernanda Alves",
    telefone: "(19) 3583-4000",
    grupoId: "grupo-loja-descalvado",
    coordenadas: { latitude: -21.904, longitude: -47.62 }
  },
  {
    nome: "Santa Rita",
    tipo: "Filial",
    cidade: "Santa Rita do Passa Quatro - SP",
    gerente: "André Villanova",
    telefone: "(19) 3582-5000",
    grupoId: "grupo-loja-santa-rita",
    coordenadas: { latitude: -21.711, longitude: -47.478 }
  },
  {
    nome: "Rede",
    tipo: "Central",
    cidade: "Operações Centrais",
    gerente: "Vanessa / Marcelo",
    telefone: "(19) 3561-9900",
    grupoId: "grupo-avisos-da-rede",
    coordenadas: { latitude: -21.996, longitude: -47.426 }
  }
];

// src/servicos/conferenciaCartoes.ts
var TODAS_AS_LOJAS = "Todas as lojas";
var LOJAS_DA_CONFERENCIA = INFORMACOES_LOJAS.filter((l) => l.tipo !== "Central").map((l) => l.nome);
var GRUPOS_DA_LISTA = [...LOJAS_DA_CONFERENCIA, TODAS_AS_LOJAS];

// src/servicos/parcelasDoRsys.ts
var LIMITE_DO_LOTE = 500;
var LIMITE_DE_REMOVIDAS = 5000;
var ID = /^(\d+)-\d+$/;
var DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
var DATA_HORA = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;
var VALOR_MAXIMO = 1e9;
var TEXTO_MAXIMO = 200;
var dataValida = (v) => {
  if (typeof v !== "string")
    return false;
  const m = DATA.exec(v);
  if (!m)
    return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
};

class Campo extends Error {
}
var texto = (o, campo, obrigatorio = false) => {
  const v = o[campo];
  if (v === null || v === undefined || v === "") {
    if (obrigatorio)
      throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== "string")
    throw new Campo(`${campo} não é texto`);
  if (v.length > TEXTO_MAXIMO)
    throw new Campo(`${campo} longo demais`);
  return v;
};
var inteiro = (o, campo, obrigatorio = false) => {
  const v = o[campo];
  if (v === null || v === undefined) {
    if (obrigatorio)
      throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0)
    throw new Campo(`${campo} não é um número inteiro`);
  return v;
};
var valor = (o, campo, obrigatorio = false) => {
  const v = o[campo];
  if (v === null || v === undefined) {
    if (obrigatorio)
      throw new Campo(`Sem ${campo}`);
    return null;
  }
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) >= VALOR_MAXIMO)
    throw new Campo(`${campo} não é um valor`);
  return v;
};
var data = (o, campo) => {
  const v = o[campo];
  if (v === null || v === undefined || v === "")
    throw new Campo(`Sem ${campo}`);
  if (!dataValida(v))
    throw new Campo(`${campo} não é uma data (AAAA-MM-DD)`);
  return v;
};
var dataHora = (o, campo) => {
  const v = o[campo];
  if (v === null || v === undefined || v === "")
    return null;
  const m = typeof v === "string" ? DATA_HORA.exec(v) : null;
  if (!m || !dataValida(m[1]))
    throw new Campo(`${campo} não é data e hora`);
  return v;
};
var conferirParcela = (bruta) => {
  if (typeof bruta !== "object" || bruta === null || Array.isArray(bruta))
    throw new Campo("Não é uma parcela");
  const o = bruta;
  const id = texto(o, "id", true);
  const m = ID.exec(id);
  if (!m)
    throw new Campo("id fora do formato empresa-NumMovimento");
  const empresa = inteiro(o, "empresa", true);
  if (String(empresa) !== String(Number(m[1])))
    throw new Campo(`A empresa ${empresa} não é a do id`);
  const loja = texto(o, "loja", true);
  if (!LOJAS_DA_CONFERENCIA.includes(loja))
    throw new Campo(`Loja desconhecida: ${loja}`);
  const parcela = inteiro(o, "parcela", true);
  if (parcela < 1)
    throw new Campo("parcela começa em 1");
  return {
    id,
    loja,
    empresa,
    departamento: texto(o, "departamento"),
    maquininha_rsys: texto(o, "maquininha_rsys", true),
    forma_pagamento: texto(o, "forma_pagamento"),
    bandeira: texto(o, "bandeira"),
    tipo: texto(o, "tipo"),
    autorizacao: texto(o, "autorizacao"),
    data_venda: data(o, "data_venda"),
    lancado_em: dataHora(o, "lancado_em"),
    valor_venda: valor(o, "valor_venda"),
    parcelas: inteiro(o, "parcelas"),
    parcela,
    valor_parcela: valor(o, "valor_parcela", true),
    vencimento: data(o, "vencimento"),
    taxa: valor(o, "taxa"),
    lancamento_caixa: inteiro(o, "lancamento_caixa"),
    duplicata: texto(o, "duplicata"),
    nf: inteiro(o, "nf"),
    serie: texto(o, "serie"),
    pedido: inteiro(o, "pedido"),
    usuario_rsys: inteiro(o, "usuario_rsys"),
    aviso_rsys: texto(o, "aviso_rsys")
  };
};
var conferirLote = (corpo) => {
  if (typeof corpo !== "object" || corpo === null || Array.isArray(corpo)) {
    return { ok: false, status: 400, erro: 'O corpo tem que ser { "parcelas": [...], "removidas": [...] }.' };
  }
  const { parcelas = [], removidas = [] } = corpo;
  if (!Array.isArray(parcelas) || !Array.isArray(removidas)) {
    return { ok: false, status: 400, erro: '"parcelas" e "removidas" têm que ser listas.' };
  }
  if (parcelas.length > LIMITE_DO_LOTE) {
    return { ok: false, status: 413, erro: `Lote com ${parcelas.length} parcelas: o limite é ${LIMITE_DO_LOTE}.` };
  }
  if (removidas.length > LIMITE_DE_REMOVIDAS) {
    return { ok: false, status: 413, erro: `${removidas.length} removidas: o limite é ${LIMITE_DE_REMOVIDAS}.` };
  }
  const recusadas = [];
  const idsRemovidos = new Set;
  for (const r of removidas) {
    if (typeof r === "string" && ID.test(r))
      idsRemovidos.add(r);
    else
      recusadas.push({ id: typeof r === "string" ? r : null, motivo: "Removida com id fora do formato empresa-NumMovimento" });
  }
  const porId = new Map;
  for (const bruta of parcelas) {
    try {
      const p = conferirParcela(bruta);
      if (idsRemovidos.has(p.id)) {
        recusadas.push({ id: p.id, motivo: 'Também está em "removidas": a remoção vale' });
        continue;
      }
      porId.delete(p.id);
      porId.set(p.id, p);
    } catch (e) {
      if (!(e instanceof Campo))
        throw e;
      const id = bruta?.id;
      recusadas.push({ id: typeof id === "string" ? id : null, motivo: e.message });
    }
  }
  return { ok: true, lote: { parcelas: [...porId.values()], removidas: [...idsRemovidos], recusadas } };
};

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

// src/servidor/funcaoReceberParcelasCartao.ts
var mesmaChave = (recebida, certa) => {
  const a = new TextEncoder().encode(recebida);
  const b = new TextEncoder().encode(certa);
  let diferenca = a.length ^ b.length;
  for (let i = 0;i < Math.max(a.length, b.length); i++)
    diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diferenca === 0;
};
Deno.serve(async (req) => {
  if (req.method !== "POST")
    return responder({ erro: "Use POST." }, 405);
  const chave = Deno.env.get("CARTOES_API_CHAVE");
  if (!chave || !mesmaChave(req.headers.get("x-chave") ?? "", chave)) {
    return responder({ erro: "Não autorizado." }, 401);
  }
  let corpo;
  try {
    corpo = await req.json();
  } catch {
    return responder({ erro: "O corpo não é JSON." }, 400);
  }
  const conferido = conferirLote(corpo);
  if (!conferido.ok)
    return responder({ erro: conferido.erro }, conferido.status);
  const { parcelas, removidas, recusadas } = conferido.lote;
  try {
    const servico = chaveDeServico();
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/cartoes_receber_parcelas`, {
      method: "POST",
      headers: { apikey: servico, Authorization: `Bearer ${servico}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_parcelas: parcelas, p_removidas: removidas })
    });
    if (!r.ok) {
      const erro = await r.json().catch(() => ({}));
      throw new Error(`Gravação das parcelas: ${r.status} ${erro.code ?? "sem código"}`);
    }
    const [gravado] = await r.json();
    const resultado = { gravadas: gravado?.gravadas ?? 0, removidas: gravado?.removidas ?? 0, recusadas };
    console.log("Parcelas recebidas:", JSON.stringify({ ...resultado, recusadas: recusadas.length }));
    return responder(resultado);
  } catch (e) {
    console.error("Recebimento das parcelas falhou:", e instanceof Error ? e.message : e);
    return responder({ erro: "A gravação falhou; nada foi gravado. Mande o lote de novo." }, 500);
  }
});
