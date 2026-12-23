/**
 * A FUNÇÃO DE SERVIDOR `lembrar-pendencias` (Supabase Edge Function, Deno).
 *
 * Roda todo dia às 9h de Brasília, chamada pelo agendador do banco
 * (pg_cron). Lê o que está pendente na rede, pergunta a `planejarLembretes`
 * quem lembrar de quê, e entrega pela `enviar-aviso` — que é onde mora o
 * Firebase. Esta função não fala com o Firebase: uma segunda porta para
 * ele seria um segundo lugar para a chave e para a regra de quem está
 * inativo.
 *
 * NÃO EDITE O ARQUIVO DA PASTA `supabase/functions/lembrar-pendencias`.
 * Ele é GERADO a partir deste (`bun scripts/gerar-funcao-apurar.ts`), com
 * as regras embutidas — inclusive `publicoAlvo`, de `mural.ts`.
 *
 * QUEM PODE CHAMAR: só quem tem o segredo dos agendamentos (APURAR_SEGREDO,
 * o mesmo da madrugada). `?simular=1` diz o que seria enviado sem enviar.
 *
 * `?semBater=1` é o OUTRO agendamento, de 5 em 5 minutos no horário das
 * lojas: o alerta de quem não bateu a marcação prevista (`semBater.ts`).
 * Mora aqui para não pedir uma terceira função no painel.
 */
import { planejarLembretes, PUBLICACAO_COBRADA_DIAS, Lembrete } from './lembretes';
import { planejarAlertasSemBater } from './semBater';
import { planejarLembretesDeEncomendas } from './lembretesEncomendas';
import { planejarAlertaDaEstacao } from './alertaDaEstacao';
import { hojeEmBrasilia } from '../servicos/apuracaoDoDia';
import {
  LinhaAviso,
  LinhaRespostaPublicacao,
  LinhaColaborador,
  LinhaRegistroPonto,
  paraAvisoRede,
  paraColaboradorDaLinha,
  paraFeriado,
  paraJustificativa,
  paraRegistroPonto,
  paraAfastamento,
  type LinhaAfastamento,
} from '../servicos/linhasDoBanco';
import { chavePublica, criarLeitor, responder } from './bancoNoServidor';
import { carregarEscala } from './escalaNoServidor';
import { completarPermissoes, podeUsarComMapa, MapaDePermissoes } from '../servicos/permissoes';

declare const Deno: {
  env: { get(nome: string): string | undefined };
  serve(tratar: (req: Request) => Promise<Response>): void;
};

/** Quantos lembretes por pedido à `enviar-aviso` — o teto dela. */
const POR_ENTREGA = 500;

/**
 * Entrega pela `enviar-aviso`, onde mora o Firebase. Devolve quantos chegaram
 * e quantos ela RECUSOU: sem os recusados na resposta, os lembretes das
 * encomendas foram recusados calados de 27/10 a 18/12/2026.
 */
