// @ts-nocheck
/**
 * GERADO — NÃO EDITE. Fonte: src/servidor/funcaoApurarPonto.ts
 * Para atualizar: bun scripts/gerar-funcao-apurar.ts, e cole este arquivo
 * inteiro em Edge Functions → apurar-ponto → Code.
 */
// src/servicos/escala.ts
var MINUTOS_DIA_UTIL_DA_ESCALA = 8 * 60 + 24;
var HORARIO_DO_SABADO_DA_ESCALA = { entrada: "08:00", saida: "12:00" };
var MINUTOS_DO_SABADO_DA_ESCALA = 4 * 60;
var ENCURTAMENTO_DO_ALMOCO_NA_SEMANA_COM_SABADO = 36;
var INICIO_DA_ESCALA = "2026-12-14";
var ALMOCO_DE_1H36 = "2026-12-15";
var ALMOCO_NOVO = 96;
var ALMOCO_ANTIGO = 90;
var horarioDaPessoaNoDia = (h, dia) => {
  if (dia >= ALMOCO_DE_1H36)
    return h;
  const almoco = h.intervaloSaida && h.intervaloRetorno ? emMinutos(h.intervaloRetorno) - emMinutos(h.intervaloSaida) : 0;
  if (almoco === ALMOCO_NOVO)
    return { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloSaida) + ALMOCO_ANTIGO) };
  if (minutosDoHorario(h) !== MINUTOS_DIA_UTIL_DA_ESCALA)
    return h;
  const SEIS = ALMOCO_NOVO - ALMOCO_ANTIGO;
  if (emMinutos(h.entrada) % 30 === SEIS)
    return { ...h, entrada: deMinutos(emMinutos(h.entrada) - SEIS) };
  if (emMinutos(h.saida) % 30 === 30 - SEIS)
    return { ...h, saida: deMinutos(emMinutos(h.saida) + SEIS) };
  if (h.intervaloRetorno && emMinutos(h.intervaloRetorno) % 30 === SEIS) {
    return { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloRetorno) - SEIS) };
  }
  return h;
};
var emMinutos = (hora) => {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
};
var deMinutos = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
var diaDaSemana = (dia) => {
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
};
var segundaDaSemana = (dia) => {
  const [a, m, d] = dia.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  data.setUTCDate(data.getUTCDate() - (data.getUTCDay() + 6) % 7);
  return data.toISOString().slice(0, 10);
};
var minutosDoHorario = (h) => emMinutos(h.saida) - emMinutos(h.entrada) - (h.intervaloSaida && h.intervaloRetorno ? emMinutos(h.intervaloRetorno) - emMinutos(h.intervaloSaida) : 0);
var semanaComSabado = (diasDaPessoa, dia) => {
  const segunda = segundaDaSemana(dia);
  return diasDaPessoa.some((d) => diaDaSemana(d.dia) === 6 && segundaDaSemana(d.dia) === segunda && (d.codigo === "trabalha" || d.codigo === "meio_periodo"));
};
var diaComum = () => null;
var calendarioPelosFeriados = (feriadoNoDia) => (dia) => feriadoNoDia(dia)?.minutosPrevistos ?? null;
var codigoNoDia = (d, calendario) => calendario(d.dia) === 0 ? "feriado" : d.codigo;
var diaNoPadrao = (pessoa, dia) => {
  if (pessoa.fazRodizio || dia < INICIO_DA_ESCALA)
    return null;
  const semana = diaDaSemana(dia);
  if (semana < 1 || semana > 6)
    return null;
  return { colaboradorId: pessoa.colaboradorId, dia, codigo: semana === 6 ? "folga" : "trabalha" };
};
var jornadaDaEscala = (pessoa, diasDaPessoa, dia, calendario = diaComum) => {
  const doDia = diasDaPessoa.find((d) => d.dia === dia) ?? diaNoPadrao(pessoa, dia);
  if (!doDia)
    return null;
  const codigo = codigoNoDia(doDia, calendario);
  const util = diaDaSemana(dia) >= 1 && diaDaSemana(dia) <= 5;
  const h = horarioDaPessoaNoDia(pessoa.horario, dia);
  const diaInteiro = minutosDoHorario(h);
  if (codigo === "feriado" || codigo === "ferias" || codigo === "falta" || codigo === "nao_se_aplica") {
    return { codigo, horario: null, previstoMinutos: 0 };
  }
  if (codigo === "folga") {
    if (!util || pessoa.fazRodizio)
      return { codigo, horario: null, previstoMinutos: 0 };
    return { codigo, horario: null, previstoMinutos: Math.min(diaInteiro, calendario(dia) ?? diaInteiro) };
  }
  if (codigo === "meio_periodo" || codigo === "trabalha" && diaDaSemana(dia) === 6) {
    return { codigo, horario: { ...HORARIO_DO_SABADO_DA_ESCALA }, previstoMinutos: MINUTOS_DO_SABADO_DA_ESCALA };
  }
  if (pessoa.fazRodizio && h.intervaloSaida && h.intervaloRetorno && semanaComSabado(diasDaPessoa, dia)) {
    const curto = { ...h, intervaloRetorno: deMinutos(emMinutos(h.intervaloRetorno) - ENCURTAMENTO_DO_ALMOCO_NA_SEMANA_COM_SABADO) };
    return { codigo, horario: curto, previstoMinutos: minutosDoHorario(curto) };
  }
  return { codigo, horario: { ...h }, previstoMinutos: diaInteiro };
};

// src/servicos/escalaVigente.ts
var registros = new Map;
var inicioDe = (p) => p.desde ?? "";
var registrarEscala = (pessoas, dias) => {
  const novos = new Map;
  for (const pessoa of pessoas) {
    const r = novos.get(pessoa.colaboradorId) ?? { periodos: [], dias: [], porDia: new Set };
    r.periodos.push(pessoa);
    novos.set(pessoa.colaboradorId, r);
  }
  for (const r of novos.values())
    r.periodos.sort((a, b) => inicioDe(a).localeCompare(inicioDe(b)));
  for (const d of dias) {
    const r = novos.get(d.colaboradorId);
    if (!r)
      continue;
    r.dias.push(d);
    r.porDia.add(d.dia);
  }
  registros = novos;
};
var periodoNoDia = (r, dia) => {
  if (!r)
    return null;
  let vigente = null;
  for (const p of r.periodos)
    if (inicioDe(p) <= dia)
      vigente = p;
  return vigente && !vigente.fora ? vigente : null;
};
var estaNaEscala = (colaboradorId, dia) => {
  if (!colaboradorId || !dia)
    return false;
  const r = registros.get(colaboradorId);
  const p = periodoNoDia(r, dia);
  return !!p && (r.porDia.has(dia) || !!diaNoPadrao(p, dia));
};
var jornadaDaEscalaDe = (colaboradorId, dia, calendario) => {
  if (!estaNaEscala(colaboradorId, dia))
    return null;
  const r = registros.get(colaboradorId);
  return jornadaDaEscala(periodoNoDia(r, dia), r.dias, dia, calendario);
};
var turnoDaEscala = (colaboradorId, dia) => {
  if (!colaboradorId || !dia || !estaNaEscala(colaboradorId, dia))
    return null;
  const semana = diaDaSemana(dia);
  if (semana < 1 || semana > 5)
    return null;
  const j = jornadaDaEscalaDe(colaboradorId, dia);
  if (!j?.horario)
    return null;
  const h = j.horario;
  return {
    chave: "ESCALA",
    nome: `Escala · ${h.entrada} às ${h.saida}`,
    entrada: h.entrada,
    saida: h.saida,
    ...h.intervaloSaida && h.intervaloRetorno ? { intervalo: { saida: h.intervaloSaida, retorno: h.intervaloRetorno, desconta: true } } : {},
    perfil: "integral",
    sabado: true
  };
};

// src/tipos.ts
var NIVEL_COLABORADOR = 1;
var NIVEL_LIDER_SETOR = 2;
var NIVEL_GERENTE = 3;
var NIVEL_DIRETORIA = 4;
var NIVEL_TI = 5;
var TURNOS = [
  {
    chave: "A",
    nome: "Turno A · 07:30 às 17:30",
    entrada: "07:30",
    saida: "17:30",
    intervalo: { saida: "12:30", retorno: "14:06", desconta: true },
    perfil: "integral",
    sabado: true,
    unidades: "matriz"
  },
  {
    chave: "B",
    nome: "Turno B · 08:30 às 18:30",
    entrada: "08:30",
    saida: "18:30",
    intervalo: { saida: "11:00", retorno: "12:36", desconta: true },
    perfil: "integral",
    sabado: true,
    unidades: "matriz"
  },
  {
    chave: "C",
    nome: "Turno C · 08:00 às 18:00 · filiais",
    entrada: "08:00",
    saida: "18:00",
    intervalo: { saida: "11:00", retorno: "12:36", desconta: true, livre: true },
    perfil: "integral",
    sabado: true,
    unidades: "filiais"
  },
  {
    chave: "D",
    nome: "Turno D · 08:30 às 18:30 · filiais",
    entrada: "08:30",
    saida: "18:30",
    intervalo: { saida: "12:30", retorno: "14:06", desconta: true, livre: true },
    perfil: "integral",
    sabado: true,
    unidades: "filiais"
  },
  {
    chave: "E0",
    nome: "Estágio · 6h direto (turno a definir)",
    entrada: "07:30",
    saida: "13:30",
    perfil: "estagio",
    sabado: false
  },
  {
    chave: "E1",
    nome: "Estágio manhã · 07:30 às 13:30 · 6h",
    entrada: "07:30",
    saida: "13:30",
    intervalo: { saida: "10:30", retorno: "10:45", desconta: false },
    perfil: "estagio",
    sabado: false
  },
  {
    chave: "E2",
    nome: "Estágio escola · 07:30 às 12:30 · 5h",
    entrada: "07:30",
    saida: "12:30",
    perfil: "estagio",
    sabado: true
  },
  {
    chave: "E3",
    nome: "Estágio tarde · 13:00 às 18:00 · 5h",
    entrada: "13:00",
    saida: "18:00",
    intervalo: { saida: "15:30", retorno: "15:45", desconta: false },
    perfil: "estagio",
    sabado: true
  }
];
var FIM_DOS_10_MINUTOS = "2026-12-01";
var HORARIOS_COM_OS_10_MINUTOS = {
  A: { nome: "Turno A · 07:30 às 17:10", entrada: "07:30", saida: "17:10" },
  B: { nome: "Turno B · 08:20 às 18:00", entrada: "08:20", saida: "18:00" },
  C: { nome: "Turno C · 08:00 às 17:40 · filiais", entrada: "08:00", saida: "17:40" },
  D: { nome: "Turno D · 08:20 às 18:00 · filiais", entrada: "08:20", saida: "18:00" }
};
var TURNOS_SEM_OS_10_MINUTOS_DESDE_DEZEMBRO = Object.keys(HORARIOS_COM_OS_10_MINUTOS);
var MEIA_HORA_A_MAIS = "2026-12-14";
var HORARIOS_DE_01_A_13_DE_DEZEMBRO = {
  A: { nome: "Turno A · 07:30 às 17:00", entrada: "07:30", saida: "17:00" },
  B: { nome: "Turno B · 08:30 às 18:00", entrada: "08:30", saida: "18:00" },
  C: { nome: "Turno C · 08:00 às 17:30 · filiais", entrada: "08:00", saida: "17:30" },
  D: { nome: "Turno D · 08:30 às 18:00 · filiais", entrada: "08:30", saida: "18:00" }
};
var temASaidaSemAMeiaHora = (data) => !!data && data < MEIA_HORA_A_MAIS;
var ALMOCO_DE_1H30 = {
  A: { saida: "12:30", retorno: "14:00", desconta: true },
  B: { saida: "11:00", retorno: "12:30", desconta: true },
  C: { saida: "11:00", retorno: "12:30", desconta: true, livre: true },
  D: { saida: "12:30", retorno: "14:00", desconta: true, livre: true }
};
var temOAlmocoDe1h30 = (data) => !!data && data < ALMOCO_DE_1H36;
var temOs10Minutos = (data) => !!data && data < FIM_DOS_10_MINUTOS;
var TURNO_SABADO = { entrada: "08:00", saida: "12:00" };
var INICIO_DA_COBRANCA_DE_FALTAS = "2026-10-01";
var INICIO_DO_FERIADO_EM_DOBRO = "2026-12-08";
var inicioDoPontoDe = (c) => {
  const admissao = c?.dataAdmissao || "";
  const desde = c?.pontoDesde || "";
  return admissao > desde ? admissao : desde;
};
var emMinutos2 = (hora) => {
  const [h, m] = hora.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};
