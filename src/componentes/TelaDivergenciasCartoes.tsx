/**
 * CONFERÊNCIA DE CARTÕES · DIVERGÊNCIAS — o apontamento (seção 6 da
 * especificação), feito para volume: uma tabela densa à esquerda, uma linha
 * por divergência, e o detalhe da escolhida num painel à direita. No
 * celular, a linha abre o detalhe em tela cheia. "Ciente" ou confirmar o
 * par já passa para a próxima; selecionando, dá-se ciência a várias de uma vez.
 *
 * Quem abre e fecha é o banco (cartoes-cruzamento.sql): a loja corrige no
 * RSYS e, no envio seguinte do Painel, a divergência fecha sozinha. Daqui só
 * se dá ciência (fecha à mão; a observação é opcional) e se escolhe o par quando há mais de um
 * candidato. Cada um vê só as lojas que confere (a RLS filtra).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, MessageSquare, RefreshCw, Search, X } from 'lucide-react';
import { supabase } from '../servicos/supabase';
import { useVoltar } from '../servicos/voltar';
import {
  divergenciasPeloSupabase,
  maquininhasPeloSupabase,
  combinaComBusca,
  contarPorTipo,
  comoFechou,
  maquininhasDaLista,
  registroDaParcela,
  resumoDaDivergencia,
  vendasDasParcelas,
  NOME_DO_TIPO,
  O_QUE_FAZER,
  type Cruzamento,
  type Divergencia,
  type LadoNoResumo,
  type LinhaNaDivergencia,
  type NomeSemMaquininha,
  type ParcelaNaDivergencia,
  type ServicoDeDivergencias,
  type TipoDeDivergencia,
  emReais,
  ordemDaDivergencia,
  podeApagar,
  acaoDoTipo,
  ACOES_DA_LOJA,
  type AcaoDaLoja,
} from '../servicos/divergenciasCartao';
import { conferenciasPeloSupabase, type ConferenciaNaLista, type ServicoDeConferencias } from '../servicos/conferenciasConcluidas';
import { EstadoVazio, FiltroSegmentado, classeDoBotao } from './PadraoWeb';
import { BotaoApagar } from './TelaExtratosCartoes';
import { ConferenciasConcluidas } from './RelatorioDaConferencia';

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const dia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const diaCurto = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '—');
const reais = emReais;

/** A cor de cada tipo: vermelho é erro de lançamento; âmbar, falta conferir; azul, escolher o par. */
const COR_DO_TIPO: Record<TipoDeDivergencia, string> = {
  parcelas_diferentes: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  valor_diferente: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  maquininha_trocada: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  autorizacao_divergente: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  so_extrato: 'text-[var(--c-atencao)] bg-[color-mix(in_srgb,var(--c-atencao)_14%,transparent)]',
  so_rsys: 'text-[var(--c-atencao)] bg-[color-mix(in_srgb,var(--c-atencao)_14%,transparent)]',
  confirmar_par: 'text-[var(--c-info)] bg-[color-mix(in_srgb,var(--c-info)_14%,transparent)]',
  mesma_venda: 'text-[var(--c-info)] bg-[color-mix(in_srgb,var(--c-info)_14%,transparent)]',
  cancelada_na_maquininha: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
};

const POR_PAGINA = 50;

/** As colunas da tabela, no computador: tipo · loja e maquininha · venda · extrato · RSYS · referência. */
const COLUNAS = 'lg:grid-cols-[132px_minmax(0,1.3fr)_76px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]';

