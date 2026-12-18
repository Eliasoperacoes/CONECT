/**
 * CONFERÊNCIA DE CARTÕES · O RELATÓRIO DA CONFERÊNCIA CONCLUÍDA — os botões
 * Imprimir e Baixar .xlsx (na aba Extratos e na aba Fechadas) e a lista
 * enxuta das concluídas: o nome e a data; aberta, quem concluiu e os
 * botões (Elias, 17/12/2026). O relatório só desce do banco ao imprimir.
 */
import React, { useState } from 'react';
import { ChevronDown, ChevronRight, ClipboardCheck, Download, Printer } from 'lucide-react';
import {
  baixarRelatorioXlsx,
  htmlDoRelatorio,
  nomeDaConferencia,
  type ConferenciaNaLista,
  type ServicoDeConferencias,
} from '../servicos/conferenciasConcluidas';
import { imprimirDocumento } from '../servicos/visorDeDocumento';
import { classeDoBotao } from './PadraoWeb';

const baixo = (classe: string) => classe.replace('h-10', 'h-8');
const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
const dia = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Imprimir e Baixar .xlsx de uma conferência concluída. */
export const BotoesDoRelatorio: React.FC<{
  id: number;
  servico: Pick<ServicoDeConferencias, 'obter'>;
  aoErro: (mensagem: string) => void;
}> = ({ id, servico, aoErro }) => {
  const [fazendo, setFazendo] = useState<'' | 'imprimindo' | 'baixando'>('');
  const fazer = async (qual: typeof fazendo, acao: () => Promise<void>) => {
    setFazendo(qual);
    try {
      await acao();
    } catch (falha) {
      aoErro(`O relatório não abriu: ${(falha as Error).message}`);
    } finally {
      setFazendo('');
    }
  };
  return (
    <span className="flex gap-2">
      <button
        type="button"
        disabled={fazendo !== ''}
        onClick={() =>
          fazer('imprimindo', async () => {
            if (!imprimirDocumento(htmlDoRelatorio(await servico.obter(id)))) aoErro('Permita as janelas pop-up para imprimir o relatório.');
          })
        }
        className={baixo(classeDoBotao.secundario)}
      >
        <Printer className="h-3.5 w-3.5" /> {fazendo === 'imprimindo' ? 'Abrindo…' : 'Imprimir'}
      </button>
      <button
        type="button"
        disabled={fazendo !== ''}
        onClick={() => fazer('baixando', async () => baixarRelatorioXlsx(await servico.obter(id)))}
        className={baixo(classeDoBotao.secundario)}
      >
        <Download className="h-3.5 w-3.5" /> {fazendo === 'baixando' ? 'Gerando…' : 'Baixar .xlsx'}
      </button>
    </span>
  );
};

/** As conferências concluídas, uma linha cada: o nome e a data. Tocar abre quem concluiu e os botões. */
export const ConferenciasConcluidas: React.FC<{
  conferencias: ConferenciaNaLista[];
  servico: Pick<ServicoDeConferencias, 'obter'>;
  aoErro: (mensagem: string) => void;
}> = ({ conferencias, servico, aoErro }) => {
  const [aberta, setAberta] = useState<number | null>(null);
  if (conferencias.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-[var(--s-1)]">
      <h3 className="flex items-center gap-2 border-b border-[var(--c-borda)] bg-[var(--c-superficie-2)] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-[var(--c-texto-3)]">
        <ClipboardCheck className="h-3.5 w-3.5" /> Conferências concluídas
        <span className="tabular-nums opacity-70">{conferencias.length}</span>
      </h3>
      <ul>
        {conferencias.map((c) => {
          const estaAberta = aberta === c.id;
          return (
            <li key={c.id} className="border-b border-[var(--c-borda)] last:border-0">
              <button
                type="button"
                onClick={() => setAberta(estaAberta ? null : c.id)}
                aria-expanded={estaAberta}
                className="flex w-full items-center gap-2 px-4 py-2.5 text-left hover:bg-[var(--c-superficie-2)]"
              >
                {estaAberta ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--c-texto-3)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--c-texto-3)]" />
                )}
                <span className="min-w-0 flex-1 text-xs font-bold text-[var(--c-texto)]">{nomeDaConferencia(c)}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-[var(--c-texto-3)]">{dia(c.concluidaEm)}</span>
              </button>
              {estaAberta && (
                <div className="flex flex-wrap items-center gap-2 px-4 pb-3 pl-10">
                  <span className="mr-auto min-w-0 text-[11px] text-[var(--c-texto-2)]">
                    Concluída por {c.concluidaPorNome ?? 'alguém'}, {quando(c.concluidaEm)} · {c.arquivo}
                  </span>
                  <BotoesDoRelatorio id={c.id} servico={servico} aoErro={aoErro} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