var minutosDoTurno = (turno) => {
  const permanencia = emMinutos2(turno.saida) - emMinutos2(turno.entrada);
  if (!turno.intervalo || !turno.intervalo.desconta)
    return permanencia;
  return permanencia - (emMinutos2(turno.intervalo.retorno) - emMinutos2(turno.intervalo.saida));
};
var minutosPausaDoTurno = (turno) => {
  if (!turno.intervalo || turno.intervalo.desconta)
    return 0;
  return emMinutos2(turno.intervalo.retorno) - emMinutos2(turno.intervalo.saida);
};
var turnosDoPerfil = (ehEstagio) => TURNOS.filter((t) => t.perfil === (ehEstagio ? "estagio" : "integral"));
var turnoDe = (colaboradorDeHoje, data) => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  const daEscala = turnoDaEscala(colaborador?.id, data);
  if (daEscala)
    return daEscala;
  if (colaborador?.turno === TURNO_PROPRIO && colaborador.horarioProprio) {
    const naData = horarioProprioNaData(colaborador.horarioProprio, data);
    if (!problemaNoHorarioProprio(naData))
      return turnoDoHorarioProprio(naData, ehDeEstagio(colaborador));
  }
  const doPerfil = turnosDoPerfil(ehDeEstagio(colaborador));
  const turno = doPerfil.find((t) => t.chave === colaborador?.turno) || doPerfil[0];
  const antigo = temOs10Minutos(data) ? HORARIOS_COM_OS_10_MINUTOS[turno.chave] : temASaidaSemAMeiaHora(data) ? HORARIOS_DE_01_A_13_DE_DEZEMBRO[turno.chave] : undefined;
  const almoco = temOAlmocoDe1h30(data) ? ALMOCO_DE_1H30[turno.chave] : undefined;
  return antigo || almoco ? { ...turno, ...antigo, ...almoco ? { intervalo: almoco } : {} } : turno;
};
var relogioDoHorario = (h) => ({
  entrada: h.entrada,
  saida: h.saida,
  ...h.intervaloSaida && h.intervaloRetorno ? { intervaloSaida: h.intervaloSaida, intervaloRetorno: h.intervaloRetorno } : {}
});
var horarioProprioNaData = (h, data) => {
  if (!data || !h.anteriores?.length)
    return h;
  const valeu = [...h.anteriores].sort((x, y) => x.ate.localeCompare(y.ate)).find((a) => data <= a.ate);
  return valeu ? relogioDoHorario(valeu) : h;
};
var contratoDe = (c) => ({
  cargo: c.cargo ?? "",
  setor: c.setor ?? "",
  turno: c.turno,
  cargaHorariaDiariaMinutos: c.cargaHorariaDiariaMinutos ?? undefined,
  cargaSemanalMinutos: c.cargaSemanalMinutos ?? undefined,
  trabalhaSabado: c.trabalhaSabado ?? undefined,
  temIntervalo: c.temIntervalo ?? undefined,
  horarioProprio: c.horarioProprio
});
var fichaNaData = (colaborador, data) => {
  if (!colaborador || !data || !colaborador.contratosAnteriores?.length)
    return colaborador;
  const valeu = [...colaborador.contratosAnteriores].sort((a, b) => a.ate.localeCompare(b.ate)).find((a) => data <= a.ate);
  if (!valeu)
    return colaborador;
  const { ate: _ate, ...contrato } = valeu;
  return { ...colaborador, ...contratoDe(contrato), contratosAnteriores: undefined };
};
var TURNO_PROPRIO = "P";
var PAUSA_QUE_NAO_DESCONTA_MINUTOS = 15;
var HORA_VALIDA = /^([01]\d|2[0-3]):[0-5]\d$/;
var problemaNoHorarioProprio = (h) => {
  if (!h?.entrada || !HORA_VALIDA.test(h.entrada))
    return "Informe a entrada (HH:MM).";
  if (!h.saida || !HORA_VALIDA.test(h.saida))
    return "Informe a saída (HH:MM).";
  const temSaida = !!h.intervaloSaida;
  const temRetorno = !!h.intervaloRetorno;
  if (temSaida !== temRetorno)
    return "Informe a saída e a volta do intervalo — ou nenhuma das duas.";
  if (temSaida && (!HORA_VALIDA.test(h.intervaloSaida) || !HORA_VALIDA.test(h.intervaloRetorno))) {
    return "Horário do intervalo inválido (HH:MM).";
  }
  const ordem = [h.entrada, ...temSaida ? [h.intervaloSaida, h.intervaloRetorno] : [], h.saida].map(emMinutos2);
  for (let i = 1;i < ordem.length; i++) {
    if (ordem[i] <= ordem[i - 1]) {
      return temSaida ? "Os horários têm de seguir a ordem: entrada, saída para o intervalo, volta, saída." : "A saída tem de ser depois da entrada.";
    }
  }
  return null;
};
var turnoDoHorarioProprio = (h, ehEstagio) => {
  const intervalo = h.intervaloSaida && h.intervaloRetorno ? {
    saida: h.intervaloSaida,
    retorno: h.intervaloRetorno,
    desconta: emMinutos2(h.intervaloRetorno) - emMinutos2(h.intervaloSaida) > PAUSA_QUE_NAO_DESCONTA_MINUTOS
  } : undefined;
  return {
    chave: TURNO_PROPRIO,
    nome: `Horário próprio · ${h.entrada} às ${h.saida}`,
    entrada: h.entrada,
    saida: h.saida,
    intervalo,
    perfil: ehEstagio ? "estagio" : "integral",
    sabado: !ehEstagio
  };
};
var MINUTOS_SABADO = emMinutos2(TURNO_SABADO.saida) - emMinutos2(TURNO_SABADO.entrada);
var JORNADA_CLT_DIA_UTIL = 8 * 60;
var compensacaoDoSabadoDe = (colaboradorDeHoje, data) => {
  if (!temOs10Minutos(data))
    return 0;
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  if (colaborador?.cargaHorariaDiariaMinutos != null)
    return 0;
  const turno = turnoDe(colaborador, data);
  if (turno.perfil !== "integral")
    return 0;
  return Math.max(0, minutosDoTurno(turno) - JORNADA_CLT_DIA_UTIL);
};
var CARGA_HORARIA_PADRAO_MINUTOS = JORNADA_CLT_DIA_UTIL;
var MINUTOS_SEMANA_PADRAO = CARGA_HORARIA_PADRAO_MINUTOS * 5 + MINUTOS_SABADO;
var MINUTOS_SEMANA_ESTAGIO = 30 * 60;
var MINUTOS_DIA_ESTAGIO = 6 * 60;
var ehDeEstagio = (colaborador) => (colaborador?.setor || "").toLowerCase().includes("está") || (colaborador?.setor || "").toLowerCase().includes("esta") || (colaborador?.cargo || "").toLowerCase().includes("estagi");
var minutosDeDiaUtilDe = (colaborador, data) => {
  const naData = fichaNaData(colaborador, data);
  return naData?.cargaHorariaDiariaMinutos != null ? naData.cargaHorariaDiariaMinutos : minutosDoTurno(turnoDe(naData, data)) - compensacaoDoSabadoDe(naData, data);
};
var cargaSemanalDe = (colaboradorDeHoje, data) => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  if (colaborador?.cargaSemanalMinutos != null) {
    return colaborador.cargaSemanalMinutos;
  }
  const uteis = minutosDeDiaUtilDe(colaborador, data) * 5;
  return uteis + (trabalhaNoSabado(colaborador, data) ? MINUTOS_SABADO : 0);
};
var trabalhaNoSabado = (colaboradorDeHoje, data) => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  return colaborador?.trabalhaSabado ?? turnoDe(colaborador, data).sabado;
};
var temIntervaloNoDia = (colaboradorDeHoje, data) => {
  const colaborador = fichaNaData(colaboradorDeHoje, data);
  return colaborador?.temIntervalo ?? !!turnoDe(colaborador, data).intervalo?.desconta;
};
var TOLERANCIA_PONTO_PADRAO_MINUTOS = 10;
var TOLERANCIA_POR_MARCACAO_PADRAO_MINUTOS = 5;
var TOLERANCIA_INTERVALO_PADRAO_MINUTOS = 5;
var ORDEM_MARCACOES = [
  "entrada",
  "saida_almoco",
  "retorno_almoco",
  "saida"
];
var SITUACAO_POR_TIPO = {
  atestado: "abonado_atestado",
  falta_justificada: "falta_justificada",
  comparecimento: "comparecimento",
  folga_sabado: "folga",
  ferias: "ferias",
  outro: "abonado_outro"
};
var SITUACOES_DE_DESCANSO = ["folga", "ferias", "afastado"];
var ehDescanso = (situacao) => SITUACOES_DE_DESCANSO.includes(situacao);
var afastamentoEm = (lista, colaboradorId, data) => lista.find((a) => a.colaboradorId === colaboradorId && data >= a.inicio && (!a.fim || data <= a.fim));
var minutosComSinal = (ajuste) => {
  if (ajuste.tipo === "dia_incompleto")
    return 0;
  return ajuste.tipo === "debito" ? -ajuste.minutos : ajuste.minutos;
};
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