const Selo: React.FC<{ tipo: TipoDeDivergencia }> = ({ tipo }) => (
  <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${COR_DO_TIPO[tipo]}`}>{NOME_DO_TIPO[tipo]}</span>
);

const Rotulo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">{children}</span>
);

// ─── A tabela ────────────────────────────────────────────────────────────

const Lado: React.FC<{ lado: LadoNoResumo | null; vazio: string; destacar?: boolean; comMaquininha?: boolean }> = ({
  lado,
  vazio,
  destacar,
  comMaquininha,
}) =>
  lado && comMaquininha ? (
    // Maquininha trocada: o valor bate, o que difere é onde foi lançada
    <span className="min-w-0 font-bold text-[var(--c-erro)]" title={lado.maquininha ?? undefined}>
      {lado.maquininha ?? 'sem maquininha'}
    </span>
  ) : lado ? (
    <span className="min-w-0 tabular-nums">
      <span className={`font-bold ${destacar ? 'text-[var(--c-erro)]' : 'text-[var(--c-texto)]'}`}>{reais(lado.valor)}</span>
      {lado.liquido && <span className="text-[var(--c-texto-3)]"> líq.</span>}
      <span className="text-[var(--c-texto-3)]">
        {' '}
        · {lado.parcela}
        {lado.mais > 0 && ` +${lado.mais}`}
      </span>
    </span>
  ) : (
    <span className="text-[var(--c-texto-3)]">{vazio}</span>
  );

const LinhaDaTabela: React.FC<{
  d: Divergencia;
  mostrarLoja: boolean;
  escolhida: boolean;
  aoEscolher: () => void;
  /** Nas abertas: a caixa para dar ciência a várias de uma vez */
  marcada?: boolean;
  aoMarcar?: () => void;
}> = ({ d, mostrarLoja, escolhida, aoEscolher, marcada = false, aoMarcar }) => {
  const r = resumoDaDivergencia(d);
  const valorDifere = d.tipo === 'valor_diferente';
  const parcelaDifere = d.tipo === 'parcelas_diferentes';
  const semRsys = d.tipo === 'confirmar_par' ? `${r.candidatas} candidata${r.candidatas === 1 ? '' : 's'}` : 'não tem';
  return (
    <li className={`flex border-b border-[var(--c-borda)] ${marcada ? 'bg-[var(--c-acento-suave)]' : ''}`}>
      {aoMarcar && (
        <label className="flex shrink-0 cursor-pointer items-center pl-3" title="Selecionar">
          <input
            type="checkbox"
            checked={marcada}
            onChange={aoMarcar}
            aria-label={`Selecionar: ${NOME_DO_TIPO[d.tipo]}, ${d.maquininha ?? 'sem maquininha'}, venda de ${diaCurto(d.dia)}`}
            className="h-4 w-4 cursor-pointer accent-[var(--c-acento)]"
          />
        </label>
      )}
      <button
        type="button"
        onClick={aoEscolher}
        aria-current={escolhida ? 'true' : undefined}
        data-divergencia={d.id}
        className={`grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-l-2 px-4 py-2.5 text-left text-xs transition-colors lg:gap-y-0 lg:py-2 ${COLUNAS} ${
          // No celular não há "escolhida" à vista: a linha abre o detalhe por cima
          escolhida
            ? 'border-l-transparent lg:border-l-[var(--c-acento)] lg:bg-[var(--c-acento-suave)]'
            : 'border-l-transparent hover:bg-[var(--c-superficie-2)]'
        }`}
      >
        <span className="col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1">
          <Selo tipo={d.tipo} />
          {/* No celular, a maquininha e o dia vêm junto do selo */}
          <span className="min-w-0 truncate font-bold text-[var(--c-texto)] lg:hidden">
            {mostrarLoja && `${d.loja} · `}
            {d.maquininha ?? '—'}
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-[var(--c-texto-3)] lg:hidden">{diaCurto(d.dia)}</span>
        </span>
        <span className="hidden min-w-0 truncate lg:block">
          {mostrarLoja && <span className="text-[var(--c-texto-3)]">{d.loja} · </span>}
          <span className="font-bold text-[var(--c-texto)]">{d.maquininha ?? '—'}</span>
        </span>
        <span className="hidden tabular-nums text-[var(--c-texto-2)] lg:block">{diaCurto(d.dia)}</span>
        <span className="flex min-w-0 flex-wrap gap-x-3 text-[11px] lg:contents lg:text-xs">
          <span className="min-w-0 truncate">
            <span className="text-[var(--c-texto-3)] lg:hidden">Extrato </span>
            <Lado lado={r.extrato} vazio="não tem" destacar={valorDifere || parcelaDifere} />
          </span>
          <span className="min-w-0 truncate">
            <span className="text-[var(--c-texto-3)] lg:hidden">RSYS </span>
            <Lado lado={r.rsys} vazio={semRsys} destacar={valorDifere || parcelaDifere} comMaquininha={d.tipo === 'maquininha_trocada'} />
          </span>
        </span>
        <span className="truncate text-right font-mono text-[10px] text-[var(--c-texto-3)] lg:text-left lg:text-[11px]">{r.referencia}</span>
      </button>
    </li>
  );
};

// ─── O detalhe ───────────────────────────────────────────────────────────

/** Uma venda do RSYS: o total, as parcelas que importam aqui, e onde achar o lançamento. */
const VendaDoRsys: React.FC<{
  parcelas: ParcelaNaDivergencia[];
  acao?: React.ReactNode;
  destacarMaquininha?: boolean;
  destacarAutorizacao?: boolean;
}> = ({ parcelas, acao, destacarMaquininha, destacarAutorizacao }) => {
  const p = parcelas[0];
  return (
    <div className="min-w-0 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie-2)] p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-xs font-extrabold tabular-nums text-[var(--c-texto)]">
            {reais(p.valor_venda)} em {p.parcelas}x
            <span className="font-normal text-[var(--c-texto-3)]"> · venda {dia(p.data_venda)}</span>
          </span>
          <span className="block break-words text-[11px] text-[var(--c-texto-2)]">
            {p.forma_pagamento ?? '—'} ·{' '}
            <span className={destacarMaquininha ? 'font-extrabold text-[var(--c-erro)]' : ''}>{p.maquininha ?? 'sem maquininha'}</span>
          </span>
          {p.autorizacao && (
            <span className={`block text-[11px] ${destacarAutorizacao ? 'font-extrabold text-[var(--c-erro)]' : 'text-[var(--c-texto-3)]'}`}>
              Autorização {p.autorizacao}
            </span>
          )}
          {p.aviso_rsys && <span className="block text-[11px] font-bold text-[var(--c-atencao)]">Aviso do RSYS: {p.aviso_rsys}</span>}
        </span>
        {acao}
      </div>
      <ul className="mt-2 flex flex-col gap-0.5">
        {parcelas.map((q) => (
          <li key={q.id} className="flex justify-between gap-3 text-[11px] tabular-nums text-[var(--c-texto-2)]">
            <span>
              Parcela {q.parcela}/{q.parcelas} · vence {dia(q.vencimento)}
            </span>
            <span className="font-bold text-[var(--c-texto)]">{reais(q.valor_parcela)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 border-t border-[var(--c-borda)] pt-2 font-mono text-[10px] leading-4 text-[var(--c-texto-3)]">
        {registroDaParcela(p) || 'Sem número de registro'}
      </p>
    </div>
  );
};

const LinhaDoExtrato: React.FC<{ l: LinhaNaDivergencia; destacarAutorizacao?: boolean }> = ({ l, destacarAutorizacao }) => (
  <div className="min-w-0 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie-2)] p-3">
    <span className="flex justify-between gap-3 text-xs tabular-nums">
      <span className="font-extrabold text-[var(--c-texto)]">{l.parcela ? `Parcela ${l.parcela}/${l.parcelas}` : `Venda em ${l.parcelas}x`}</span>
      <span className="shrink-0 text-right font-extrabold text-[var(--c-texto)]">
        {l.valor_bruto !== null ? reais(l.valor_bruto) : <>{reais(l.valor_liquido)} <span className="font-normal text-[var(--c-texto-3)]">líq.</span></>}
      </span>
    </span>
    <span className="block text-[11px] text-[var(--c-texto-2)]">
      Venda {dia(l.data_venda)}
      {l.data_pagamento && <> · pagamento {dia(l.data_pagamento)}</>}
    </span>
    {(l.autorizacao || l.nsu) && (
      <span className="block text-[11px] text-[var(--c-texto-3)]">
        {l.autorizacao && (
          <span className={destacarAutorizacao ? 'font-extrabold text-[var(--c-texto)]' : ''}>Autorização {l.autorizacao}</span>
        )}
        {l.autorizacao && l.nsu && ' · '}
        {l.nsu && <>NSU {l.nsu}</>}
      </span>
    )}
    <span className="mt-1 block truncate text-[10px] text-[var(--c-texto-3)]" title={l.arquivo ?? undefined}>
      {l.estabelecimento}
      {l.arquivo && <> · {l.arquivo}</>}
    </span>
  </div>
);

const DetalheDaDivergencia: React.FC<{
  d: Divergencia;
  posicao: string;
  aoFechar: (observacao: string) => Promise<void>;
  aoConfirmar: (parcela: string) => Promise<void>;
  aoRecusar: (parcela: string) => Promise<void>;
  /** Só para quem pode apagar; a fechada à mão não mostra o botão (podeApagar) */
  aoApagar?: () => Promise<void>;
  aoAnterior?: () => void;
  aoProxima?: () => void;
  aoSair?: () => void;
}> = ({ d, posicao, aoFechar, aoConfirmar, aoRecusar, aoApagar, aoAnterior, aoProxima, aoSair }) => {
  // A observação é opcional (Elias, 17/12/2026): "Ciente" fecha sem escrever nada
  const [comObservacao, setComObservacao] = useState(false);
  const [observacao, setObservacao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');

  const fazer = async (acao: () => Promise<void>) => {
    setOcupado(true);
    setErro('');
    try {
      await acao();
    } catch (e) {
      setErro((e as Error).message);
      setOcupado(false);
    }
  };

  const vendas = vendasDasParcelas(d.rsys);
  const candidatos = vendasDasParcelas(d.candidatos);
  const aberta = !d.fechadaEm;
  const ordem = ordemDaDivergencia(d);
  const autorizacaoEmJogo = d.tipo === 'autorizacao_divergente' || d.tipo === 'mesma_venda';

  return (
    <article className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-[var(--c-borda)] px-4 py-2.5">
        {aoSair && (
          <button type="button" onClick={aoSair} aria-label="Voltar à lista" className="-ml-1 rounded-lg p-1.5 text-[var(--c-texto-2)] hover:text-[var(--c-texto)]">
            <ArrowLeft className="h-4 w-4" />
          </button>
        )}
        <span className="text-[11px] tabular-nums text-[var(--c-texto-3)]">{posicao}</span>
        <span className="ml-auto flex gap-1">
          <button
            type="button"
            onClick={aoAnterior}
            disabled={!aoAnterior}
            aria-label="Anterior"
            title="Anterior (↑)"
            className="rounded-lg p-1.5 text-[var(--c-texto-2)] hover:bg-[var(--c-superficie-2)] disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={aoProxima}
            disabled={!aoProxima}
            aria-label="Próxima"
            title="Próxima (↓)"
            className="rounded-lg p-1.5 text-[var(--c-texto-2)] hover:bg-[var(--c-superficie-2)] disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Selo tipo={d.tipo} />
          <span className="text-[11px] text-[var(--c-texto-3)]">venda {dia(d.dia)}</span>
        </div>
        <h2 className="mt-1.5 text-base font-extrabold text-[var(--c-texto)]">
          {d.loja} · {d.maquininha ?? '—'}
        </h2>
        {aberta && ordem && (
          <p className="mt-2 rounded-xl border border-[color-mix(in_srgb,var(--c-erro)_35%,transparent)] bg-[color-mix(in_srgb,var(--c-erro)_8%,transparent)] px-3 py-2 text-sm font-extrabold leading-5 text-[var(--c-texto)]">
            {ordem}
          </p>
        )}
        {aberta && <p className="mt-1.5 text-xs leading-5 text-[var(--c-texto-2)]">{O_QUE_FAZER[d.tipo]}</p>}

        <div className={`mt-4 grid grid-cols-1 gap-4 ${vendas.length && d.extrato.length ? '2xl:grid-cols-2' : ''}`}>
          {d.extrato.length > 0 && (
            <section className="min-w-0">
              <Rotulo>No extrato</Rotulo>
              <div className="flex flex-col gap-2">
                {d.extrato.map((l, i) => (
                  <LinhaDoExtrato key={i} l={l} destacarAutorizacao={autorizacaoEmJogo} />
                ))}
              </div>
            </section>
          )}
          {vendas.length > 0 && (
            <section className="min-w-0">
              <Rotulo>No RSYS</Rotulo>
              <div className="flex flex-col gap-2">
                {vendas.map((v) => (
                  <VendaDoRsys
                    key={v[0].id}
                    parcelas={v}
                    destacarMaquininha={d.tipo === 'maquininha_trocada'}
                    destacarAutorizacao={d.tipo === 'autorizacao_divergente'}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        {d.tipo === 'mesma_venda' && candidatos.length > 0 && (
          <section className="mt-4">
            <Rotulo>{aberta ? 'A venda do RSYS que pode ser' : 'A venda sugerida'}</Rotulo>
            <div className="flex flex-col gap-2">
              {candidatos.map((v) => (
                <VendaDoRsys key={v[0].id} parcelas={v} destacarAutorizacao />
              ))}
            </div>
            {aberta && (
              <div className="mt-3 rounded-xl border border-[var(--c-borda)] p-3">
                <p className="text-sm font-extrabold text-[var(--c-texto)]">É a mesma venda?</p>
                <p className="mt-0.5 text-[11px] leading-4 text-[var(--c-texto-3)]">
                  Sim: vira "Autorização divergente", para corrigir a autorização no RSYS. Não: o pagamento segue como "só no extrato" e
                  a venda como "só no RSYS".
                </p>
                <span className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => fazer(() => aoConfirmar(candidatos[0][0].id))}
                    className={`${classeDoBotao.principal} h-9 px-4 text-xs`}
                  >
                    Sim, é a mesma venda
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => fazer(() => aoRecusar(candidatos[0][0].id))}
                    className={`${classeDoBotao.secundario} h-9 px-4 text-xs`}
                  >
                    Não é
                  </button>
                </span>
              </div>
            )}
          </section>
        )}

        {d.tipo === 'confirmar_par' && candidatos.length > 0 && (
          <section className="mt-4">
            <Rotulo>{aberta ? 'Qual destas vendas do RSYS é a do extrato?' : 'Os candidatos'}</Rotulo>
            <div className="flex flex-col gap-2">
              {candidatos.map((v) => (
                <VendaDoRsys
                  key={v[0].id}
                  parcelas={v}
                  acao={
                    aberta ? (
                      <button
                        type="button"
                        disabled={ocupado}
                        onClick={() => fazer(() => aoConfirmar(v[0].id))}
                        className={`${classeDoBotao.principal} h-8 shrink-0 px-3 text-[11px]`}
                      >
                        É esta
                      </button>
                    ) : undefined
                  }
                />
              ))}
            </div>
          </section>
        )}
      </div>

      <footer className="flex flex-col gap-2 border-t border-[var(--c-borda)] px-4 py-3">
        {aberta ? (
          <>
            {comObservacao && (
              <textarea
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
                rows={2}
                maxLength={500}
                autoFocus
                placeholder="Observação (opcional): o que foi visto, por que não precisa corrigir…"
                aria-label="Observação"
                className="rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 py-2 text-xs text-[var(--c-texto)]"
              />
            )}
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] text-[var(--c-texto-3)]">Aberta em {quando(d.abertaEm)}</span>
              <span className="flex gap-2">
                {!comObservacao && (
                  <button
                    type="button"
                    onClick={() => setComObservacao(true)}
                    disabled={ocupado}
                    className={`${classeDoBotao.secundario} h-9 px-3`}
                    aria-label="Escrever uma observação"
                    title="Escrever uma observação (opcional)"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => fazer(() => aoFechar(observacao))}
                  className={`${classeDoBotao.principal} h-9 px-4`}
                  title="Fecha esta divergência e vai para a próxima. O cruzamento não a abre de novo."
                >
                  <Check className="h-4 w-4" /> Ciente
                </button>
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className={`flex items-start gap-1.5 text-[11px] ${d.fechadaComo === 'corrigida' || d.fechadaComo === 'cancelada' ? 'text-[var(--c-ok)]' : 'text-[var(--c-texto-2)]'}`}>
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {comoFechou(d)}
            </p>
            {aoApagar && podeApagar(d) && <BotaoApagar aoApagar={() => fazer(aoApagar)} />}
          </div>
        )}
        {erro && <p className="text-[11px] text-[var(--c-erro)]">{erro}</p>}
      </footer>
    </article>
  );
};

// ─── A ciência em lote ───────────────────────────────────────────────────

/**
 * "CONCLUIR TODO" PELO FILTRO (Elias, 17/12/2026): há divergência que não
 * precisa de conserto, e dar ciência uma a uma seria moroso. Marca-se na
 * lista (ou todas as do filtro de uma vez) e confirma-se — com a
 * observação, opcional, valendo para todas.
 */
/** O botão do padrão, na altura da barra (o h-10 dele venceria um h-8 somado). */
const baixo = (classe: string) => classe.replace('h-10', 'h-8');

const BarraDeSelecao: React.FC<{
  total: number;
  marcadas: number;
  aoMarcarTodas: () => void;
  aoLimpar: () => void;
  aoDarCiencia: (observacao: string) => Promise<void>;
}> = ({ total, marcadas, aoMarcarTodas, aoLimpar, aoDarCiencia }) => {
  const [confirmando, setConfirmando] = useState(false);
  const [observacao, setObservacao] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const todas = marcadas > 0 && marcadas === total;
  const asN = marcadas === 1 ? 'a 1' : `as ${marcadas}`;
  useEffect(() => {
    if (marcadas === 0) setConfirmando(false);
  }, [marcadas]);
  const confirmar = async () => {
    setOcupado(true);
    try {
      await aoDarCiencia(observacao);
      setObservacao('');
      setConfirmando(false);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--c-borda)] bg-[var(--c-superficie-2)] py-2 pl-3 pr-4 text-xs">
      <label className="flex cursor-pointer items-center gap-2 font-bold text-[var(--c-texto)]">
        <input
          type="checkbox"
          checked={todas}
          ref={(el) => {
            if (el) el.indeterminate = marcadas > 0 && !todas;
          }}
          onChange={aoMarcarTodas}
          disabled={ocupado}
          className="h-4 w-4 cursor-pointer accent-[var(--c-acento)]"
        />
        {marcadas === 0 ? `Selecionar as ${total} da lista` : `${marcadas} de ${total} selecionada${marcadas === 1 ? '' : 's'}`}
      </label>
      {marcadas > 0 && !confirmando && (
        <>
          <button type="button" onClick={aoLimpar} className="font-bold text-[var(--c-texto-3)] hover:text-[var(--c-texto)]">
            Limpar
          </button>
          <button type="button" onClick={() => setConfirmando(true)} className={`${baixo(classeDoBotao.principal)} ml-auto px-3`}>
            <Check className="h-3.5 w-3.5" /> Dar ciência {marcadas === 1 ? 'à 1' : `às ${marcadas}`}
          </button>
        </>
      )}
      {confirmando && (
        <div className="flex w-full flex-col gap-2 rounded-xl border border-[var(--c-acento)] bg-[var(--c-superficie)] p-2.5 sm:flex-row sm:items-center">
          <span className="text-[var(--c-texto)]">
            <b>Fechar {asN} de uma vez?</b> <span className="text-[var(--c-texto-2)]">O cruzamento não as abre de novo.</span>
          </span>
          <input
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            maxLength={500}
            placeholder="Observação (opcional)"
            aria-label="Observação para todas"
            className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--c-borda)] bg-[var(--c-superficie)] px-2.5 text-xs text-[var(--c-texto)]"
          />
          <span className="flex shrink-0 justify-end gap-2">
            <button type="button" onClick={() => setConfirmando(false)} disabled={ocupado} className={baixo(classeDoBotao.secundario)}>
              Cancelar
            </button>
            <button type="button" onClick={() => void confirmar()} disabled={ocupado} className={`${baixo(classeDoBotao.principal)} px-3`}>
              {ocupado ? 'Fechando…' : `Confirmar ${marcadas === 1 ? '' : `as ${marcadas}`}`.trim()}
            </button>
          </span>
        </div>
      )}
    </div>
  );
};

// ─── A tela ──────────────────────────────────────────────────────────────

type Situacao = 'abertas' | 'fechadas';

const classeDoCampo =
  'h-9 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 text-xs font-bold text-[var(--c-texto)]';

/** `servico` e `conferencias` só para ver a tela com dados inventados; no app, os do Supabase. */
export const TelaDivergenciasCartoes: React.FC<{ servico?: ServicoDeDivergencias; conferencias?: ServicoDeConferencias }> = ({
  servico: deFora,
  conferencias: conferenciasDeFora,
}) => {
  const servico = useMemo(() => deFora ?? (supabase ? divergenciasPeloSupabase(supabase) : null), [deFora]);
  const servicoDeConferencias = useMemo(
    () => conferenciasDeFora ?? (supabase ? conferenciasPeloSupabase(supabase) : null),
    [conferenciasDeFora]
  );
  const [situacao, setSituacao] = useState<Situacao>('abertas');
  const [abertas, setAbertas] = useState<Divergencia[]>([]);
  const [fechadas, setFechadas] = useState<Divergencia[] | null>(null);
  // As conferências concluídas: na aba Fechadas, em cima, uma linha cada (Elias, 17/12/2026)
  const [concluidas, setConcluidas] = useState<ConferenciaNaLista[]>([]);
  const [cruzamentos, setCruzamentos] = useState<Cruzamento[]>([]);
  // Linhas de extrato que não entram no cruzamento: a maquininha não está cadastrada na loja
  const [foraDaConferencia, setForaDaConferencia] = useState<NomeSemMaquininha[]>([]);
  const [acao, setAcao] = useState<AcaoDaLoja | ''>('');
  const [tipo, setTipo] = useState<TipoDeDivergencia | ''>('');
  const [loja, setLoja] = useState('');
  const [maquininha, setMaquininha] = useState('');
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(0);
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const [folhaAberta, setFolhaAberta] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  // Apagar fechadas: só quem confere todas as lojas (o banco confere de novo)
  const [possoApagar, setPossoApagar] = useState(false);
  // Ciência em lote: as marcadas na lista (só nas abertas)
  const [marcadas, setMarcadas] = useState<Set<number>>(() => new Set());
  const lista = useRef<HTMLUListElement>(null);
  // No celular, o voltar do aparelho fecha o detalhe aberto por cima, e não a tela
  useVoltar(folhaAberta, () => setFolhaAberta(false));

  const carregar = useCallback(async () => {
    if (!servico) return;
    setCarregando(true);
    setErro('');
    try {
      const [a, c] = await Promise.all([servico.abertas(), servico.cruzamentos()]);
      setAbertas(a);
      setCruzamentos(c);
      setFechadas(null);
      // Só quem confere todas as lojas recebe a lista (e é quem cadastra); para os demais vem vazia
      if (supabase && !deFora) {
        maquininhasPeloSupabase(supabase)
          .nomesSemMaquininha()
          .then((ns) => setForaDaConferencia(ns.filter((n) => n.lado === 'extrato')), () => setForaDaConferencia([]));
      }
    } catch (e) {
      setErro(`As divergências não carregaram: ${(e as Error).message}`);
    } finally {
      setCarregando(false);
    }
  }, [servico, deFora]);

  useEffect(() => void carregar(), [carregar]);

  useEffect(() => {
    servico?.possoApagar().then(setPossoApagar, () => setPossoApagar(false));
  }, [servico]);

  // As fechadas só descem quando alguém pede para ver
  useEffect(() => {
    if (situacao !== 'fechadas' || fechadas || !servico) return;
    servico
      .fechadas()
      .then(setFechadas)
      .catch((e) => setErro(`As fechadas não carregaram: ${(e as Error).message}`));
    // Sem a lista das conferências, as fechadas soltas aparecem do mesmo jeito
    servicoDeConferencias?.listar().then(setConcluidas, () => setConcluidas([]));
  }, [situacao, fechadas, servico, servicoDeConferencias]);

  // Trocou o filtro: volta à primeira página, e a seleção recomeça (marca-se o que se vê)
  useEffect(() => {
    setPagina(0);
    setMarcadas(new Set());
  }, [situacao, acao, tipo, loja, maquininha, busca]);

  const daSituacao = situacao === 'abertas' ? abertas : fechadas ?? [];
  const lojas = useMemo(() => [...new Set([...cruzamentos.map((c) => c.loja), ...abertas.map((d) => d.loja)])].sort(), [cruzamentos, abertas]);
  const daLoja = useMemo(() => (loja ? daSituacao.filter((d) => d.loja === loja) : daSituacao), [daSituacao, loja]);
  const maquininhas = useMemo(() => maquininhasDaLista(daLoja), [daLoja]);
  const filtradas = useMemo(
    () => daLoja.filter((d) => (!maquininha || d.maquininha === maquininha) && combinaComBusca(d, busca)),
    [daLoja, maquininha, busca]
  );
  const conta = useMemo(() => contarPorTipo(filtradas), [filtradas]);
  const daAcao = useMemo(() => (acao ? filtradas.filter((d) => acaoDoTipo(d.tipo) === acao) : filtradas), [filtradas, acao]);
  const visiveis = useMemo(() => (tipo ? daAcao.filter((d) => d.tipo === tipo) : daAcao), [daAcao, tipo]);
  const acaoEscolhida = ACOES_DA_LOJA.find((a) => a.id === acao) ?? null;
  // Dentro da ação, os tipos que têm alguma (só aparecem se forem mais de um)
  const tiposDaAcao = acaoEscolhida ? acaoEscolhida.tipos.filter((t) => conta[t] > 0 || tipo === t) : [];
  const paginas = Math.max(1, Math.ceil(visiveis.length / POR_PAGINA));
  const daPagina = visiveis.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);

  // A escolhida segue na lista; se saiu (fechou, filtro), fica a primeira da página
  const indice = visiveis.findIndex((d) => d.id === escolhida);
  const atual = indice >= 0 ? visiveis[indice] : daPagina[0] ?? null;
  const indiceAtual = atual ? visiveis.indexOf(atual) : -1;

  const irPara = useCallback(
    (i: number) => {
      const d = visiveis[i];
      if (!d) return;
      setEscolhida(d.id);
      setPagina(Math.floor(i / POR_PAGINA));
      requestAnimationFrame(() => lista.current?.querySelector(`[data-divergencia="${d.id}"]`)?.scrollIntoView({ block: 'nearest' }));
    },
    [visiveis]
  );

  // ↑ ↓ (ou k j) andam pela lista, fora dos campos de texto
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement;
      if (alvo.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        irPara(indiceAtual + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        irPara(indiceAtual - 1);
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [irPara, indiceAtual]);

  if (!servico) {
    return (
      <EstadoVazio icone={<CreditCard className="h-6 w-6" />} titulo="Conferência indisponível" descricao="A conferência de cartões precisa do banco conectado." />
    );
  }

  const comErro = cruzamentos.filter((c) => c.erro);
  const ultimo = cruzamentos.map((c) => c.rodouEm).filter((x): x is string => !!x).sort().at(-1);
  const mostrarLoja = lojas.length > 1 && !loja;

  /** Depois de fechar ou confirmar, a próxima da lista toma o lugar. */
  const eDepois = async (acao: () => Promise<void>) => {
    const proxima = visiveis[indiceAtual + 1] ?? visiveis[indiceAtual - 1] ?? null;
    await acao();
    setEscolhida(proxima?.id ?? null);
    if (!proxima) setFolhaAberta(false);
    await carregar();
  };

  const detalhe = (aoSair?: () => void) =>
    atual && (
      <DetalheDaDivergencia
        key={atual.id}
        d={atual}
        posicao={`${indiceAtual + 1} de ${visiveis.length}`}
        aoFechar={(m) => eDepois(() => servico.fechar(atual.id, m))}
        aoConfirmar={(p) => eDepois(() => servico.confirmarPar(atual.id, p))}
        aoRecusar={(p) => eDepois(() => servico.recusarPar(atual.id, p))}
        aoApagar={possoApagar ? () => eDepois(async () => void (await servico.apagarFechadas([atual.id]))) : undefined}
        aoAnterior={indiceAtual > 0 ? () => irPara(indiceAtual - 1) : undefined}
        aoProxima={indiceAtual < visiveis.length - 1 ? () => irPara(indiceAtual + 1) : undefined}
        aoSair={aoSair}
      />
    );

  const vazio = !carregando && visiveis.length === 0 && !(situacao === 'fechadas' && !fechadas);
  // As da lista (com filtro e busca) que se pode apagar de uma vez; a fechada à mão fica
  const apagaveis = situacao === 'fechadas' && possoApagar ? visiveis.filter(podeApagar) : [];
  const apagarDaLista = async () => {
    try {
      const n = await servico.apagarFechadas(apagaveis.map((d) => d.id));
      setEscolhida(null);
      await carregar();
      if (n < apagaveis.length) setErro(`${apagaveis.length - n} não puderam ser apagadas; atualize a lista.`);
    } catch (e) {
      setErro(`Não apagou: ${(e as Error).message}`);
    }
  };

  const marcando = situacao === 'abertas';
  const marcadasNaLista = marcando ? visiveis.filter((d) => marcadas.has(d.id)) : [];
  const marcar = (id: number) =>
    setMarcadas((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const marcarTodas = () => setMarcadas(marcadasNaLista.length === visiveis.length ? new Set() : new Set(visiveis.map((d) => d.id)));
  const darCienciaNasMarcadas = async (observacao: string) => {
    const ids = marcadasNaLista.map((d) => d.id);
    try {
      const n = await servico.darCiencia(ids, observacao);
      setMarcadas(new Set());
      setEscolhida(null);
      await carregar();
      if (n < ids.length) setErro(`${ids.length - n} não fecharam (já estavam fechadas ou são de loja que você não confere); a lista foi atualizada.`);
    } catch (e) {
      setErro(`Não deu ciência: ${(e as Error).message}`);
    }
  };

  return (
    <div className="flex w-full flex-col gap-3">
      {comErro.map((c) => (
        <p key={c.loja} className="flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          O cruzamento de {c.loja} falhou{c.erroEm ? ` em ${quando(c.erroEm)}` : ''}: {c.erro}. As divergências de lá podem estar
          desatualizadas — avise o TI.
        </p>
      ))}

      {foraDaConferencia.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--c-atencao)] bg-[color-mix(in_srgb,var(--c-atencao)_10%,transparent)] p-3 text-xs text-[var(--c-texto)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--c-atencao)]" />
          <span>
            <b>
              {foraDaConferencia.reduce((t, n) => t + n.quantas, 0)} linhas de extrato estão fora da conferência
            </b>
            : a maquininha não está cadastrada na loja em que o extrato foi subido —{' '}
            {foraDaConferencia.map((n) => `${n.nome} em ${n.loja} (${n.quantas})`).join(' · ')}. Cadastre na aba Maquininhas, ou
            apague o extrato e suba de novo na loja certa.
          </span>
        </div>
      )}

      {/* A barra: situação, busca, loja, maquininha; embaixo, os tipos com a contagem */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <FiltroSegmentado<Situacao>
            opcoes={[
              { id: 'abertas', rotulo: 'Abertas', contador: abertas.length },
              { id: 'fechadas', rotulo: 'Fechadas' },
            ]}
            ativo={situacao}
            aoEscolher={setSituacao}
          />
          <label className="relative order-last w-full sm:order-none sm:w-auto sm:min-w-[260px] sm:flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--c-texto-3)]" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Autorização, NSU, lançamento, NF ou valor"
              aria-label="Buscar"
              className={`${classeDoCampo} w-full pl-8 pr-8 font-normal`}
            />
            {busca && (
              <button type="button" onClick={() => setBusca('')} aria-label="Limpar a busca" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--c-texto-3)]">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          <span className="ml-auto flex items-center gap-2">
            {lojas.length > 1 && (
              <select
                value={loja}
                onChange={(e) => {
                  setLoja(e.target.value);
                  setMaquininha('');
                }}
                aria-label="Loja"
                className={classeDoCampo}
              >
                <option value="">Todas as lojas</option>
                {lojas.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            )}
            {maquininhas.length > 1 && (
              <select value={maquininha} onChange={(e) => setMaquininha(e.target.value)} aria-label="Maquininha" className={`${classeDoCampo} max-w-[200px]`}>
                <option value="">Todas as maquininhas</option>
                {maquininhas.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
            <button type="button" onClick={() => void carregar()} disabled={carregando} className={`${classeDoBotao.secundario} h-9`} aria-label="Atualizar" title="Atualizar">
              <RefreshCw className={`h-3.5 w-3.5 ${carregando ? 'animate-spin' : ''}`} />
            </button>
          </span>
        </div>
        {/* O que a loja faz: quatro ações em vez de nove tipos. Rolam de lado no celular */}
        <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none] md:mx-0 md:px-0">
          {(['', ...ACOES_DA_LOJA.map((a) => a.id)] as const).map((a) => {
            const n = a ? ACOES_DA_LOJA.find((x) => x.id === a)!.tipos.reduce((t, x) => t + conta[x], 0) : filtradas.length;
            if (a && n === 0 && acao !== a) return null;
            return (
              <button
                key={a || 'todas'}
                type="button"
                onClick={() => {
                  setAcao(a);
                  setTipo('');
                }}
                aria-pressed={acao === a}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition-colors ${
                  acao === a
                    ? 'border-[var(--c-acento)] bg-[var(--c-acento-suave)] text-[var(--c-acento)]'
                    : 'border-[var(--c-borda)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)]'
                }`}
              >
                {a ? ACOES_DA_LOJA.find((x) => x.id === a)!.nome : 'Todas'} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
        {acaoEscolhida && (
          <div className="flex flex-col gap-2 rounded-xl bg-[var(--c-superficie-2)] px-3 py-2">
            <p className="text-[11px] text-[var(--c-texto-2)]">{acaoEscolhida.explica}</p>
            {tiposDaAcao.length > 1 && (
              <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]">
                {(['', ...tiposDaAcao] as const).map((t) => (
                  <button
                    key={t || 'todos'}
                    type="button"
                    onClick={() => setTipo(t)}
                    aria-pressed={tipo === t}
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
                      tipo === t
                        ? 'border-[var(--c-acento)] text-[var(--c-acento)]'
                        : 'border-[var(--c-borda)] text-[var(--c-texto-3)] hover:text-[var(--c-texto)]'
                    }`}
                  >
                    {t ? NOME_DO_TIPO[t] : 'Todos'}{' '}
                    <span className="tabular-nums opacity-70">{t ? conta[t] : daAcao.length}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {erro && <p className="rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">{erro}</p>}

      {situacao === 'fechadas' && servicoDeConferencias && (
        <ConferenciasConcluidas
          conferencias={loja ? concluidas.filter((c) => c.loja === loja) : concluidas}
          servico={servicoDeConferencias}
          aoErro={setErro}
        />
      )}

      {vazio ? (
        <section className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)]">
          <EstadoVazio
            icone={<CheckCircle2 className="h-6 w-6" />}
            titulo={busca || maquininha ? 'Nada com esse filtro' : situacao === 'abertas' ? 'Nada em aberto' : 'Nenhuma fechada fora das conferências'}
            descricao={
              busca || maquininha
                ? 'Limpe a busca ou escolha outra maquininha.'
                : situacao === 'abertas'
                  ? 'O RSYS e os extratos enviados batem. Suba o extrato do período na aba Extratos para conferir mais.'
                  : 'As divergências corrigidas ou com ciência aparecem aqui até a conferência do extrato ser concluída, na aba Extratos.'
            }
          />
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(380px,1fr)]">
          {/* A tabela */}
          <section className="min-w-0 overflow-hidden rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-[var(--s-1)]">
            {situacao === 'fechadas' && concluidas.length > 0 && (
              <p className="border-b border-[var(--c-borda)] px-4 py-2 text-[11px] text-[var(--c-texto-2)]">
                Fechadas que ainda não entraram numa conferência concluída
              </p>
            )}
            {marcando && visiveis.length > 0 && (
              <BarraDeSelecao
                total={visiveis.length}
                marcadas={marcadasNaLista.length}
                aoMarcarTodas={marcarTodas}
                aoLimpar={() => setMarcadas(new Set())}
                aoDarCiencia={darCienciaNasMarcadas}
              />
            )}
            <div
              className={`hidden gap-x-3 border-b border-[var(--c-borda)] bg-[var(--c-superficie-2)] py-2 pr-4 text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)] lg:grid ${
                marcando ? 'pl-11' : 'pl-4'
              } ${COLUNAS}`}
            >
              <span>Tipo</span>
              <span>{mostrarLoja ? 'Loja · maquininha' : 'Maquininha'}</span>
              <span>Venda</span>
              <span>No extrato</span>
              <span>No RSYS</span>
              <span>Referência</span>
            </div>
            {carregando && daSituacao.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--c-texto-3)]">Carregando…</p>
            ) : situacao === 'fechadas' && !fechadas ? (
              <p className="px-4 py-6 text-center text-xs text-[var(--c-texto-3)]">Carregando as fechadas…</p>
            ) : (
              <ul ref={lista}>
                {daPagina.map((d) => (
                  <LinhaDaTabela
                    key={d.id}
                    d={d}
                    mostrarLoja={mostrarLoja}
                    escolhida={atual?.id === d.id}
                    aoEscolher={() => {
                      setEscolhida(d.id);
                      setFolhaAberta(true);
                    }}
                    marcada={marcadas.has(d.id)}
                    aoMarcar={marcando ? () => marcar(d.id) : undefined}
                  />
                ))}
              </ul>
            )}
            <footer className="flex items-center justify-between gap-3 px-4 py-2 text-[11px] text-[var(--c-texto-3)]">
              <span className="flex items-center gap-3">
                <span className="tabular-nums">
                  {visiveis.length === 0
                    ? '—'
                    : `${pagina * POR_PAGINA + 1}–${Math.min((pagina + 1) * POR_PAGINA, visiveis.length)} de ${visiveis.length}`}
                </span>
                {apagaveis.length > 0 && (
                  <span
                    className="flex items-center gap-2"
                    title="Apaga as corrigidas, canceladas e de par confirmado que estão na lista, com o filtro de agora. As com ciência ficam: apagadas, voltariam a abrir."
                  >
                    <BotaoApagar
                      rotulo={`Apagar ${apagaveis.length === 1 ? 'a 1' : `as ${apagaveis.length}`} da lista`}
                      aoApagar={apagarDaLista}
                    />
                    {apagaveis.length < visiveis.length && (
                      <span className="hidden sm:inline">com ciência ficam ({visiveis.length - apagaveis.length})</span>
                    )}
                  </span>
                )}
              </span>
              {paginas > 1 && (
                <span className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPagina((p) => p - 1)}
                    disabled={pagina === 0}
                    aria-label="Página anterior"
                    className="rounded-lg p-1.5 hover:bg-[var(--c-superficie-2)] disabled:opacity-30"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="tabular-nums">
                    {pagina + 1}/{paginas}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPagina((p) => p + 1)}
                    disabled={pagina >= paginas - 1}
                    aria-label="Próxima página"
                    className="rounded-lg p-1.5 hover:bg-[var(--c-superficie-2)] disabled:opacity-30"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </span>
              )}
            </footer>
          </section>

          {/* O detalhe: ao lado no computador, preso enquanto a tabela rola */}
          <aside className="sticky top-0 hidden max-h-[calc(100dvh-15rem)] min-h-[420px] overflow-hidden rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-[var(--s-1)] lg:flex lg:flex-col">
            {detalhe()}
          </aside>
        </div>
      )}

      {/* No celular, o detalhe abre em tela cheia */}
      {folhaAberta && atual && (
        <div className="fixed inset-0 z-50 bg-[var(--c-superficie)] lg:hidden" role="dialog" aria-modal="true" aria-label="Divergência">
          {detalhe(() => setFolhaAberta(false))}
        </div>
      )}

      {ultimo && <p className="text-center text-[10px] text-[var(--c-texto-3)]">Último cruzamento: {quando(ultimo)}</p>}
    </div>
  );
};
