/**
 * CONFERÊNCIA DE CARTÕES · DIVERGÊNCIAS — o apontamento (seção 6 da
 * especificação). Cada cartão diz o que não bateu, mostra o lado do RSYS e o
 * do extrato, e os números de registro para a loja achar o lançamento.
 *
 * Quem abre e fecha é o banco (cartoes-cruzamento.sql): a loja corrige no
 * RSYS e, no envio seguinte do Painel, a divergência fecha sozinha. Daqui só
 * se fecha à mão, com o motivo, e se escolhe o par quando há mais de um
 * candidato. Cada um vê só as lojas que confere (a RLS filtra).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, CreditCard, RefreshCw } from 'lucide-react';
import { supabase } from '../servicos/supabase';
import {
  divergenciasPeloSupabase,
  contarPorTipo,
  comoFechou,
  motivoServe,
  registroDaParcela,
  vendasDasParcelas,
  NOME_DO_TIPO,
  O_QUE_FAZER,
  TIPOS_DE_DIVERGENCIA,
  MOTIVO_MINIMO,
  type Cruzamento,
  type Divergencia,
  type LinhaNaDivergencia,
  type ParcelaNaDivergencia,
  type TipoDeDivergencia,
} from '../servicos/divergenciasCartao';
import { CartaoLista, EstadoVazio, FiltroSegmentado, classeDoBotao } from './PadraoWeb';

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const dia = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const reais = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** A cor de cada tipo: vermelho é erro de lançamento; âmbar, falta conferir; neutro, aviso do RSYS. */
const COR_DO_TIPO: Record<TipoDeDivergencia, string> = {
  parcelas_diferentes: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  valor_diferente: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  maquininha_trocada: 'text-[var(--c-erro)] bg-[color-mix(in_srgb,var(--c-erro)_12%,transparent)]',
  so_extrato: 'text-[var(--c-atencao)] bg-[color-mix(in_srgb,var(--c-atencao)_14%,transparent)]',
  so_rsys: 'text-[var(--c-atencao)] bg-[color-mix(in_srgb,var(--c-atencao)_14%,transparent)]',
  confirmar_par: 'text-[var(--c-info)] bg-[color-mix(in_srgb,var(--c-info)_14%,transparent)]',
  aviso_rsys: 'text-[var(--c-texto-2)] bg-[var(--c-superficie-2)]',
};

const POR_PAGINA = 60;

// ─── Os dois lados ───────────────────────────────────────────────────────

const Rotulo: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">{children}</span>
);