// src/servicos/toleranciaDoPonto.ts
var abaterPausa = (diferenca, pausa) => diferenca < 0 ? diferenca + Math.min(pausa, -diferenca) : diferenca;
function aplicarTolerancia(dados) {
  const { batidas, esperados, diferenca, pausa, jornadaFechada, limites } = dados;
  if (!jornadaFechada)
    return { saldoApurado: 0, modo: "sem_jornada" };
  if (!esperados) {
    const bruto = abaterPausa(diferenca, pausa);
    return { saldoApurado: Math.abs(bruto) <= limites.diaria ? 0 : bruto, modo: "dia" };
  }
  let neutralizado = 0;
  const resultado = { saldoApurado: 0, modo: "marcacoes" };
  if (esperados.entrada !== undefined && esperados.saida !== undefined && batidas.entrada !== null && batidas.saida !== null) {
    const efeitoEntrada = esperados.entrada - batidas.entrada;
    const efeitoSaida = batidas.saida - esperados.saida;
    const tolerado = Math.abs(efeitoEntrada) <= limites.porMarcacao && Math.abs(efeitoSaida) <= limites.porMarcacao && Math.abs(efeitoEntrada) + Math.abs(efeitoSaida) <= limites.diaria;
    if (tolerado)
      neutralizado += efeitoEntrada + efeitoSaida;
    resultado.entradaESaida = { efeitoEntrada, efeitoSaida, tolerado };
  }
  if (esperados.saida_almoco !== undefined && esperados.retorno_almoco !== undefined && batidas.saidaAlmoco !== null && batidas.retornoAlmoco !== null) {
    const variacaoSaida = batidas.saidaAlmoco - esperados.saida_almoco;
    const variacaoRetorno = batidas.retornoAlmoco - esperados.retorno_almoco;
    const variacao = Math.abs(variacaoSaida) + Math.abs(variacaoRetorno);
    const efeito = esperados.retorno_almoco - esperados.saida_almoco - (batidas.retornoAlmoco - batidas.saidaAlmoco);
    const tolerado = variacao <= limites.intervalo;
    if (tolerado)
      neutralizado += efeito;
    resultado.intervalo = {
      variacaoSaida,
      variacaoRetorno,
      variacao,
      efeito,
      tolerado,
      reducaoMinutos: tolerado ? 0 : Math.max(0, efeito)
    };
  }
  const relogio = abaterPausa(diferenca, pausa);
  if (Math.abs(relogio) <= limites.diaria) {
    resultado.saldoApurado = 0;
    return resultado;
  }
  const calculado = abaterPausa(diferenca - neutralizado, pausa);
  resultado.saldoApurado = relogio >= 0 ? Math.min(Math.max(calculado, 0), relogio) : Math.max(Math.min(calculado, 0), relogio);
  return resultado;
}

