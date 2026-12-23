/**
 * ESTAÇÃO DE COTAÇÃO (docs/cotador/SPEC-estacao.md): liga o laço do PC de
 * compras e mostra, a quem está atendendo a fila, como a estação está.
 *
 * Para todo o resto (outro setor, outro PC, sem a extensão, modo local sem
 * banco) não aparece nada e não chama nada: quem decide é `criarEstacao`.
 *
 * PARADA TEM CARA E TEM BOTÃO (Elias, 23/12/2026). A estação parava sem
 * ninguém no PC de Compras saber: ligava uma vez só, ao abrir, e o sinal
 * que não saía era engolido com a faixa dizendo "ativa". Agora a parada é
 * uma faixa vermelha com o motivo e "Reativar" — que liga de novo e, se a
 * extensão não voltar, recarrega a página. No PC que já foi a estação, a
 * estação também tenta ligar de novo sozinha, a cada 30 s.
 */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../servicos/supabase';
import {
  criarEstacao,
  atendeAFila,
  extensaoPelaJanela,
  bancoPeloSupabase,
  manterAcordadoPeloNavegador,
  estePcJaFoiEstacao,
  marcarEstePcComoEstacao,
  INTERVALO_NOVA_TENTATIVA_MS,
  type Estacao,
  type SituacaoSite,
  type SituacaoDaEstacao,
} from '../servicos/estacaoCotacao';

const ROTULO: Record<SituacaoSite, string> = { ok: 'ok', deslogado: 'deslogado', fora: 'aba fechada' };
const PARADA: SituacaoDaEstacao = { ativa: false, sites: {}, precisaRecarregar: false, problema: null };

/** O que a faixa mostra — sem estado, para a tela e para o print */
export type FaixaDaEstacao =
  | { tipo: 'nada' }
  | { tipo: 'parada'; motivo: string }
  | { tipo: 'sem-sites-neste-pc' }
  | { tipo: 'sites-com-problema'; problemas: string[] }
  | { tipo: 'ativa'; sites: number };

export const faixaDaEstacao = (s: SituacaoDaEstacao, foiEstacao: boolean): FaixaDaEstacao => {
  if (s.precisaRecarregar) return { tipo: 'parada', motivo: 'a extensão foi recarregada' };
  if (!s.ativa) {
    // PC sem a extensão (ou que nunca foi a estação): não é com ele
    return foiEstacao && s.problema ? { tipo: 'parada', motivo: s.problema } : { tipo: 'nada' };
  }
  if (s.problema) return { tipo: 'parada', motivo: s.problema };
  if (!atendeAFila(s.sites)) {
    return foiEstacao ? { tipo: 'parada', motivo: 'nenhum site de fornecedor aberto neste PC' } : { tipo: 'sem-sites-neste-pc' };
  }
  const problemas = Object.entries(s.sites)
    .filter(([, v]) => v !== 'ok')
    .map(([nome, v]) => `${nome.charAt(0).toUpperCase()}${nome.slice(1)}: ${ROTULO[v]}`);
  return problemas.length ? { tipo: 'sites-com-problema', problemas } : { tipo: 'ativa', sites: Object.keys(s.sites).length };
};

const BOTAO =
  'ml-2 inline-flex items-center rounded-md px-2.5 py-0.5 text-[11px] font-bold disabled:opacity-60 focus:outline-none focus-visible:ring-2';