/** Uma venda do RSYS: o total, as parcelas que importam aqui, e onde achar o lançamento. */
const VendaDoRsys: React.FC<{ parcelas: ParcelaNaDivergencia[]; acao?: React.ReactNode; destacarMaquininha?: boolean }> = ({
  parcelas,
  acao,
  destacarMaquininha,
}) => {
  const p = parcelas[0];
  return (
    <div className="min-w-0 rounded-xl bg-[var(--c-superficie-2)] p-3">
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
          {p.autorizacao && <span className="block text-[11px] text-[var(--c-texto-3)]">Autorização {p.autorizacao}</span>}
          {p.aviso_rsys && <span className="block text-[11px] font-bold text-[var(--c-atencao)]">{p.aviso_rsys}</span>}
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

const LinhaDoExtrato: React.FC<{ l: LinhaNaDivergencia }> = ({ l }) => (
  <div className="min-w-0 rounded-xl bg-[var(--c-superficie-2)] p-3">
    <span className="flex justify-between gap-3 text-xs tabular-nums">
      <span className="font-extrabold text-[var(--c-texto)]">
        {l.parcela ? `Parcela ${l.parcela}/${l.parcelas}` : `Venda em ${l.parcelas}x`}
      </span>
      <span className="shrink-0 text-right font-extrabold text-[var(--c-texto)]">
        {l.valor_bruto !== null ? reais(l.valor_bruto) : <>{reais(l.valor_liquido)} <span className="font-normal text-[var(--c-texto-3)]">líq.</span></>}
      </span>
    </span>
    <span className="block text-[11px] text-[var(--c-texto-2)]">
      Venda {dia(l.data_venda)}
      {l.data_pagamento && <> · pagamento {dia(l.data_pagamento)}</>}
      {l.autorizacao && <> · autorização {l.autorizacao}</>}
      {l.nsu && <> · NSU {l.nsu}</>}
    </span>
    <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
      {l.estabelecimento}
      {l.arquivo && <> · {l.arquivo}</>}
    </span>
  </div>
);

// ─── Um cartão ───────────────────────────────────────────────────────────

const CartaoDaDivergencia: React.FC<{
  d: Divergencia;
  mostrarLoja: boolean;
  aoFechar: (motivo: string) => Promise<void>;
  aoConfirmar: (parcela: string) => Promise<void>;
}> = ({ d, mostrarLoja, aoFechar, aoConfirmar }) => {
  const [fechando, setFechando] = useState(false);
  const [motivo, setMotivo] = useState('');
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

  return (
    <article className="border-b border-[var(--c-borda)] px-4 py-4 last:border-0">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${COR_DO_TIPO[d.tipo]}`}>{NOME_DO_TIPO[d.tipo]}</span>
        <span className="text-xs font-bold text-[var(--c-texto)]">
          {mostrarLoja && <>{d.loja} · </>}
          {d.maquininha ?? '—'}
        </span>
        <span className="text-[11px] text-[var(--c-texto-3)]">venda {dia(d.dia)}</span>
      </header>
      {aberta && <p className="mt-1 text-[11px] leading-4 text-[var(--c-texto-3)]">{O_QUE_FAZER[d.tipo]}</p>}

      <div className={`mt-3 grid grid-cols-1 gap-3 ${vendas.length && d.extrato.length ? 'md:grid-cols-2' : ''}`}>
        {vendas.length > 0 && (
          <div className="min-w-0">
            <Rotulo>No RSYS</Rotulo>
            <div className="flex flex-col gap-2">
              {vendas.map((v) => (
                <VendaDoRsys key={v[0].id} parcelas={v} destacarMaquininha={d.tipo === 'maquininha_trocada'} />
              ))}
            </div>
          </div>
        )}
        {d.extrato.length > 0 && (
          <div className="min-w-0">
            <Rotulo>No extrato</Rotulo>
            <div className="flex flex-col gap-2">
              {d.extrato.map((l, i) => (
                <LinhaDoExtrato key={i} l={l} />
              ))}
            </div>
          </div>
        )}
      </div>

      {d.tipo === 'confirmar_par' && candidatos.length > 0 && (
        <div className="mt-3">
          <Rotulo>{aberta ? 'Qual destas vendas do RSYS é a do extrato?' : 'Os candidatos'}</Rotulo>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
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
        </div>
      )}

      <footer className="mt-3 flex flex-col gap-2">
        {aberta ? (
          fechando ? (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
              <textarea
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                maxLength={500}
                autoFocus
                placeholder="Por que fechar sem corrigir? (ex.: o erro está no extrato)"
                aria-label="Motivo para fechar"
                className="min-h-[2.5rem] flex-1 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 py-2 text-xs text-[var(--c-texto)]"
              />
              <span className="flex gap-2">
                <button type="button" onClick={() => setFechando(false)} disabled={ocupado} className={classeDoBotao.secundario}>
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={ocupado || !motivoServe(motivo)}
                  onClick={() => fazer(() => aoFechar(motivo))}
                  className={classeDoBotao.principal}
                  title={motivoServe(motivo) ? undefined : `Escreva o motivo (ao menos ${MOTIVO_MINIMO} letras)`}
                >
                  Fechar
                </button>
              </span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] text-[var(--c-texto-3)]">Aberta em {quando(d.abertaEm)}</span>
              <button type="button" onClick={() => setFechando(true)} className={`${classeDoBotao.secundario} h-8 text-[11px]`}>
                Fechar à mão
              </button>
            </div>
          )
        ) : (
          <p className={`flex items-start gap-1.5 text-[11px] ${d.fechadaComo === 'corrigida' ? 'text-[var(--c-ok)]' : 'text-[var(--c-texto-2)]'}`}>
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {comoFechou(d)}
          </p>
        )}
        {erro && <p className="text-[11px] text-[var(--c-erro)]">{erro}</p>}
      </footer>
    </article>
  );
};

// ─── A tela ──────────────────────────────────────────────────────────────

type Situacao = 'abertas' | 'fechadas';

export const TelaDivergenciasCartoes: React.FC = () => {
  const servico = useMemo(() => (supabase ? divergenciasPeloSupabase(supabase) : null), []);
  const [situacao, setSituacao] = useState<Situacao>('abertas');
  const [abertas, setAbertas] = useState<Divergencia[]>([]);
  const [fechadas, setFechadas] = useState<Divergencia[] | null>(null);
  const [cruzamentos, setCruzamentos] = useState<Cruzamento[]>([]);
  const [tipo, setTipo] = useState<TipoDeDivergencia | ''>('');
  const [loja, setLoja] = useState('');
  const [mostrar, setMostrar] = useState(POR_PAGINA);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  const carregar = useCallback(async () => {
    if (!servico) return;
    setCarregando(true);
    setErro('');
    try {
      const [a, c] = await Promise.all([servico.abertas(), servico.cruzamentos()]);
      setAbertas(a);
      setCruzamentos(c);
      setFechadas(null);
    } catch (e) {
      setErro(`As divergências não carregaram: ${(e as Error).message}`);
    } finally {
      setCarregando(false);
    }
  }, [servico]);

  useEffect(() => void carregar(), [carregar]);

  // As fechadas só descem quando alguém pede para ver
  useEffect(() => {
    if (situacao !== 'fechadas' || fechadas || !servico) return;
    servico
      .fechadas()
      .then(setFechadas)
      .catch((e) => setErro(`As fechadas não carregaram: ${(e as Error).message}`));
  }, [situacao, fechadas, servico]);

  useEffect(() => setMostrar(POR_PAGINA), [situacao, tipo, loja]);

  const daSituacao = situacao === 'abertas' ? abertas : fechadas ?? [];
  const lojas = useMemo(() => [...new Set([...cruzamentos.map((c) => c.loja), ...abertas.map((d) => d.loja)])].sort(), [cruzamentos, abertas]);
  const daLoja = useMemo(() => (loja ? daSituacao.filter((d) => d.loja === loja) : daSituacao), [daSituacao, loja]);
  const conta = useMemo(() => contarPorTipo(daLoja), [daLoja]);
  const visiveis = useMemo(() => (tipo ? daLoja.filter((d) => d.tipo === tipo) : daLoja), [daLoja, tipo]);

  if (!servico) {
    return (
      <EstadoVazio icone={<CreditCard className="h-6 w-6" />} titulo="Conferência indisponível" descricao="A conferência de cartões precisa do banco conectado." />
    );
  }

  const comErro = cruzamentos.filter((c) => c.erro);
  const ultimo = cruzamentos.map((c) => c.rodouEm).filter((x): x is string => !!x).sort().at(-1);

  const fechar = async (d: Divergencia, motivo: string) => {
    await servico.fechar(d.id, motivo);
    await carregar();
  };
  const confirmar = async (d: Divergencia, parcela: string) => {
    await servico.confirmarPar(d.id, parcela);
    await carregar();
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <p className="max-w-3xl text-sm text-[var(--c-texto-2)]">
        O que não bateu entre o RSYS e o extrato da maquininha. Corrija no RSYS: no envio seguinte a divergência{' '}
        <b>fecha sozinha</b>. Se o erro não é do RSYS, feche à mão dizendo por quê.
      </p>

      {comErro.map((c) => (
        <p key={c.loja} className="flex items-start gap-2 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          O cruzamento de {c.loja} falhou{c.erroEm ? ` em ${quando(c.erroEm)}` : ''}: {c.erro}. As divergências de lá podem estar
          desatualizadas — avise o TI.
        </p>
      ))}

      <CartaoLista
        barra={
          <div className="flex w-full flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <FiltroSegmentado<Situacao>
                opcoes={[
                  { id: 'abertas', rotulo: 'Abertas', contador: abertas.length },
                  { id: 'fechadas', rotulo: 'Fechadas' },
                ]}
                ativo={situacao}
                aoEscolher={setSituacao}
              />
              <span className="flex items-center gap-2">
                {lojas.length > 1 && (
                  <select
                    value={loja}
                    onChange={(e) => setLoja(e.target.value)}
                    aria-label="Loja"
                    className="h-9 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 text-xs font-bold text-[var(--c-texto)]"
                  >
                    <option value="">Todas as lojas</option>
                    {lojas.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                )}
                <button type="button" onClick={() => void carregar()} disabled={carregando} className={`${classeDoBotao.secundario} h-9`} aria-label="Atualizar">
                  <RefreshCw className={`h-3.5 w-3.5 ${carregando ? 'animate-spin' : ''}`} />
                </button>
              </span>
            </div>
            {/* Os tipos rolam de lado no celular, em vez de quebrar em três linhas */}
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none]">
              {(['', ...TIPOS_DE_DIVERGENCIA] as const).map((t) => {
                const n = t ? conta[t] : daLoja.length;
                if (t && n === 0 && tipo !== t) return null;
                return (
                  <button
                    key={t || 'todos'}
                    type="button"
                    onClick={() => setTipo(t)}
                    aria-pressed={tipo === t}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
                      tipo === t
                        ? 'border-[var(--c-acento)] bg-[var(--c-acento-suave)] text-[var(--c-acento)]'
                        : 'border-[var(--c-borda)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)]'
                    }`}
                  >
                    {t ? NOME_DO_TIPO[t] : 'Todos'} <span className="tabular-nums opacity-70">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>
        }
      >
        {erro && <p className="m-4 rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">{erro}</p>}
        {carregando && abertas.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[var(--c-texto-3)]">Carregando…</p>
        ) : situacao === 'fechadas' && !fechadas ? (
          <p className="px-4 py-6 text-center text-xs text-[var(--c-texto-3)]">Carregando as fechadas…</p>
        ) : visiveis.length === 0 ? (
          <EstadoVazio
            icone={<CheckCircle2 className="h-6 w-6" />}
            titulo={situacao === 'abertas' ? 'Nada em aberto' : 'Nenhuma fechada ainda'}
            descricao={
              situacao === 'abertas'
                ? 'O RSYS e os extratos enviados batem. Suba o extrato do período na aba Extratos para conferir mais.'
                : 'As divergências corrigidas ou fechadas à mão aparecem aqui.'
            }
          />
        ) : (
          <>
            {visiveis.slice(0, mostrar).map((d) => (
              <CartaoDaDivergencia
                key={d.id}
                d={d}
                mostrarLoja={lojas.length > 1 && !loja}
                aoFechar={(m) => fechar(d, m)}
                aoConfirmar={(p) => confirmar(d, p)}
              />
            ))}
            {visiveis.length > mostrar && (
              <div className="border-t border-[var(--c-borda)] p-3 text-center">
                <button type="button" onClick={() => setMostrar((m) => m + POR_PAGINA)} className={classeDoBotao.secundario}>
                  Mostrar mais {Math.min(POR_PAGINA, visiveis.length - mostrar)} de {visiveis.length - mostrar}
                </button>
              </div>
            )}
          </>
        )}
      </CartaoLista>

      {ultimo && (
        <p className="text-center text-[10px] text-[var(--c-texto-3)]">Último cruzamento: {quando(ultimo)}</p>
      )}
    </div>
  );
};