// src/servicos/feriadosNacionais.ts
var emTexto = (ano, mes, dia) => `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
var domingoDePascoa = (ano) => {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = (h + l - 7 * m + 114) % 31 + 1;
  return new Date(ano, mes - 1, dia, 12);
};
var deslocar = (base, dias) => {
  const d = new Date(base);
  d.setDate(d.getDate() + dias);
  return emTexto(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
var feriadosNacionaisDe = (ano) => {
  const pascoa = domingoDePascoa(ano);
  const lista = [
    { data: emTexto(ano, 1, 1), nome: "Confraternização Universal", minutosPrevistos: 0 },
    { data: deslocar(pascoa, -47), nome: "Carnaval", minutosPrevistos: 0 },
    { data: deslocar(pascoa, -2), nome: "Sexta-feira Santa", minutosPrevistos: 0 },
    { data: emTexto(ano, 4, 21), nome: "Tiradentes", minutosPrevistos: 0 },
    { data: emTexto(ano, 5, 1), nome: "Dia do Trabalho", minutosPrevistos: 0 },
    { data: deslocar(pascoa, 60), nome: "Corpus Christi", minutosPrevistos: 0 },
    { data: emTexto(ano, 9, 7), nome: "Independência do Brasil", minutosPrevistos: 0 },
    { data: emTexto(ano, 10, 12), nome: "Nossa Senhora Aparecida", minutosPrevistos: 0 },
    { data: emTexto(ano, 11, 2), nome: "Finados", minutosPrevistos: 0 },
    { data: emTexto(ano, 11, 15), nome: "Proclamação da República", minutosPrevistos: 0 },
    { data: emTexto(ano, 11, 20), nome: "Consciência Negra", minutosPrevistos: 0 },
    { data: emTexto(ano, 12, 25), nome: "Natal", minutosPrevistos: 0 }
  ];
  return lista.sort((a, b) => a.data.localeCompare(b.data));
};
var VESPERAS = [
  { mesDia: "12-24", nome: "Véspera de Natal (8h às 12h)" },
  { mesDia: "12-31", nome: "Véspera de Ano-Novo (8h às 12h)" }
];
var MINUTOS_DA_VESPERA = 4 * 60;
var vesperaEm = (data) => {
  const v = VESPERAS.find(({ mesDia }) => data.slice(5) === mesDia);
  return v && { data, nome: v.nome, minutosPrevistos: MINUTOS_DA_VESPERA };
};
var ehVespera = (data) => !!vesperaEm(data);

// src/servicos/apuracaoDoDia.ts
var calendarioPara = (colaborador) => calendarioPelosFeriados((dia) => fonte.feriadoEm(dia, colaborador.loja));
var SEM_FONTE = new Proxy({}, {
  get: () => {
    throw new Error("Regras do ponto sem fonte de dados: chame usarFonteDaApuracao antes.");
  }
});
var fonte = SEM_FONTE;
var usarFonteDaApuracao = (nova) => {
  fonte = nova;
};
var RELOGIO_DA_LOJA = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});
var minutosEmBrasilia = (horarioIso) => {
  const partes = RELOGIO_DA_LOJA.formatToParts(new Date(horarioIso));
  const h = Number(partes.find((p) => p.type === "hour")?.value);
  const m = Number(partes.find((p) => p.type === "minute")?.value);
  return h * 60 + m;
};
var hojeEmBrasilia = (agora = new Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
var paraDataLocal = (data) => {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
};
var deDataLocal = (data) => {
  const [ano, mes, dia] = data.split("-").map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1, 12, 0, 0);
};
var listarDatasDoPeriodo = (dataInicio, dataFim) => {
  const datas = [];
  const fim = deDataLocal(dataFim);
  let atual = deDataLocal(dataInicio);
  let limite = 0;
  while (atual <= fim && limite < 400) {
    datas.push(paraDataLocal(atual));
    atual = new Date(atual.getFullYear(), atual.getMonth(), atual.getDate() + 1, 12);
    limite++;
  }
  return datas;
};
var ehDiaDeFolga = (data) => deDataLocal(data).getDay() === 0;
var ehSabado = (data) => deDataLocal(data).getDay() === 6;
var situacaoEfetiva = (colaboradorId, data) => {
  const situacao = fonte.situacaoDoDia(colaboradorId, data);
  if (situacao === "folga" && fonte.marcacoesDoDia(colaboradorId, data).length > 0)
    return "normal";
  return situacao;
};
var folgouNoSabado = (colaboradorId, data) => ehSabado(data) && situacaoEfetiva(colaboradorId, data) === "folga";
var marcacoesEsperadas = (data, colaborador) => {
  if (colaborador && situacaoEfetiva(colaborador.id, data) !== "normal")
    return [];
  const feriado = fonte.feriadoEm(data, colaborador?.loja);
  if (feriado && feriado.minutosPrevistos === 0)
    return [];
  if (colaborador) {
    const daEscala = jornadaDaEscalaDe(colaborador.id, data, calendarioPara(colaborador));
    if (daEscala) {
      if (!daEscala.horario)
        return [];
      return daEscala.horario.intervaloSaida ? ORDEM_MARCACOES : ["entrada", "saida"];
    }
  }
  if (feriado)
    return ["entrada", "saida"];
  if (ehDiaDeFolga(data))
    return [];
  if (ehSabado(data)) {
    if (colaborador && !trabalhaNoSabado(colaborador, data))
      return [];
    return ["entrada", "saida"];
  }
  if (colaborador && !temIntervaloNoDia(colaborador, data))
    return ["entrada", "saida"];
  return ORDEM_MARCACOES;
};
var cargaPrevistaEmMinutos = (colaborador, data) => {
  if (ehDiaDeFolga(data))
    return 0;
  if (colaborador) {
    const situacao = situacaoEfetiva(colaborador.id, data);
    if (situacao !== "normal" && (ehDescanso(situacao) || fonte.marcacoesDoDia(colaborador.id, data).length === 0)) {
      return 0;
    }
  }
  const feriado = fonte.feriadoEm(data, colaborador?.loja);
  if (feriado && feriado.minutosPrevistos === 0)
    return 0;
  if (colaborador) {
    const daEscala = jornadaDaEscalaDe(colaborador.id, data, calendarioPara(colaborador));
    if (daEscala)
      return daEscala.previstoMinutos;
  }
  if (feriado)
    return feriado.minutosPrevistos;
  if (ehSabado(data)) {
    if (!trabalhaNoSabado(colaborador, data))
      return 0;
    const turno = turnoDe(colaborador, data);
    if (turno.perfil !== "estagio")
      return MINUTOS_SABADO;
    const uteis = minutosDeDiaUtilDe(colaborador, data) * 5;
    return Math.min(MINUTOS_SABADO, Math.max(0, cargaSemanalDe(colaborador, data) - uteis));
  }
  return minutosDeDiaUtilDe(colaborador, data);
};
var compensacaoEsperadaDoDia = (colaborador, data) => {
  if (!colaborador || ehDiaDeFolga(data) || ehSabado(data))
    return 0;
  if (fonte.feriadoEm(data, colaborador.loja))
    return 0;
  return compensacaoDoSabadoDe(colaborador, data);
};
var horariosEsperadosDoDia = (colaborador, data) => {
  const esperadas = marcacoesEsperadas(data, colaborador);
  if (esperadas.length === 0)
    return null;
  const emMinutos = (hora) => {
    const [h, m] = hora.split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const turno = turnoDe(colaborador, data);
  const horarios = ehSabado(data) ? esperadas.length === 2 ? {
    entrada: emMinutos(TURNO_SABADO.entrada),
    saida: emMinutos(TURNO_SABADO.saida)
  } : {} : esperadas.length === 4 && turno.intervalo ? {
    entrada: emMinutos(turno.entrada),
    saida_almoco: emMinutos(turno.intervalo.saida),
    retorno_almoco: emMinutos(turno.intervalo.retorno),
    saida: emMinutos(turno.saida)
  } : esperadas.length === 2 ? {
    entrada: emMinutos(turno.entrada),
    saida: emMinutos(turno.saida)
  } : {};
  if (Object.keys(horarios).length === 0)
    return null;
  const implicado = ehSabado(data) ? (horarios.saida ?? 0) - (horarios.entrada ?? 0) : (horarios.saida_almoco ?? 0) - (horarios.entrada ?? 0) + ((horarios.saida ?? 0) - (horarios.retorno_almoco ?? 0));
  if (implicado !== cargaPrevistaEmMinutos(colaborador, data) + compensacaoEsperadaDoDia(colaborador, data)) {
    return null;
  }
  if (!ehSabado(data) && turno.intervalo?.livre && horarios.saida_almoco !== undefined) {
    const duracao = (horarios.retorno_almoco ?? 0) - horarios.saida_almoco;
    const saiu = colaborador ? fonte.marcacoesDoDia(colaborador.id, data).find((r) => r.tipo === "saida_almoco") : undefined;
    if (saiu) {
      horarios.saida_almoco = fonte.minutosDoHorario(saiu.horario);
      horarios.retorno_almoco = horarios.saida_almoco + duracao;
    } else {
      delete horarios.saida_almoco;
      delete horarios.retorno_almoco;
    }
  }
  return horarios;
};
var jornadaDoDia = (colaboradorId, data) => {
  const colaborador = fonte.colaborador(colaboradorId);
  const registros = fonte.marcacoesDoDia(colaboradorId, data);
  const marcacoes = {};
  registros.forEach((r) => {
    marcacoes[r.tipo] = r;
  });
  const minutosDe = (tipo) => {
    const reg = marcacoes[tipo];
    if (!reg)
      return null;
    return fonte.minutosDoHorario(reg.horario);
  };
  const entrada = minutosDe("entrada");
  const saidaAlmoco = minutosDe("saida_almoco");
  const retornoAlmoco = minutosDe("retorno_almoco");
  const saida = minutosDe("saida");
  let minutosIntervalo = 0;
  if (saidaAlmoco !== null && retornoAlmoco !== null && retornoAlmoco > saidaAlmoco) {
    minutosIntervalo = retornoAlmoco - saidaAlmoco;
  }
  let minutosTrabalhados = 0;
  if (entrada !== null && saida !== null && saida > entrada) {
    minutosTrabalhados = saida - entrada - minutosIntervalo;
  }
  const minutosPrevistos = cargaPrevistaEmMinutos(colaborador, data);
  const completa = marcacoesEsperadas(data, colaborador).every((tipo) => !!marcacoes[tipo]);
  const emAndamento = entrada !== null && saida === null;
  const pausa = ehSabado(data) ? 0 : minutosPausaDoTurno(turnoDe(colaborador, data));
  const faltando = minutosPrevistos - minutosTrabalhados;
  const abatidoPelaPausa = minutosTrabalhados > 0 && faltando > 0 ? Math.min(pausa, faltando) : 0;
  const minutosPrevistosEfetivos = minutosPrevistos - abatidoPelaPausa;
  const saldoBrutoMinutos = minutosTrabalhados > 0 ? minutosTrabalhados - minutosPrevistosEfetivos : 0;
  const compensacaoEsperada = compensacaoEsperadaDoDia(colaborador, data);
  const tolerancia = aplicarTolerancia({
    batidas: { entrada, saidaAlmoco, retornoAlmoco, saida },
    esperados: horariosEsperadosDoDia(colaborador, data),
    diferenca: minutosTrabalhados - minutosPrevistos - compensacaoEsperada,
    pausa,
    jornadaFechada: minutosTrabalhados > 0,
    limites: {
      porMarcacao: fonte.tolerancias().porMarcacao,
      diaria: fonte.tolerancias().diaria,
      intervalo: TOLERANCIA_INTERVALO_PADRAO_MINUTOS
    }
  });
  const situacaoDoDia = situacaoEfetiva(colaboradorId, data);
  const abonado = situacaoDoDia !== "normal" && !ehDescanso(situacaoDoDia);
  let saldoMinutos = abonado ? Math.max(0, tolerancia.saldoApurado) : tolerancia.saldoApurado;
  let saldoBrutoDoDia = saldoBrutoMinutos;
  const dobroDoFeriadoMinutos = dobroDoFeriado(colaborador, data, saldoMinutos);
  saldoMinutos += dobroDoFeriadoMinutos;
  const falta = ehFalta(colaborador, data, registros.length, minutosPrevistos);
  if (falta) {
    const decidido = fonte.ajusteDoDia(colaboradorId, data);
    saldoBrutoDoDia = -minutosPrevistos;
    saldoMinutos = decidido && decidido.estado === "aprovado" && decidido.tipo !== "dia_incompleto" ? minutosComSinal(decidido) : -minutosPrevistos;
  }
  return {
    data,
    colaboradorId,
    marcacoes,
    minutosTrabalhados,
    minutosIntervalo,
    minutosPrevistos,
    minutosPrevistosEfetivos,
    abatidoPelaPausa,
    compensacaoMinutos: minutosTrabalhados > 0 && completa ? compensacaoEsperada : 0,
    saldoMinutos,
    dobroDoFeriadoMinutos: falta ? 0 : dobroDoFeriadoMinutos,
    saldoBrutoMinutos: saldoBrutoDoDia,
    tolerancia,
    completa,
    emAndamento,
    falta
  };
};
var dobroDoFeriado = (colaborador, data, saldoDoDia) => {
  if (saldoDoDia <= 0 || data < INICIO_DO_FERIADO_EM_DOBRO || ehVespera(data))
    return 0;
  return fonte.feriadoEm(data, colaborador?.loja) ? saldoDoDia : 0;
};
var ehFalta = (colaborador, data, batidas, minutosPrevistos) => {
  if (batidas > 0 || minutosPrevistos <= 0)
    return false;
  if (colaborador && !fonte.batePonto(colaborador))
    return false;
  if (data >= fonte.hoje() || data < INICIO_DA_COBRANCA_DE_FALTAS)
    return false;
  if (data < inicioDoPontoDe(colaborador))
    return false;
  return true;
};
var decidirApuracao = (colaboradorId, data, opcoes) => {
  const jornada = jornadaDoDia(colaboradorId, data);
  if (!jornada.completa)
    return { acao: "nada" };
  const diferenca = jornada.saldoMinutos;
  const existente = fonte.ajusteDoDia(colaboradorId, data);
  if (diferenca === 0) {
    const precisaReescrever = existente && (existente.estado === "pendente" || !!opcoes.corrigidoPor);
    if (precisaReescrever) {
      return {
        acao: "gravar",
        reescrita: true,
        entrouNaFila: false,
        ajuste: {
          ...existente,
          minutos: 0,
          minutosTrabalhados: jornada.minutosTrabalhados,
          minutosPrevistos: jornada.minutosPrevistos,
          estado: "aprovado",
          origem: opcoes.corrigidoPor ? "correcao_manual" : "tolerancia_automatica",
          aprovadorId: opcoes.corrigidoPor?.id,
          aprovadorNome: opcoes.corrigidoPor?.nome || "Tolerância automática",
          decididoEm: opcoes.agora
        }
      };
    }
    return { acao: "nada" };
  }
  if (existente && existente.estado !== "pendente" && !opcoes.corrigidoPor) {
    return { acao: "nada" };
  }
  const agora = opcoes.agora;
  const ajuste = {
    id: existente?.id || opcoes.novoId(),
    colaboradorId,
    data,
    tipo: diferenca > 0 ? "hora_extra" : "debito",
    minutos: Math.abs(diferenca),
    minutosTrabalhados: jornada.minutosTrabalhados,
    minutosPrevistos: jornada.minutosPrevistos,
    estado: opcoes.corrigidoPor ? "aprovado" : "pendente",
    origem: opcoes.corrigidoPor ? "correcao_manual" : "pendencia",
    aprovadorId: opcoes.corrigidoPor?.id,
    aprovadorNome: opcoes.corrigidoPor?.nome,
    decididoEm: opcoes.corrigidoPor ? agora : undefined,
    motivoColaborador: opcoes.motivo || existente?.motivoColaborador,
    anexoCaminho: opcoes.anexoCaminho || existente?.anexoCaminho,
    observacao: existente?.estado === "pendente" ? existente.observacao : undefined,
    criadoEm: existente?.criadoEm || agora
  };
  return {
    acao: "gravar",
    reescrita: false,
    ajuste,
    entrouNaFila: ajuste.estado === "pendente" && existente?.estado !== "pendente"
  };
};
var decidirLevantamento = (pessoa, data, agora) => {
  if (data >= fonte.hoje())
    return { acao: "nada" };
  const esperadas = marcacoesEsperadas(data, pessoa);
  const jornada = jornadaDoDia(pessoa.id, data);
  const batidas = Object.keys(jornada.marcacoes).length;
  const feitas = esperadas.filter((t) => !!jornada.marcacoes[t]).length;
  if (ehDiaDeFolga(data))
    return { acao: "nada" };
  if (situacaoEfetiva(pessoa.id, data) !== "normal") {
    const doDia = fonte.ajusteDoDia(pessoa.id, data);
    const debitoConfirmado = doDia?.estado === "aprovado" && doDia.tipo === "debito" && doDia.minutos > 0;
    if (doDia && (doDia.estado === "pendente" || debitoConfirmado)) {
      return {
        acao: "resolverPorAusencia",
        ajuste: {
          ...doDia,
          minutos: 0,
          estado: "aprovado",
          aprovadorId: undefined,
          aprovadorNome: "Ausência aprovada",
          decididoEm: agora
        }
      };
    }
    return { acao: "nada" };
  }
  if (esperadas.length === 0)
    return { acao: "nada" };
  const existente = fonte.ajusteDoDia(pessoa.id, data);
  const fechou = batidas > 0 && feitas >= esperadas.length;
  if (fechou) {
    return existente?.tipo === "dia_incompleto" && existente.estado === "pendente" ? { acao: "reapurar" } : { acao: "nada" };
  }
  if (!jornada.falta)
    return { acao: "nada" };
  if (existente?.tipo === "dia_incompleto" && existente.estado === "pendente" && (existente.minutos !== jornada.minutosPrevistos || existente.minutosPrevistos !== jornada.minutosPrevistos)) {
    return {
      acao: "corrigirFalta",
      ajuste: {
        ...existente,
        minutos: jornada.minutosPrevistos,
        minutosTrabalhados: jornada.minutosTrabalhados,
        minutosPrevistos: jornada.minutosPrevistos
      }
    };
  }
  if (existente)
    return { acao: "nada" };
  return {
    acao: "criarFalta",
    ajuste: {
      id: `inc-${pessoa.id}-${data}`,
      colaboradorId: pessoa.id,
      data,
      tipo: "dia_incompleto",
      minutos: jornada.minutosPrevistos,
      minutosTrabalhados: jornada.minutosTrabalhados,
      minutosPrevistos: jornada.minutosPrevistos,
      estado: "pendente",
      origem: "pendencia",
      criadoEm: agora
    }
  };
};

// src/servicos/cacheDeLeitura.ts
var CHAVES_COMPRIMIDAS = new Set([
  "conecta_v4_registros_ponto",
  "conecta_v4_ajustes_jornada",
  "conecta_v4_linhas_conversas",
  "conecta_v4_linhas_participantes",
  "conecta_v4_linhas_mensagens",
  "conecta_v4_linhas_leituras"
]);
var cache = new Map;
var indices = new Map;
var vigiados = new WeakSet;

// src/servicos/justificativasCache.ts
var situacaoNaLista = (ausencias, colaboradorId, data, afastamentos = [], diasAbonados = []) => {
  if (afastamentoEm(afastamentos, colaboradorId, data))
    return "afastado";
  const achada = ausencias.find((j) => j.colaboradorId === colaboradorId && j.estado === "aprovada" && data >= j.dataInicio && data <= j.dataFim);
  if (achada)
    return SITUACAO_POR_TIPO[achada.tipo];
  const abonado = diasAbonados.some((d) => d.colaboradorId === colaboradorId && data >= d.dataInicio && data <= d.dataFim);
  return abonado ? "abonado_outro" : "normal";
};

// src/servicos/feriadosMunicipais.ts
var ESTADUAIS_SP = [
  { dia: 9, mes: 7, nome: "Revolução Constitucionalista" }
];
var POR_CIDADE = {
  "Pirassununga - SP": [
    { dia: 6, mes: 8, nome: "Aniversário de Pirassununga" },
    { dia: 8, mes: 12, nome: "Piracema" }
  ],
  "Porto Ferreira - SP": [
    { dia: 20, mes: 1, nome: "São Sebastião" },
    { dia: 29, mes: 7, nome: "Aniversário de Porto Ferreira" }
  ],
  "Santa Cruz das Palmeiras - SP": [
    { dia: 3, mes: 5, nome: "Aniversário de Santa Cruz das Palmeiras" }
  ],
  "Descalvado - SP": [
    { dia: 8, mes: 9, nome: "Aniversário de Descalvado" }
  ],
  "Santa Rita do Passa Quatro - SP": [
    { dia: 22, mes: 5, nome: "Aniversário de Santa Rita do Passa Quatro" }
  ]
};
var emTexto2 = (ano, mes, dia) => `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
var montar = (ano, itens, origem) => itens.map((f) => ({
  data: emTexto2(ano, f.mes, f.dia),
  nome: f.nome,
  minutosPrevistos: f.minutosPrevistos ?? 0,
  origem
}));
var feriadosLocaisDe = (ano, cidade) => {
  const municipais = cidade ? POR_CIDADE[cidade] || [] : [];
  return [
    ...montar(ano, ESTADUAIS_SP, "estadual"),
    ...montar(ano, municipais, "municipal")
  ].sort((a, b) => a.data.localeCompare(b.data));
};
var cidadeDaLoja = (loja, lojas) => {
  if (!loja)
    return;
  return lojas.find((l) => l.nome === loja)?.cidade;
};

