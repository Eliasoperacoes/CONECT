/**
 * CONFERÊNCIA DE CARTÕES · RESPONSÁVEIS — quem confere cada loja.
 *
 * A lista é o acesso da ferramenta inteira (a dupla, 11/12/2026): quem está
 * numa loja confere só ela; "Todas as lojas" vê as cinco; quem não está
 * não vê. Editam Diretoria, TI e RH. Quem grava e registra é o banco
 * (cartoes_incluir_responsavel / cartoes_retirar_responsavel); aqui só se
 * mostra e se pede.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CreditCard, Plus, X, History } from 'lucide-react';
import { supabase } from '../servicos/supabase';
import { bancoDados } from '../servicos/bancoDados';
import {
  cartoesPeloSupabase,
  agruparPorLoja,
  candidatosPara,
  fraseDaMudanca,
  TODAS_AS_LOJAS,
  type LojaDaLista,
  type MudancaDeResponsavel,
  type Responsavel,
} from '../servicos/conferenciaCartoes';
import { AvatarSuave, CartaoLista, EstadoVazio, classeDoBotao } from './PadraoWeb';

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** Incluir alguém no grupo: a busca e as fichas que batem com ela. */
const IncluirNoGrupo: React.FC<{
  loja: LojaDaLista;
  responsaveis: Responsavel[];
  aoIncluir: (colaboradorId: string) => Promise<void>;
  aoFechar: () => void;
}> = ({ loja, responsaveis, aoIncluir, aoFechar }) => {
  const [busca, setBusca] = useState('');
  const [gravando, setGravando] = useState('');
  const colaboradores = useMemo(() => bancoDados.obterColaboradores(), []);
  const candidatos = candidatosPara(loja, busca, responsaveis, colaboradores).slice(0, 6);

  return (
    <div className="border-b border-[var(--c-borda)] bg-[var(--c-superficie-2)] px-4 py-3">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && aoFechar()}
          placeholder="Buscar pelo nome, setor ou loja"
          aria-label={`Buscar colaborador para ${loja}`}
          className="h-9 min-w-0 flex-1 rounded-xl border border-[var(--c-borda)] bg-[var(--c-superficie)] px-3 text-xs text-[var(--c-texto)] outline-none focus:border-[var(--c-acento)]"
        />
        <button type="button" onClick={aoFechar} aria-label="Fechar a busca" className="rounded-lg p-2 text-[var(--c-texto-3)] hover:text-[var(--c-texto)]">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="mt-2 flex flex-col">
        {candidatos.length === 0 ? (
          <p className="py-2 text-[11px] text-[var(--c-texto-3)]">Ninguém com esse nome fora desta lista.</p>
        ) : (
          candidatos.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={!!gravando}
              onClick={async () => {
                setGravando(c.id);
                try {
                  await aoIncluir(c.id);
                  aoFechar();
                } finally {
                  setGravando('');
                }
              }}
              className="flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[var(--c-superficie)] disabled:opacity-50"
            >
              <AvatarSuave nome={c.nome} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-bold text-[var(--c-texto)]">{c.nome}</span>
                <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
                  {c.setor} · {c.loja}
                </span>
              </span>
              <span className="text-[10px] font-bold text-[var(--c-acento)]">{gravando === c.id ? 'Incluindo…' : 'Incluir'}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};

/** Retirar pede um segundo toque: o primeiro só arma, e desarma sozinho. */
const BotaoRetirar: React.FC<{ nome: string; aoRetirar: () => Promise<void> }> = ({ nome, aoRetirar }) => {
  const [armado, setArmado] = useState(false);
  const [retirando, setRetirando] = useState(false);
  useEffect(() => {
    if (!armado) return;
    const t = setTimeout(() => setArmado(false), 4000);
    return () => clearTimeout(t);
  }, [armado]);
  return (
    <button
      type="button"
      disabled={retirando}
      aria-label={armado ? `Confirmar a retirada de ${nome}` : `Retirar ${nome}`}
      onClick={async () => {
        if (!armado) return setArmado(true);
        setRetirando(true);
        try {
          await aoRetirar();
        } finally {
          setRetirando(false);
          setArmado(false);
        }
      }}
      className={`flex-shrink-0 rounded-lg border px-3 py-1.5 text-[10px] font-bold transition-colors disabled:opacity-50 ${
        armado
          ? 'border-[var(--c-erro)] text-[var(--c-erro)]'
          : 'border-[var(--c-borda)] text-[var(--c-texto-2)] hover:border-[var(--c-erro)] hover:text-[var(--c-erro)]'
      }`}
    >
      {retirando ? 'Retirando…' : armado ? 'Confirmar' : 'Retirar'}
    </button>
  );
};

export const TelaResponsaveisCartoes: React.FC = () => {
  const servico = useMemo(() => (supabase ? cartoesPeloSupabase(supabase) : null), []);
  const [responsaveis, setResponsaveis] = useState<Responsavel[]>([]);
  const [historico, setHistorico] = useState<MudancaDeResponsavel[]>([]);
  const [incluindoEm, setIncluindoEm] = useState<LojaDaLista | null>(null);
  const [erro, setErro] = useState('');
  const [carregou, setCarregou] = useState(false);

  const carregar = useCallback(async () => {
    if (!servico) return;
    try {
      const [lista, mudancas] = await Promise.all([servico.listarResponsaveis(), servico.historico()]);
      setResponsaveis(lista);
      setHistorico(mudancas);
      setErro('');
    } catch (e) {
      setErro(`A lista não carregou: ${(e as Error).message}`);
    } finally {
      setCarregou(true);
    }
  }, [servico]);

  useEffect(() => void carregar(), [carregar]);

  const grupos = useMemo(() => agruparPorLoja(responsaveis, bancoDados.obterColaboradores()), [responsaveis]);

  if (!servico) {
    return (
      <EstadoVazio
        icone={<CreditCard className="h-6 w-6" />}
        titulo="Conferência indisponível"
        descricao="A conferência de cartões precisa do banco conectado."
      />
    );
  }

  const fazer = async (acao: () => Promise<void>) => {
    try {
      await acao();
      setErro('');
    } catch (e) {
      setErro((e as Error).message);
    }
    await carregar();
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {/* A aba já diz o nome: aqui, só o que a lista faz */}
      <p className="max-w-3xl text-sm text-[var(--c-texto-2)]">
        Quem está na lista de uma loja confere <b>só aquela loja</b>. Quem está em <b>Todas as lojas</b> vê as cinco, com
        todas as divergências. Quem não está em nenhuma lista não vê a ferramenta. Toda mudança fica registrada.
      </p>
      {erro && <p className="rounded-xl bg-[var(--c-superficie-2)] p-3 text-xs text-[var(--c-erro)]">{erro}</p>}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {grupos.map(({ loja, pessoas }) => (
          <CartaoLista
            key={loja}
            id={`responsaveis-${loja.toLowerCase().replace(/\s+/g, '-')}`}
            barra={
              // Numa linha só também no celular: o botão não vira uma faixa inteira
              <div className="flex w-full items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm font-extrabold text-[var(--c-texto)]">{loja}</span>
                  {/* Loja sem ninguém é loja que ninguém confere: aparece em atenção */}
                  <span
                    className={`block text-[10px] ${
                      loja !== TODAS_AS_LOJAS && pessoas.length === 0 ? 'font-bold text-[var(--c-atencao)]' : 'text-[var(--c-texto-3)]'
                    }`}
                  >
                    {loja === TODAS_AS_LOJAS
                      ? 'Financeiro, diretoria e ADM: veem as cinco lojas'
                      : pessoas.length === 0
                        ? 'Sem responsável'
                        : `${pessoas.length} ${pessoas.length === 1 ? 'pessoa confere' : 'pessoas conferem'} esta loja`}
                  </span>
                </span>
                {incluindoEm !== loja && (
                  <button type="button" onClick={() => setIncluindoEm(loja)} className={classeDoBotao.secundario}>
                    <Plus className="h-3.5 w-3.5" /> Incluir
                  </button>
                )}
              </div>
            }
          >
            {incluindoEm === loja && (
              <IncluirNoGrupo
                loja={loja}
                responsaveis={responsaveis}
                aoIncluir={(id) => fazer(() => servico.incluir(id, loja))}
                aoFechar={() => setIncluindoEm(null)}
              />
            )}
            {pessoas.length === 0 && incluindoEm !== loja && carregou && (
              <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">Toque em Incluir para escolher quem confere.</p>
            )}
            {pessoas.map((p) => (
              <div key={p.id} className="flex items-center gap-3 border-b border-[var(--c-borda)] px-4 py-3 last:border-0">
                <AvatarSuave nome={p.nome} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-bold text-[var(--c-texto)]">{p.nome}</span>
                  <span className={`block truncate text-[10px] ${p.ativo ? 'text-[var(--c-texto-3)]' : 'text-[var(--c-erro)]'}`}>
                    {p.ativo ? `${p.setor} · ${p.lojaDaFicha}` : 'Ficha inativa: não confere nada enquanto estiver assim'}
                  </span>
                </span>
                <BotaoRetirar nome={p.nome} aoRetirar={() => fazer(() => servico.retirar(p.id, loja))} />
              </div>
            ))}
          </CartaoLista>
        ))}
      </div>

      <CartaoLista
        id="responsaveis-historico"
        barra={
          <span className="flex items-center gap-2 text-sm font-extrabold text-[var(--c-texto)]">
            <History className="h-4 w-4 text-[var(--c-texto-3)]" /> Últimas mudanças
          </span>
        }
      >
        {historico.length === 0 ? (
          <p className="px-4 py-4 text-[11px] text-[var(--c-texto-3)]">Nenhuma mudança ainda. Cada inclusão e retirada aparece aqui.</p>
        ) : (
          historico.map((m, i) => (
            <div key={`${m.quando}-${i}`} className="flex items-center justify-between gap-3 border-b border-[var(--c-borda)] px-4 py-2.5 last:border-0">
              <span className="min-w-0 text-xs text-[var(--c-texto-2)]">{fraseDaMudanca(m)}</span>
              <span className="flex-shrink-0 text-[10px] tabular-nums text-[var(--c-texto-3)]">{quando(m.quando)}</span>
            </div>
          ))
        )}
      </CartaoLista>
    </div>
  );
};