export function FaixaDaEstacaoNaTela({
  faixa,
  ocupado,
  onReativar,
  onConferir,
}: {
  faixa: FaixaDaEstacao;
  ocupado: boolean;
  onReativar: () => void;
  onConferir: () => void;
}) {
  if (faixa.tipo === 'nada') return null;
  if (faixa.tipo === 'parada') {
    return (
      <div role="alert" className="w-full px-4 py-1.5 text-xs font-bold text-center flex-shrink-0 bg-red-600 text-white">
        Estação de cotação parada: {faixa.motivo}. Os pedidos dos vendedores ficam esperando.
        <button type="button" disabled={ocupado} onClick={onReativar} className={`${BOTAO} bg-white text-red-700 focus-visible:ring-white`}>
          {ocupado ? 'Reativando…' : 'Reativar'}
        </button>
      </div>
    );
  }
  if (faixa.tipo === 'sem-sites-neste-pc') {
    return (
      <div role="status" className="w-full px-4 py-1 text-[11px] font-semibold text-center flex-shrink-0 bg-[var(--c-canvas)] text-[var(--c-texto-suave,inherit)] opacity-70">
        Este PC não atende a fila de cotação: nenhum B2B aberto
      </div>
    );
  }
  if (faixa.tipo === 'sites-com-problema') {
    return (
      <div role="status" className="w-full px-4 py-1 text-[11px] font-semibold text-center flex-shrink-0 bg-amber-100 text-amber-900">
        Estação de cotação ativa · {faixa.problemas.join(' · ')} — entre no site e confira
        <button type="button" disabled={ocupado} onClick={onConferir} className={`${BOTAO} bg-amber-900 text-amber-50 focus-visible:ring-amber-900`}>
          {ocupado ? 'Conferindo…' : 'Conferir sites'}
        </button>
      </div>
    );
  }
  return (
    <div role="status" className="w-full px-4 py-1 text-[11px] font-semibold text-center flex-shrink-0 bg-[var(--c-canvas)] text-[var(--c-texto-suave,inherit)] opacity-70">
      Estação de cotação ativa · {faixa.sites} sites ok
    </div>
  );
}

export function AvisoEstacaoCotacao({ colaborador }: { colaborador: { id: string; nivel: number; setor: string } | null }) {
  const [situacao, setSituacao] = useState<SituacaoDaEstacao>(PARADA);
  const [ocupado, setOcupado] = useState(false);
  const estacaoRef = useRef<Estacao | null>(null);
  const id = colaborador?.id;
  const nivel = colaborador?.nivel;
  const setor = colaborador?.setor;

  useEffect(() => {
    if (!supabase || !id || nivel == null || !setor) return;
    const estacao = criarEstacao({
      colaborador: { nivel, setor },
      extensao: extensaoPelaJanela(window),
      banco: bancoPeloSupabase(supabase),
      manterAcordado: manterAcordadoPeloNavegador,
      aoMudar: () => {
        const s = estacao.situacao();
        // Deu sinal com site aberto: este é o PC da estação
        if (s.ativa && !s.problema && atendeAFila(s.sites)) marcarEstePcComoEstacao();
        setSituacao(s);
      },
    });
    estacaoRef.current = estacao;
    void estacao.iniciar();
    // A NOVA TENTATIVA SOZINHA, só no PC que já foi a estação: o Chrome
    // recém-aberto, a extensão acordando, a rede voltando
    const relogio = setInterval(() => {
      const s = estacao.situacao();
      if (!s.ativa && !s.precisaRecarregar && estePcJaFoiEstacao()) void estacao.iniciar();
    }, INTERVALO_NOVA_TENTATIVA_MS);
    return () => {
      clearInterval(relogio);
      estacao.parar();
      estacaoRef.current = null;
      setSituacao(PARADA);
    };
  }, [id, nivel, setor]);

  const reativar = async () => {
    const estacao = estacaoRef.current;
    if (!estacao) return;
    setOcupado(true);
    try {
      // Não voltou (a extensão foi recarregada, o login venceu): a página nova resolve
      if (!(await estacao.reativar())) window.location.reload();
    } finally {
      setOcupado(false);
    }
  };

  const conferir = async () => {
    setOcupado(true);
    try {
      await estacaoRef.current?.darSinal().catch(() => {});
    } finally {
      setOcupado(false);
    }
  };

  return (
    <FaixaDaEstacaoNaTela
      faixa={faixaDaEstacao(situacao, estePcJaFoiEstacao())}
      ocupado={ocupado}
      onReativar={() => void reativar()}
      onConferir={() => void conferir()}
    />
  );
}