const entregar = async (segredo: string, lembretes: Lembrete[]): Promise<{ entregues: number; recusados: number }> => {
  let entregues = 0;
  let recusados = 0;
  for (let i = 0; i < lembretes.length; i += POR_ENTREGA) {
    const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/enviar-aviso`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: chavePublica(),
        'x-apurar-segredo': segredo,
      },
      body: JSON.stringify({ entregaAgendada: lembretes.slice(i, i + POR_ENTREGA) }),
    });
    if (!r.ok) throw new Error(`enviar-aviso respondeu ${r.status}: ${await r.text()}`);
    const resposta = (await r.json()) as { entregues?: number; recusados?: number };
    entregues += resposta.entregues || 0;
    recusados += resposta.recusados || 0;
  }
  if (recusados) console.error(`A enviar-aviso recusou ${recusados} de ${lembretes.length} lembretes.`);
  return { entregues, recusados };
};

/**
 * AS COLUNAS DO COLABORADOR QUE O ALERTA USA — sem a foto. Esta chamada
 * roda 168 vezes por dia, e a foto (até 60 KB por pessoa) baixada a cada
 * vez seria quase 1 GB por dia de tráfego por nada (LIMITES-SUPABASE.md).
 */
const COLUNAS_DO_ALERTA =
  'id,nome,login,cargo,setor,loja,nivel,responsavel_id,data_admissao,carga_horaria_diaria_minutos,turno,horario_proprio,carga_semanal_minutos,trabalha_sabado,tem_intervalo,ativo';

const alertarSemBater = async (segredo: string, simular: boolean): Promise<Response> => {
  const { ler } = criarLeitor();
  const agora = new Date();
  const hoje = hojeEmBrasilia(agora);

  const [colaboradores, batidas, ausencias, feriados, configuracoes, afastamentos] = await Promise.all([
    ler<LinhaColaborador>(`colaboradores?select=${COLUNAS_DO_ALERTA}&ativo=eq.true`),
    ler<LinhaRegistroPonto>(`registros_ponto?select=id,colaborador_id,data,tipo,horario&data=eq.${hoje}`),
    ler<Record<string, unknown>>(
      `justificativas_ausencia?select=*&estado=eq.aprovada&data_inicio=lte.${hoje}&data_fim=gte.${hoje}`
    ),
    ler<Record<string, unknown>>('feriados?select=*', true),
    ler<{ permissoes_ferramentas: MapaDePermissoes | null }>('configuracoes?select=permissoes_ferramentas'),
    // Afastado não é lembrado de bater (opcional: antes de afastamentos.sql)
    ler<LinhaAfastamento>(`afastamentos?select=*&inicio=lte.${hoje}&or=(fim.is.null,fim.gte.${hoje})`, true),
  ]);

  // Quem está de folga pela escala não é avisado; o horário de entrada sai dela
  await carregarEscala(ler, hoje, hoje);

  const alertas = planejarAlertasSemBater(
    {
      colaboradores: colaboradores.map((c) => paraColaboradorDaLinha(c, '')),
      batidas: batidas.map(paraRegistroPonto),
      ausencias: ausencias.map(paraJustificativa),
      feriados: feriados.map(paraFeriado),
      permissoes: configuracoes[0]?.permissoes_ferramentas ?? null,
      afastamentos: afastamentos.map(paraAfastamento),
    },
    agora
  );

  /*
    A ESTAÇÃO DE COTAÇÃO FORA DO AR (alertaDaEstacao.ts, 23/12/2026): o
    mesmo agendamento de 5 em 5 minutos. Opcional: sem as tabelas do
    cotador, nada a avisar.
  */
  const [estacoes, naFila] = await Promise.all([
    ler<{ visto_em: string }>('estacoes_cotacao?select=visto_em', true),
    ler<{ criada_em: string }>('cotacoes_b2b?select=criada_em&situacao=eq.na_fila', true),
  ]);
  const daEstacao = planejarAlertaDaEstacao(
    { sinais: estacoes.map((e) => e.visto_em), naFila: naFila.map((c) => c.criada_em), pessoas: colaboradores },
    agora
  );
  const todos = [...alertas, ...daEstacao];

  if (simular) {
    const nomes = new Map(colaboradores.map((c) => [c.id, c.nome]));
    return responder({
      simulacao: true,
      hoje,
      batidas: batidas.length,
      alertas: alertas.length,
      estacao: daEstacao.length,
      seriaEnviado: todos.map((a) => `${nomes.get(a.colaboradorId) || a.colaboradorId} · ${a.dados.texto}`),
    });
  }
  const entrega = todos.length ? await entregar(segredo, todos) : { entregues: 0, recusados: 0 };
  return responder({ ok: true, hoje, alertas: alertas.length, estacao: daEstacao.length, ...entrega });
};

/**
 * `?encomendas=1`: de hora em hora no horário das lojas, o que está parado
 * nas encomendas (lembretesEncomendas.ts). Só as em andamento: as entregues
 * e canceladas não pesam no tráfego.
 */
const lembrarEncomendas = async (segredo: string, simular: boolean): Promise<Response> => {
  const { ler } = criarLeitor();
  const agora = new Date();
  /*
    A NF LANÇADA (o lembrete da venda, 23/12/2026) só existe depois de
    encomendas-sistema-notas.sql. Antes dele, a coluna falta (42703) e a
    leitura de sempre segue: os lembretes no ar não podem parar por isso.
  */
  const COLUNAS =
    'id,codigo,quantidade,situacao,vendedor_id,loja,criada_em,conferencia_em,recebida_em,previsao_chegada,problema,problema_resolvido_em,desistiu_em';
  const FILTRO = '&situacao=in.(encomendada,pedido_realizado,em_transferencia,em_conferencia,recebida)';
  const lerEncomendas = async () => {
    try {
      return await ler<Record<string, string | number | null>>(`encomendas?select=${COLUNAS},nota_lancada_em${FILTRO}`, true);
    } catch (e) {
      if (!String(e instanceof Error ? e.message : e).includes('42703')) throw e;
      return ler<Record<string, string | number | null>>(`encomendas?select=${COLUNAS}${FILTRO}`, true);
    }
  };
  const [encomendas, pessoas] = await Promise.all([
    lerEncomendas(),
    ler<{ id: string; setor: string; loja: string; nivel: number; ativo: boolean }>('colaboradores?select=id,setor,loja,nivel,ativo&ativo=eq.true'),
  ]);
  const lembretes = planejarLembretesDeEncomendas(
    encomendas.map((e) => ({
      id: String(e.id),
      codigo: String(e.codigo),
      quantidade: Number(e.quantidade),
      situacao: String(e.situacao),
      vendedorId: (e.vendedor_id as string | null) ?? null,
      loja: (e.loja as string | null) ?? null,
      criadaEm: String(e.criada_em),
      conferenciaEm: (e.conferencia_em as string | null) ?? null,
      recebidaEm: (e.recebida_em as string | null) ?? null,
      notaLancadaEm: (e.nota_lancada_em as string | null | undefined) ?? null,
      previsaoChegada: (e.previsao_chegada as string | null) ?? null,
      problemaAberto: !!e.problema && !e.problema_resolvido_em,
      desistiuSemDestino: !!e.desistiu_em,
    })),
    pessoas,
    agora
  );
  if (simular) {
    return responder({ simulacao: true, encomendas: encomendas.length, lembretes: lembretes.length, seriaEnviado: lembretes.map((l) => `${l.colaboradorId} · ${l.dados.texto}`) });
  }
  const entrega = lembretes.length ? await entregar(segredo, lembretes) : { entregues: 0, recusados: 0 };
  return responder({ ok: true, encomendas: encomendas.length, lembretes: lembretes.length, ...entrega });
};

Deno.serve(async (req) => {
  const segredo = Deno.env.get('APURAR_SEGREDO');
  if (!segredo || req.headers.get('x-apurar-segredo') !== segredo) {
    return responder({ erro: 'Sem autorização.' }, 401);
  }
  const simular = new URL(req.url).searchParams.has('simular');

  try {
    if (new URL(req.url).searchParams.has('semBater')) return await alertarSemBater(segredo, simular);
    if (new URL(req.url).searchParams.has('encomendas')) return await lembrarEncomendas(segredo, simular);

    const { ler, ausentes } = criarLeitor();
    const agora = new Date();
    const desde = new Date(agora.getTime() - PUBLICACAO_COBRADA_DIAS * 86400_000).toISOString();

    const [colaboradores, holerites, recebimentos, advertencias, publicacoes, espelhosAssinados, configuracoes] = await Promise.all([
      ler<LinhaColaborador>('colaboradores?select=*'),
      ler<{ id: string; colaborador_id: string; competencia: string; criado_em: string }>(
        'holerites?select=id,colaborador_id,competencia,criado_em',
        true
      ),
      ler<{ holerite_id: string }>('recebimentos_holerite?select=holerite_id', true),
      ler<{ id: string; colaborador_id: string; ciencia_em: string | null; criado_em: string }>(
        'advertencias?select=id,colaborador_id,ciencia_em,criado_em&ciencia_em=is.null',
        true
      ),
      ler<LinhaAviso>(`avisos_rede?select=*&exige_confirmacao=eq.true&criado_em=gte.${encodeURIComponent(desde)}`),
      ler<{ colaborador_id: string; mes: string }>('espelhos_assinados?select=colaborador_id,mes', true),
      // Quem bate ponto: a ferramenta "Meu ponto", como na apuração da madrugada
      ler<{ permissoes_ferramentas: MapaDePermissoes | null }>('configuracoes?select=permissoes_ferramentas'),
    ]);
    const permissoes = completarPermissoes(configuracoes[0]?.permissoes_ferramentas ?? null);

    // Quem confirmou cada publicação em cobrança — só delas, e só as confirmadas
    const ids = publicacoes.map((p) => p.id);
    const confirmacoes = ids.length
      ? await ler<{ aviso_id: string; colaborador_id: string }>(
          `avisos_leitura?select=aviso_id,colaborador_id&confirmado=eq.true&aviso_id=in.(${ids
            .map((id) => `"${id}"`)
            .join(',')})`
        )
      : [];
    const confirmaram = new Map<string, string[]>();
    for (const c of confirmacoes) confirmaram.set(c.aviso_id, [...(confirmaram.get(c.aviso_id) || []), c.colaborador_id]);

    /*
      OS CONVITES QUE VENCEM NAS PRÓXIMAS 48H, com as respostas deles
      (central-convite.sql). Sem o script, a coluna não existe e a leitura
      falha: os outros lembretes seguem, sem os de convite.
    */
    let convites: LinhaAviso[] = [];
    let respostas: LinhaRespostaPublicacao[] = [];
    try {
      const ate = new Date(agora.getTime() + 2 * 86400_000).toISOString();
      convites = await ler<LinhaAviso>(
        `avisos_rede?select=*&opcoes_resposta=not.is.null&prazo_resposta=gt.${encodeURIComponent(agora.toISOString())}&prazo_resposta=lte.${encodeURIComponent(ate)}`
      );
      respostas = convites.length
        ? await ler<LinhaRespostaPublicacao>(
            `respostas_publicacao?select=publicacao_id,colaborador_id,resposta,respondido_em&publicacao_id=in.(${convites
              .map((p) => `"${p.id}"`)
              .join(',')})`
          )
        : [];
    } catch (erro) {
      console.warn('Convites fora dos lembretes de hoje:', erro instanceof Error ? erro.message : erro);
    }

    /*
      SEM A TABELA DE ASSINATURAS, NENHUM HOLERITE É COBRADO. Sem ela todo
      holerite pareceria não assinado — e a rede inteira seria lembrada de
      assinar o que talvez já assinou.
    */
    const semAssinaturas = ausentes.has('recebimentos_holerite');

    const lembretes = planejarLembretes(
      {
        colaboradores: colaboradores.map((c) => paraColaboradorDaLinha(c, '')),
        holerites: semAssinaturas
          ? []
          : holerites.map((h) => ({
              id: h.id,
              colaboradorId: h.colaborador_id,
              competencia: h.competencia,
              criadoEm: h.criado_em,
            })),
        assinados: new Set(recebimentos.map((r) => r.holerite_id)),
        advertencias: advertencias.map((a) => ({
          id: a.id,
          colaboradorId: a.colaborador_id,
          cienciaEm: a.ciencia_em,
          criadoEm: a.criado_em,
        })),
        publicacoes: publicacoes.map((p) => paraAvisoRede(p, [], confirmaram.get(p.id) || [])),
        convites: convites.map((p) =>
          paraAvisoRede(p, [], [], respostas.filter((r) => r.publicacao_id === p.id))
        ),
        // Sem a tabela de assinaturas do espelho, nenhum espelho é cobrado
        espelhos: ausentes.has('espelhos_assinados')
          ? undefined
          : {
              assinados: new Set(espelhosAssinados.map((e) => `${e.colaborador_id}|${e.mes}`)),
              batePonto: (c) => podeUsarComMapa('ponto', c, permissoes),
            },
      },
      agora
    );

    const lidos = {
      colaboradores: colaboradores.length,
      holerites: holerites.length,
      assinados: recebimentos.length,
      advertenciasSemCiencia: advertencias.length,
      publicacoesEmCobranca: publicacoes.length,
      convitesPertoDoPrazo: convites.length,
      espelhosAssinados: espelhosAssinados.length,
    };

    if (simular) {
      const nomes = new Map(colaboradores.map((c) => [c.id, c.nome]));
      return responder({
        simulacao: true,
        lidos,
        semAssinaturas,
        lembretes: lembretes.length,
        seriaEnviado: lembretes.map(
          (l) => `${nomes.get(l.colaboradorId) || l.colaboradorId} · ${l.dados.conversa} · ${l.dados.texto}`
        ),
      });
    }

    const entrega = await entregar(segredo, lembretes);

    return responder({ ok: true, lidos, lembretes: lembretes.length, ...entrega });
  } catch (erro) {
    console.error('Lembretes do dia:', erro);
    return responder({ erro: erro instanceof Error ? erro.message : String(erro) }, 500);
  }
});