// src/servicos/feriadosCache.ts
var feriadoNaLista = (cadastrados, data, loja) => {
  const doDia = cadastrados.filter((f) => f.data === data);
  const cadastrado = doDia.find((f) => f.loja && f.loja === loja) || doDia.find((f) => !f.loja);
  if (cadastrado)
    return cadastrado;
  const ano = Number(data.slice(0, 4));
  if (!Number.isFinite(ano))
    return;
  const cidade = cidadeDaLoja(loja, INFORMACOES_LOJAS);
  const local = feriadosLocaisDe(ano, cidade).find((f) => f.data === data);
  if (local) {
    return {
      id: `${local.origem}-${local.data}`,
      data: local.data,
      nome: local.nome,
      loja,
      minutosPrevistos: local.minutosPrevistos,
      criadoEm: ""
    };
  }
  const nacional = feriadosNacionaisDe(ano).find((f) => f.data === data) ?? vesperaEm(data);
  if (!nacional)
    return;
  return {
    id: `nacional-${nacional.data}`,
    data: nacional.data,
    nome: nacional.nome,
    minutosPrevistos: nacional.minutosPrevistos,
    criadoEm: ""
  };
};

// src/servicos/ferramentas.ts
var FERRAMENTAS = [
  {
    chave: "conversas",
    nome: "Conversas",
    descricao: "Chat individual com os colegas da rede.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "grupos",
    nome: "Grupos e canais",
    descricao: "Canais da loja e da rede.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "compartilhar_whatsapp",
    nome: "Compartilhar no WhatsApp",
    descricao: "Mandar mensagens do chat para fora, pelo WhatsApp do próprio aparelho.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: "É informação saindo da empresa. Fica registrado na Auditoria quem mandou e o quê, mas o envio em si acontece no WhatsApp da pessoa e não volta para cá."
  },
  {
    chave: "ponto",
    nome: "Meu ponto",
    descricao: 'Bater o ponto pelo QR e ver o próprio extrato. Some a aba "Ponto" da barra.',
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR,
    nivelMaximoPadrao: NIVEL_LIDER_SETOR,
    cuidado: "Da gerência para cima não se bate ponto: vem desmarcado de propósito. Marcar devolve a aba para o nível escolhido."
  },
  {
    chave: "eu",
    nome: "Meu perfil",
    descricao: "Foto, presença, dados cadastrais e preferências.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "painel_gestao",
    nome: "Minha Equipe",
    descricao: "Banco de horas, pendências e ficha de quem responde à pessoa. Mostra apenas a equipe dela.",
    area: "gestao",
    nivelPadrao: NIVEL_LIDER_SETOR
  },
  {
    chave: "espelho_equipe",
    nome: "Espelho de ponto da equipe",
    descricao: "O espelho dia a dia de quem responde à pessoa, com correção de horário. Mostra apenas a equipe dela.",
    area: "gestao",
    nivelPadrao: NIVEL_LIDER_SETOR,
    cuidado: "Quem tem isto corrige marcação da própria equipe — registro trabalhista, com autoria e motivo obrigatórios. Apagar batida continua só do RH."
  },
  {
    chave: "escala_folgas",
    nome: "Escala de folgas",
    descricao: "O calendário de folgas de sábado e férias da equipe, com lançamento pela liderança.",
    area: "gestao",
    nivelPadrao: NIVEL_LIDER_SETOR,
    cuidado: "Quem tem isto LANÇA folga e férias já aprovadas para a equipe. O limite de uma folga de sábado por mês continua valendo."
  },
  {
    chave: "aprovar_jornadas",
    nome: "Aprovar jornadas",
    descricao: "A fila de horas extras e saídas antecipadas aguardando decisão.",
    area: "gestao",
    nivelPadrao: NIVEL_LIDER_SETOR
  },
  {
    chave: "visao_lojas",
    nome: "Visão & Lojas",
    descricao: "Números da rede inteira: total por loja, por setor e quem está online.",
    area: "gestao",
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado: "Mostra a rede toda, não só a loja de quem abre."
  },
  {
    chave: "organograma",
    nome: "Organograma",
    descricao: "A cadeia de responsabilidade. Alterar aqui muda quem aprova a hora de quem.",
    area: "gestao",
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado: "Editar continua restrito a RH, Diretoria e TI, mesmo para quem enxerga."
  },
  {
    chave: "banco_horas_rh",
    nome: "Banco de Horas (RH)",
    descricao: "O painel de RH: espelho de ponto, correção de marcação e QR das lojas.",
    area: "gestao",
    nivelPadrao: NIVEL_DIRETORIA,
    cuidado: 'Espelho da REDE INTEIRA. Para o líder ver só a equipe dele, use "Espelho de ponto da equipe".'
  },
  {
    chave: "qr_ponto",
    nome: "QR do Ponto",
    descricao: "Gerar e imprimir o cartaz de ponto. O gerente vê apenas a própria loja; RH e TI, as cinco.",
    area: "gestao",
    nivelPadrao: NIVEL_GERENTE,
    cuidado: "Gerar um código novo invalida o cartaz antigo na hora — quem estiver com a foto dele não bate mais."
  },
  {
    chave: "cotar_b2b",
    nome: "Cotar peça (B2B)",
    descricao: "Preço de venda, prazo e similares da peça nos fornecedores B2B, na seção Ferramentas.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "solicitacoes_cotador",
    nome: "Solicitações de cotação (cotador)",
    descricao: "O painel do comprador: as peças que o vendedor pediu para cotar por fora do B2B, para responder com fornecedor, venda e prazo.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "encomendas_cotador",
    nome: "Encomendas (cotador)",
    descricao: "As peças que o vendedor encomendou pela cotação: a situação de cada uma, cancelar até o horário de corte e confirmar o recebimento.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "painel_compras_cotador",
    nome: "Painel de Compras (cotador)",
    descricao: "A primeira tela de Compras: solicitações abertas, encomendas para pedir, fornecedores que fecham o mínimo, chegadas e a atividade do dia — cada número leva à etapa dele.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "relatorios_cotador",
    nome: "Relatórios do cotador",
    descricao: "Relatórios e insights por período: o tempo de cada etapa e o gargalo, vendedores, peças mais encomendadas, procura sem encomenda, fornecedores e lojas; exporta para Excel.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: "Mostra o valor encomendado por vendedor e, para quem vê custo, a margem."
  },
  {
    chave: "pedidos_cotador",
    nome: "Pedidos de compras (cotador)",
    descricao: "O painel de Compras: as encomendas por fornecedor com a conta do pedido mínimo, pedido realizado, chegada e conferência.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "historico_cotador",
    nome: "Histórico de cotação (cotador)",
    descricao: "Tudo o que foi cotado nos B2Bs e pedido ao comprador. O vendedor vê o dele; Compras e Gerência, o de todos.",
    area: "principal",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "fretes_cotador",
    nome: "Fretes dos fornecedores (cotador)",
    descricao: "O frete por peça de cada B2B, somado ao custo antes da margem, na seção Ferramentas. Quem altera é Compras.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR
  },
  {
    chave: "margens_cotador",
    nome: "Margens por marca (cotador)",
    descricao: "O fator de cada marca que transforma o custo do B2B em preço de venda (custo × fator, para cima em ,90), na seção Ferramentas. Compras atualiza pela Tabela de Markups; o Gerente também ajusta marca a marca.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: "O fator junto com a venda revela o custo do fornecedor."
  },
  {
    chave: "conferencia_cartoes",
    nome: "Conferência de cartões",
    descricao: "Cruza as parcelas de cartão do RSYS com o extrato do banco ou da maquininha e aponta as divergências, na seção Ferramentas.",
    area: "gestao",
    nivelPadrao: NIVEL_COLABORADOR,
    cuidado: "Mostra valores de venda no cartão e os números de registro do RSYS."
  },
  {
    chave: "rh_pessoal",
    nome: "RH · Pessoas e documentos",
    descricao: "Indicadores, holerite, atestado, advertência, escala e espelho.",
    area: "gestao",
    nivelPadrao: NIVEL_LIDER_SETOR
  },
  {
    chave: "adm_colaboradores",
    nome: "ADM · Colaboradores",
    descricao: "Cadastrar, editar e desligar pessoas.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_planilha",
    nome: "ADM · Carga por planilha",
    descricao: "Importar colaboradores em lote.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_lojas",
    nome: "ADM · Lojas",
    descricao: "Unidades da rede.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_canais",
    nome: "ADM · Canais",
    descricao: "Criar e configurar os canais de mensagem.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_avisos",
    nome: "ADM · Avisos",
    descricao: "Publicar e remover comunicados da direção.",
    area: "administracao",
    nivelPadrao: NIVEL_DIRETORIA
  },
  {
    chave: "adm_parametros",
    nome: "ADM · Parâmetros",
    descricao: "Ajustes gerais do sistema.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_permissoes",
    nome: "ADM · Permissões",
    descricao: "Esta tela: define quais ferramentas cada nível enxerga.",
    area: "administracao",
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true,
    cuidado: "Desligar isto trancaria o administrador para fora da própria configuração."
  },
  {
    chave: "adm_auditoria",
    nome: "ADM · Auditoria",
    descricao: "O registro do que cada pessoa fez no sistema.",
    area: "administracao",
    nivelPadrao: NIVEL_TI
  },
  {
    chave: "adm_banco",
    nome: "ADM · Banco de dados",
    descricao: "Uso de espaço e regra de limpeza do histórico.",
    area: "administracao",
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true
  },
  {
    chave: "adm_backup",
    nome: "ADM · Backup",
    descricao: "Exportar e restaurar os dados do sistema.",
    area: "administracao",
    nivelPadrao: NIVEL_TI,
    sempreParaTI: true,
    cuidado: "Dá acesso ao conteúdo inteiro do sistema em arquivo."
  }
];
var acharFerramenta = (chave) => FERRAMENTAS.find((f) => f.chave === chave);
var permissoesPadrao = () => {
  const mapa = {};
  const niveis = [
    NIVEL_COLABORADOR,
    NIVEL_LIDER_SETOR,
    NIVEL_GERENTE,
    NIVEL_DIRETORIA,
    NIVEL_TI
  ];
  for (const ferramenta of FERRAMENTAS) {
    mapa[ferramenta.chave] = niveis.filter((n) => n >= ferramenta.nivelPadrao && (ferramenta.nivelMaximoPadrao === undefined || n <= ferramenta.nivelMaximoPadrao));
  }
  return mapa;
};

// src/servicos/permissoes.ts
var VERSAO_REGRAS = 1;
var CHAVE_VERSAO = "__regras";
var completarPermissoes = (gravadas) => {
  const padrao = permissoesPadrao();
  if (!gravadas)
    return { ...padrao, [CHAVE_VERSAO]: [VERSAO_REGRAS] };
  const completo = { ...padrao };
  for (const ferramenta of FERRAMENTAS) {
    const gravado = gravadas[ferramenta.chave];
    if (Array.isArray(gravado))
      completo[ferramenta.chave] = gravado;
  }
  const versaoGravada = Number(gravadas[CHAVE_VERSAO]?.[0] ?? 0);
  if (versaoGravada < VERSAO_REGRAS) {
    for (const ferramenta of FERRAMENTAS) {
      if (ferramenta.nivelMaximoPadrao === undefined)
        continue;
      const atuais = completo[ferramenta.chave];
      if (!Array.isArray(atuais))
        continue;
      completo[ferramenta.chave] = atuais.filter((n) => n <= ferramenta.nivelMaximoPadrao);
    }
  }
  completo[CHAVE_VERSAO] = [VERSAO_REGRAS];
  return completo;
};
var podeUsarComMapa = (chave, colaborador, mapa) => {
  const ferramenta = acharFerramenta(chave);
  if (!ferramenta)
    return false;
  if (ferramenta.sempreParaTI && colaborador.nivel >= NIVEL_TI)
    return true;
  const niveis = mapa[ferramenta.chave];
  return Array.isArray(niveis) && niveis.includes(colaborador.nivel);
};

// src/servicos/compensacaoDoSabado.ts
var fecharCompensacao = (anterior, juntada, folgas) => {
  const disponivel = Math.max(0, anterior) + Math.max(0, juntada);
  const consumida = Math.min(disponivel, Math.max(0, folgas) * MINUTOS_SABADO);
  return { consumida, saldoFinal: disponivel - consumida };
};
var saldoQueChegaAoMes = (mes, saldoDoMesAnterior) => `${mes}-01` >= FIM_DOS_10_MINUTOS ? 0 : saldoDoMesAnterior;
var mesAnterior = (mes) => {
  const [ano, m] = mes.split("-").map(Number);
  return m === 1 ? `${ano - 1}-12` : `${ano}-${String(m - 1).padStart(2, "0")}`;
};
var diasDoMes = (mes) => {
  const [ano, m] = mes.split("-").map(Number);
  const ultimo = new Date(ano, m, 0).getDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(ultimo).padStart(2, "0")}` };
};

// src/servidor/apurarPonto.ts
var DIAS_REVISADOS = 35;
var chave = (colaboradorId, data) => `${colaboradorId}|${data}`;
var mudou = (antes, depois) => !antes || antes.tipo !== depois.tipo || antes.minutos !== depois.minutos || antes.minutosTrabalhados !== depois.minutosTrabalhados || antes.minutosPrevistos !== depois.minutosPrevistos || antes.estado !== depois.estado;
var ligarFonte = (dados, hoje) => {
  const porId = new Map(dados.colaboradores.map((c) => [c.id, c]));
  const batidasDoDia = new Map;
  for (const b of dados.batidas) {
    const k = chave(b.colaboradorId, b.data);
    batidasDoDia.set(k, [...batidasDoDia.get(k) || [], b]);
  }
  for (const lista of batidasDoDia.values()) {
    lista.sort((a, b) => ORDEM_MARCACOES.indexOf(a.tipo) - ORDEM_MARCACOES.indexOf(b.tipo));
  }
  const ajusteDoDia = new Map(dados.ajustes.map((a) => [chave(a.colaboradorId, a.data), a]));
  const permissoes = completarPermissoes(dados.permissoes);
  const batePonto = (c) => podeUsarComMapa("ponto", c, permissoes);
  usarFonteDaApuracao({
    colaborador: (id) => porId.get(id),
    marcacoesDoDia: (id, data) => batidasDoDia.get(chave(id, data)) || [],
    situacaoDoDia: (id, data) => situacaoNaLista(dados.ausencias, id, data, dados.afastamentos ?? []),
    feriadoEm: (data, loja) => feriadoNaLista(dados.feriados, data, loja),
    ajusteDoDia: (id, data) => ajusteDoDia.get(chave(id, data)) ?? null,
    batePonto,
    hoje: () => hoje,
    minutosDoHorario: minutosEmBrasilia,
    tolerancias: () => ({
      porMarcacao: TOLERANCIA_POR_MARCACAO_PADRAO_MINUTOS,
      diaria: TOLERANCIA_PONTO_PADRAO_MINUTOS
    })
  });
  return { ajusteDoDia, batePonto };
};
var decidirDiaNoServidor = (dados, opcoes) => {
  ligarFonte(dados, opcoes.hoje);
  return decidirApuracao(opcoes.colaboradorId, opcoes.data, {
    motivo: opcoes.motivo,
    anexoCaminho: opcoes.anexoCaminho,
    corrigidoPor: opcoes.corrigidoPor,
    agora: opcoes.agora,
    novoId: opcoes.novoId
  });
};
var planejarApuracao = (dados, opcoes) => {
  const { ajusteDoDia, batePonto } = ligarFonte(dados, opcoes.hoje);
  const gravar = [];
  const novosNaFila = [];
  const registrar = (ajuste, entrouNaFila) => {
    gravar.push(ajuste);
    ajusteDoDia.set(chave(ajuste.colaboradorId, ajuste.data), ajuste);
    if (entrouNaFila)
      novosNaFila.push(ajuste);
  };
  const pessoas = dados.colaboradores.filter((c) => c.ativo !== false && batePonto(c));
  const dias = opcoes.diasParaTras ?? DIAS_REVISADOS;
  let faltas = 0;
  let apurados = 0;
  let diasFechados = 0;
  for (const pessoa of pessoas) {
    for (let i = 1;i <= dias; i++) {
      const referencia = deDataLocal(opcoes.hoje);
      referencia.setDate(referencia.getDate() - i);
      const data = paraDataLocal(referencia);
      const levantamento = decidirLevantamento(pessoa, data, opcoes.agora);
      if (levantamento.acao === "criarFalta") {
        registrar(levantamento.ajuste, true);
        faltas++;
        continue;
      }
      if (levantamento.acao === "resolverPorAusencia" || levantamento.acao === "corrigirFalta") {
        registrar(levantamento.ajuste, false);
        apurados++;
        continue;
      }
      const jornada = jornadaDoDia(pessoa.id, data);
      if (!jornada.completa)
        continue;
      if (Object.keys(jornada.marcacoes).length > 0)
        diasFechados++;
      const apuracao = decidirApuracao(pessoa.id, data, { agora: opcoes.agora, novoId: opcoes.novoId });
      if (apuracao.acao === "nada")
        continue;
      if (!mudou(ajusteDoDia.get(chave(pessoa.id, data)) ?? undefined, apuracao.ajuste))
        continue;
      registrar(apuracao.ajuste, apuracao.entrouNaFila);
      apurados++;
    }
  }
  const mes = mesAnterior(opcoes.hoje.slice(0, 7));
  const { inicio, fim } = diasDoMes(mes);
  const gravados = new Map((dados.compensacoes || []).map((c) => [`${c.colaboradorId}|${c.mes}`, c]));
  const compensacoes = [];
  for (const pessoa of pessoas) {
    const datas = listarDatasDoPeriodo(inicio, fim);
    const juntada = datas.reduce((t, d) => t + jornadaDoDia(pessoa.id, d).compensacaoMinutos, 0);
    const folgas = datas.filter((d) => folgouNoSabado(pessoa.id, d)).length;
    const anterior = saldoQueChegaAoMes(mes, gravados.get(`${pessoa.id}|${mesAnterior(mes)}`)?.saldoFinal ?? 0);
    const atual = gravados.get(`${pessoa.id}|${mes}`);
    if (!atual && juntada === 0 && anterior === 0 && folgas === 0)
      continue;
    const { consumida, saldoFinal } = fecharCompensacao(anterior, juntada, folgas);
    const linha = { colaboradorId: pessoa.id, mes, anterior, juntada, folgas, consumida, saldoFinal };
    const igual = atual && atual.anterior === anterior && atual.juntada === juntada && atual.folgas === folgas && atual.consumida === consumida && atual.saldoFinal === saldoFinal;
    if (!igual)
      compensacoes.push(linha);
  }
  return {
    gravar,
    novosNaFila,
    compensacoes,
    resumo: { pessoas: pessoas.length, dias, diasFechados, faltas, apurados }
  };
};

// src/servicos/linhasDoBanco.ts
var paraAfastamento = (l) => ({
  id: l.id,
  colaboradorId: l.colaborador_id,
  inicio: l.inicio,
  fim: l.fim || undefined,
  motivo: l.motivo,
  observacao: l.observacao || undefined,
  registradoPorId: l.registrado_por_id || undefined,
  registradoPorNome: l.registrado_por_nome || undefined,
  criadoEm: l.criado_em
});
var intervaloDaLinha = (l) => l.intervalo_saida && l.intervalo_retorno ? { intervaloSaida: l.intervalo_saida, intervaloRetorno: l.intervalo_retorno } : {};
var deLinhaHorarioProprio = (l) => l?.entrada && l.saida ? {
  entrada: l.entrada,
  saida: l.saida,
  ...intervaloDaLinha(l),
  ...l.desde ? { desde: l.desde } : {},
  ...l.anteriores?.length ? {
    anteriores: l.anteriores.filter((a) => a?.entrada && a.saida && a.ate).map((a) => ({ entrada: a.entrada, saida: a.saida, ...intervaloDaLinha(a), ate: a.ate }))
  } : {}
} : undefined;
var DIA = /^\d{4}-\d{2}-\d{2}$/;
var deLinhaContratosAnteriores = (l) => {
  const lidos = (Array.isArray(l) ? l : []).filter((a) => a && typeof a.ate === "string" && DIA.test(a.ate) && typeof a.cargo === "string" && typeof a.setor === "string").map((a) => ({
    ate: a.ate,
    cargo: a.cargo,
    setor: a.setor,
    ...a.turno ? { turno: a.turno } : {},
    ...a.carga_horaria_diaria_minutos != null ? { cargaHorariaDiariaMinutos: a.carga_horaria_diaria_minutos } : {},
    ...a.carga_semanal_minutos != null ? { cargaSemanalMinutos: a.carga_semanal_minutos } : {},
    ...a.trabalha_sabado != null ? { trabalhaSabado: a.trabalha_sabado } : {},
    ...a.tem_intervalo != null ? { temIntervalo: a.tem_intervalo } : {},
    ...a.horario_proprio ? { horarioProprio: deLinhaHorarioProprio(a.horario_proprio) } : {}
  })).sort((a, b) => a.ate.localeCompare(b.ate));
  return lidos.length ? lidos : undefined;
};
var paraColaboradorDaLinha = (linha, foto) => ({
  id: linha.id,
  nome: linha.nome,
  login: linha.login,
  cargo: linha.cargo,
  setor: linha.setor,
  loja: linha.loja,
  nivel: linha.nivel,
  foto,
  presenca: linha.presenca || "desconectado",
  vistoPorUltimo: linha.visto_por_ultimo || "Agora",
  ramal: linha.ramal || undefined,
  telefone: linha.telefone || undefined,
  email: linha.email || undefined,
  matricula: linha.matricula || undefined,
  cnpj: linha.cnpj || undefined,
  departamento: linha.departamento || undefined,
  responsavelId: linha.responsavel_id || undefined,
  dataAdmissao: linha.data_admissao || undefined,
  pontoDesde: linha.ponto_desde || undefined,
  observacoes: linha.observacoes || undefined,
  cargaHorariaDiariaMinutos: linha.carga_horaria_diaria_minutos ?? undefined,
  turno: linha.turno || undefined,
  horarioProprio: deLinhaHorarioProprio(linha.horario_proprio),
  contratosAnteriores: deLinhaContratosAnteriores(linha.contratos_anteriores),
  turnoConfirmadoEm: linha.turno_confirmado_em || undefined,
  cargaSemanalMinutos: linha.carga_semanal_minutos ?? undefined,
  trabalhaSabado: linha.trabalha_sabado ?? undefined,
  temIntervalo: linha.tem_intervalo ?? undefined,
  senhaAtivacao: undefined,
  ativo: linha.ativo,
  criadoEm: linha.criado_em
});
var paraRegistroPonto = (linha) => ({
  id: linha.id,
  colaboradorId: linha.colaborador_id,
  data: linha.data,
  tipo: linha.tipo,
  horario: linha.horario,
  horaFormatada: linha.hora_formatada,
  metodo: linha.metodo,
  loja: linha.loja,
  criadoEm: linha.criado_em,
  ajustadoPorId: linha.ajustado_por_id || undefined,
  ajustadoPorNome: linha.ajustado_por_nome || undefined,
  justificativa: linha.justificativa || undefined,
  nsr: linha.nsr != null ? Number(linha.nsr) : undefined,
  registradoEm: linha.registrado_em || undefined,
  cnpjEmpregador: linha.cnpj_empregador || undefined,
  codigoVerificacao: linha.codigo_verificacao || undefined
});
var paraAjuste = (linha) => ({
  id: linha.id,
  colaboradorId: linha.colaborador_id,
  data: linha.data,
  tipo: linha.tipo,
  minutos: linha.minutos,
  minutosTrabalhados: linha.minutos_trabalhados,
  minutosPrevistos: linha.minutos_previstos,
  estado: linha.estado,
  aprovadorId: linha.aprovador_id || undefined,
  aprovadorNome: linha.aprovador_nome || undefined,
  decididoEm: linha.decidido_em || undefined,
  observacao: linha.observacao || undefined,
  origem: linha.origem || undefined,
  motivoColaborador: linha.motivo_colaborador || undefined,
  anexoCaminho: linha.anexo_caminho || undefined,
  criadoEm: linha.criado_em
});
var paraLinhaAjuste = (a) => ({
  id: a.id,
  colaborador_id: a.colaboradorId,
  data: a.data,
  tipo: a.tipo,
  minutos: a.minutos,
  minutos_trabalhados: a.minutosTrabalhados,
  minutos_previstos: a.minutosPrevistos,
  estado: a.estado,
  aprovador_id: a.aprovadorId ?? null,
  aprovador_nome: a.aprovadorNome ?? null,
  decidido_em: a.decididoEm ?? null,
  observacao: a.observacao ?? null,
  origem: a.origem ?? "pendencia",
  motivo_colaborador: a.motivoColaborador ?? null,
  anexo_caminho: a.anexoCaminho ?? null
});
var paraJustificativa = (linha) => ({
  id: String(linha.id),
  colaboradorId: String(linha.colaborador_id),
  dataInicio: String(linha.data_inicio),
  dataFim: String(linha.data_fim),
  tipo: linha.tipo,
  observacao: linha.observacao || undefined,
  anexoCaminho: linha.anexo_caminho || undefined,
  anexoNome: linha.anexo_nome || undefined,
  estado: linha.estado,
  aprovadorId: linha.aprovador_id || undefined,
  aprovadorNome: linha.aprovador_nome || undefined,
  decididoEm: linha.decidido_em || undefined,
  motivoRecusa: linha.motivo_recusa || undefined,
  criadoEm: String(linha.criado_em)
});
var paraPessoaNaEscala = (l) => ({
  colaboradorId: l.colaborador_id,
  fazRodizio: l.faz_rodizio === true,
  horario: {
    entrada: l.entrada,
    saida: l.saida,
    ...l.intervalo_saida && l.intervalo_retorno ? { intervaloSaida: l.intervalo_saida, intervaloRetorno: l.intervalo_retorno } : {}
  },
  ...l.desde ? { desde: String(l.desde).slice(0, 10) } : {},
  ...l.fora === true ? { fora: true } : {}
});
var COLUNAS_DA_ESCALA_PESSOAS = "colaborador_id,faz_rodizio,entrada,saida,intervalo_saida,intervalo_retorno,desde,fora";
var paraDiaDaEscala = (l) => ({
  colaboradorId: l.colaborador_id,
  dia: String(l.dia).slice(0, 10),
  codigo: codigoDaEscalaDoBanco(l.codigo)
});
var CODIGOS_DA_ESCALA = ["trabalha", "folga", "meio_periodo", "ferias", "falta", "nao_se_aplica", "feriado"];
var codigoDaEscalaDoBanco = (codigo) => {
  if (!CODIGOS_DA_ESCALA.includes(codigo))
    throw new Error(`Código de escala desconhecido no banco: "${codigo}"`);
  return codigo;
};
var paraFeriado = (l) => ({
  id: String(l.id),
  data: String(l.data),
  nome: String(l.nome),
  loja: l.loja || undefined,
  minutosPrevistos: Number(l.minutos_previstos) || 0,
  criadoEm: String(l.criado_em)
});
var paraCompensacao = (l) => ({
  colaboradorId: l.colaborador_id,
  mes: l.mes,
  anterior: l.anterior,
  juntada: l.juntada,
  folgas: l.folgas,
  consumida: l.consumida,
  saldoFinal: l.saldo_final
});
var paraLinhaCompensacao = (c) => ({
  colaborador_id: c.colaboradorId,
  mes: c.mes,
  anterior: c.anterior,
  juntada: c.juntada,
  folgas: c.folgas,
  consumida: c.consumida,
  saldo_final: c.saldoFinal
});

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
var criarLeitor = () => {
  const url = `${Deno.env.get("SUPABASE_URL")}/rest/v1`;
  const chave = chaveDeServico();
  const cabecalhos = { apikey: chave, Authorization: `Bearer ${chave}` };
  const ausentes = new Set;
  const ler = async (caminho, opcional = false) => {
    const todas = [];
    for (let de = 0;; de += 1000) {
      const pedir = () => fetch(`${url}/${caminho}`, {
        headers: { ...cabecalhos, Range: `${de}-${de + 999}`, "Range-Unit": "items" }
      });
      let r = await pedir();
      for (let tentativa = 1;r.status === 401 && tentativa <= 3; tentativa++) {
        await new Promise((ok) => setTimeout(ok, 2000 * tentativa));
        r = await pedir();
      }
      if (opcional && r.status === 404) {
        ausentes.add(caminho.split("?")[0]);
        return [];
      }
      if (!r.ok)
        throw new Error(`Leitura de ${caminho.split("?")[0]}: ${r.status} ${await r.text()}`);
      const pagina = await r.json();
      todas.push(...pagina);
      if (pagina.length < 1000)
        return todas;
    }
  };
  return { url, cabecalhos, ler, ausentes };
};

// src/servidor/escalaNoServidor.ts
var domingoDaSemana = (dia) => {
  const [a, m, d] = segundaDaSemana(dia).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 6)).toISOString().slice(0, 10);
};
var carregarEscala = async (ler, desde, ate) => {
  const [pessoas, dias] = await Promise.all([
    ler(`escala_pessoas?select=${COLUNAS_DA_ESCALA_PESSOAS}&order=colaborador_id,desde`, true),
    ler(`escala_dias?select=colaborador_id,dia,codigo&dia=gte.${segundaDaSemana(desde)}&dia=lte.${domingoDaSemana(ate)}&order=colaborador_id,dia`, true)
  ]);
  registrarEscala(pessoas.map(paraPessoaNaEscala), dias.map(paraDiaDaEscala));
  return { pessoas: pessoas.length, dias: dias.length };
};

// src/servidor/funcaoApurarPonto.ts
var banco = () => {
  const { url, cabecalhos, ler, ausentes } = criarLeitor();
  const gravarAjustes = async (linhas) => {
    for (let i = 0;i < linhas.length; i += 500) {
      const r = await fetch(`${url}/ajustes_jornada?on_conflict=id`, {
        method: "POST",
        headers: {
          ...cabecalhos,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal"
        },
        body: JSON.stringify(linhas.slice(i, i + 500))
      });
      if (!r.ok)
        throw new Error(`Gravação das apurações: ${r.status} ${await r.text()}`);
    }
  };
  const gravarCompensacoes = async (linhas) => {
    if (linhas.length === 0 || ausentes.has("compensacao_sabado"))
      return;
    const r = await fetch(`${url}/compensacao_sabado?on_conflict=colaborador_id,mes`, {
      method: "POST",
      headers: {
        ...cabecalhos,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify(linhas.map((l) => ({ ...l, atualizado_em: new Date().toISOString() })))
    });
    if (!r.ok)
      throw new Error(`Gravação da compensação do sábado: ${r.status} ${await r.text()}`);
  };
  return { ler, gravarAjustes, gravarCompensacoes, ausentes };
};
var apurarUmDia = async (req, corpo) => {
  const url = Deno.env.get("SUPABASE_URL");
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt)
    return responder({ erro: "Sem sessão." }, 401);
  const data = String(corpo.data ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data))
    return responder({ erro: "Dia inválido." }, 400);
  const quem = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: chaveDeServico(), Authorization: `Bearer ${jwt}` }
  });
  if (!quem.ok)
    return responder({ erro: "Sessão inválida." }, 401);
  const usuario = await quem.json();
  const { ler, gravarAjustes } = banco();
  const [eu] = await ler(`colaboradores?select=*&auth_user_id=eq.${usuario.id}`);
  if (!eu)
    return responder({ erro: "Sessão sem colaborador." }, 403);
  const alvoId = String(corpo.colaboradorId || eu.id);
  const corrigido = corpo.corrigido === true;
  if (alvoId !== eu.id || corrigido) {
    const r = await fetch(`${url}/rest/v1/rpc/posso_decidir_jornada`, {
      method: "POST",
      headers: { apikey: chavePublica(), Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
      body: JSON.stringify({ alvo: alvoId })
    });
    if (!r.ok || await r.json() !== true) {
      return responder({ erro: "Você não responde pela jornada desta pessoa." }, 403);
    }
  }
  const [alvo, batidas, ausencias, feriados, ajustes, configuracoes] = await Promise.all([
    ler(`colaboradores?select=*&id=eq.${encodeURIComponent(alvoId)}`),
    ler(`registros_ponto?select=*&colaborador_id=eq.${encodeURIComponent(alvoId)}&data=eq.${data}`),
    ler(`justificativas_ausencia?select=*&colaborador_id=eq.${encodeURIComponent(alvoId)}&estado=eq.aprovada&data_inicio=lte.${data}&data_fim=gte.${data}`),
    ler(`feriados?select=*&data=eq.${data}`, true),
    ler(`ajustes_jornada?select=*&colaborador_id=eq.${encodeURIComponent(alvoId)}&data=eq.${data}`),
    ler("configuracoes?select=permissoes_ferramentas")
  ]);
  if (!alvo[0])
    return responder({ erro: "Colaborador não encontrado." }, 404);
  await carregarEscala(ler, data, data);
  const decisao = decidirDiaNoServidor({
    colaboradores: alvo.map((l) => paraColaboradorDaLinha(l, "")),
    batidas: batidas.map(paraRegistroPonto),
    ausencias: ausencias.map(paraJustificativa),
    feriados: feriados.map(paraFeriado),
    ajustes: ajustes.map(paraAjuste),
    permissoes: configuracoes[0]?.permissoes_ferramentas ?? null
  }, {
    colaboradorId: alvoId,
    data,
    hoje: hojeEmBrasilia(),
    agora: new Date().toISOString(),
    novoId: () => `ajuste-${crypto.randomUUID()}`,
    motivo: typeof corpo.motivo === "string" ? corpo.motivo.trim() || undefined : undefined,
    anexoCaminho: typeof corpo.anexoCaminho === "string" ? corpo.anexoCaminho || undefined : undefined,
    corrigidoPor: corrigido ? { id: eu.id, nome: eu.nome } : undefined
  });
  if (decisao.acao === "nada")
    return responder({ ok: true, acao: "nada" });
  await gravarAjustes([paraLinhaAjuste(decisao.ajuste)]);
  return responder({
    ok: true,
    acao: "gravar",
    ajuste: decisao.ajuste,
    reescrita: decisao.reescrita,
    entrouNaFila: decisao.entrouNaFila
  });
};
Deno.serve(async (req) => {
  let corpo = {};
  try {
    corpo = await req.clone().json();
  } catch {}
  if (corpo?.modo === "dia") {
    try {
      return await apurarUmDia(req, corpo);
    } catch (e) {
      console.error("Apuração do dia falhou:", e);
      return responder({ erro: String(e instanceof Error ? e.message : e) }, 500);
    }
  }
  const segredo = Deno.env.get("APURAR_SEGREDO");
  if (!segredo || req.headers.get("x-apurar-segredo") !== segredo) {
    return responder({ erro: "Não autorizado." }, 401);
  }
  try {
    const hoje = hojeEmBrasilia();
    const primeiro = deDataLocal(hoje);
    primeiro.setDate(primeiro.getDate() - DIAS_REVISADOS - 1);
    const mesFechado = mesAnterior(hoje.slice(0, 7));
    const inicioDoMesFechado = diasDoMes(mesFechado).inicio;
    const inicio = paraDataLocal(primeiro) < inicioDoMesFechado ? paraDataLocal(primeiro) : inicioDoMesFechado;
    const { ler, gravarAjustes, gravarCompensacoes, ausentes } = banco();
    const [colaboradores, batidas, ausencias, feriados, ajustes, configuracoes, compensacoes, afastamentos] = await Promise.all([
      ler("colaboradores?select=*&ativo=eq.true&order=id"),
      ler(`registros_ponto?select=*&data=gte.${inicio}&data=lt.${hoje}&order=id`),
      ler(`justificativas_ausencia?select=*&estado=eq.aprovada&data_fim=gte.${inicio}&order=id`),
      ler("feriados?select=*&order=id", true),
      ler(`ajustes_jornada?select=*&data=gte.${inicio}&order=id`),
      ler("configuracoes?select=permissoes_ferramentas"),
      ler(`compensacao_sabado?select=*&mes=gte.${mesAnterior(mesFechado)}`, true),
      ler(`afastamentos?select=*&or=(fim.is.null,fim.gte.${inicio})`, true)
    ]);
    await carregarEscala(ler, inicio, hoje);
    const plano = planejarApuracao({
      colaboradores: colaboradores.map((l) => paraColaboradorDaLinha(l, "")),
      batidas: batidas.map(paraRegistroPonto),
      ausencias: ausencias.map(paraJustificativa),
      feriados: feriados.map(paraFeriado),
      ajustes: ajustes.map(paraAjuste),
      permissoes: configuracoes[0]?.permissoes_ferramentas ?? null,
      compensacoes: compensacoes.map(paraCompensacao),
      afastamentos: afastamentos.map(paraAfastamento)
    }, { hoje, agora: new Date().toISOString(), novoId: () => `ajuste-${crypto.randomUUID()}` });
    const simular = new URL(req.url).searchParams.has("simular");
    if (!simular) {
      await gravarAjustes(plano.gravar.map(paraLinhaAjuste));
      await gravarCompensacoes(plano.compensacoes.map((c) => ({ ...paraLinhaCompensacao(c) })));
    }
    const nomes = new Map(colaboradores.map((c) => [c.id, c.nome]));
    const resultado = {
      ok: true,
      simulacao: simular,
      hoje,
      revisados: `${inicio} a ${hoje}`,
      ...plano.resumo,
      lidos: {
        colaboradores: colaboradores.length,
        batidas: batidas.length,
        ausencias: ausencias.length,
        feriados: feriados.length,
        apuracoes: ajustes.length
      },
      gravados: simular ? 0 : plano.gravar.length,
      novosNaFila: plano.novosNaFila.length,
      compensacao: {
        mes: mesFechado,
        fechados: plano.compensacoes.length,
        semTabela: ausentes.has("compensacao_sabado")
      },
      ...simular ? {
        seriaGravado: plano.gravar.map((a) => `${nomes.get(a.colaboradorId) ?? a.colaboradorId} · ${a.data} · ${a.tipo} ${a.minutos}min · ${a.estado}`),
        compensacaoQueSeriaFechada: plano.compensacoes.map((c) => `${nomes.get(c.colaboradorId) ?? c.colaboradorId} · ${c.mes} · veio ${c.anterior} + juntou ${c.juntada} − folgas ${c.consumida} = segue ${c.saldoFinal}min`)
      } : {}
    };
    console.log("Apuração da madrugada:", JSON.stringify(resultado));
    return responder(resultado);
  } catch (e) {
    console.error("Apuração da madrugada falhou:", e);
    return responder({ erro: String(e instanceof Error ? e.message : e) }, 500);
  }
});
