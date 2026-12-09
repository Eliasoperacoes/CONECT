/**
 * ATUALIZAR AS MARGENS PELA TABELA DE MARKUPS DE COMPRAS (Elias, 09/12/2026).
 *
 * Toda semana: escolher o .xlsx, ver marca por marca o fator de antes e o
 * novo, e gravar. A conta mora em tabelaDeMarkups.ts; a gravação, no banco
 * (atualizar_margens_pela_planilha), tudo ou nada. A planilha vence o
 * ajuste feito na tela, e a prévia mostra quais eram antes de gravar.
 */
import React, { useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, ArrowRight } from 'lucide-react';
import {
  abasDoArquivo,
  lerTabelaDeMarkups,
  previaDaTabela,
  resumoDaPrevia,
  type PreviaDaTabela,
  type FatorDaPlanilha,
} from '../../servicos/tabelaDeMarkups';
import { mostrarFator, MARCA_PADRAO, type FatorDaMarca, type Apelido, type AtualizacaoDeMargens } from '../../servicos/margens';
import { CartaoNumero, CartaoLista, FiltroSegmentado, classeDoBotao } from '../PadraoWeb';

const quando = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

/** +0,06 / −0,07, com o sinal de verdade */
const diferenca = (f: FatorDaPlanilha) => {
  if (f.antes === null) return '';
  const d = Math.round((f.depois - f.antes) * 100) / 100;
  if (d === 0) return '';
  return `${d > 0 ? '+' : '−'}${mostrarFator(Math.abs(d))}`;
};

const LinhaDaPrevia: React.FC<{ f: FatorDaPlanilha }> = ({ f }) => {
  const d = f.antes === null ? 0 : f.depois - f.antes;
  const nomeDaLista = `${f.marca}${f.variante ? ` · ${f.variante}` : ''}`;
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--c-borda)] px-4 py-2 last:border-0">
      <span className="min-w-0">
        <span className="block truncate text-xs font-bold text-[var(--c-texto)]">{nomeDaLista}</span>
        <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
          {f.daPlanilha !== f.marca && <>planilha: {f.daPlanilha} · </>}
          {f.pecas} {f.pecas === 1 ? 'peça' : 'peças'}
          {f.ajustadoNaTela && f.antes !== f.depois && (
            <b className="text-[var(--c-atencao)]"> · ajustado na tela — a planilha sobrescreve</b>
          )}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
        {f.antes === null ? (
          <span className="rounded-md bg-[var(--c-superficie-2)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--c-acento)]">nova</span>
        ) : (
          <span className="text-[var(--c-texto-3)]">{mostrarFator(f.antes)}</span>
        )}
        <ArrowRight className="h-3 w-3 text-[var(--c-texto-3)]" />
        <b className="w-9 text-right text-[var(--c-texto)]">{mostrarFator(f.depois)}</b>
        <span
          className={`w-11 text-right text-[11px] font-bold ${
            d > 0 ? 'text-[var(--c-ok)]' : d < 0 ? 'text-[var(--c-erro)]' : 'text-[var(--c-texto-3)]'
          }`}
        >
          {diferenca(f) || (f.antes !== null ? '=' : '')}
        </span>
      </span>
    </div>
  );
};

export const AtualizarMargensPelaPlanilha: React.FC<{
  fatores: FatorDaMarca[];
  apelidos: Apelido[];
  ultima: AtualizacaoDeMargens | null;
  aoGravar: (planilha: string, fatores: { marca: string; variante: string; fator: number }[]) => Promise<{
    gravados: number;
    mudaram: number;
    novos: number;
  }>;
}> = ({ fatores, apelidos, ultima, aoGravar }) => {
  const entrada = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState('');
  const [previa, setPrevia] = useState<PreviaDaTabela | null>(null);
  const [filtro, setFiltro] = useState<'mudam' | 'todas'>('mudam');
  const [estado, setEstado] = useState<'' | 'lendo' | 'gravando'>('');
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState('');

  const resumo = useMemo(() => (previa ? resumoDaPrevia(previa) : null), [previa]);
  // O padrão tem linha própria; a lista e os contadores das abas são só das marcas
  const daLista = useMemo(() => (previa ? previa.fatores.filter((f) => f.marca !== MARCA_PADRAO) : []), [previa]);
  const mudam = useMemo(() => daLista.filter((f) => f.antes !== f.depois), [daLista]);
  const linhas = useMemo(() => {
    const escolhidas = filtro === 'mudam' ? mudam : daLista;
    // A maior mudança primeiro: é o que Compras quer conferir
    const peso = (f: FatorDaPlanilha) => (f.antes === null ? 9 : Math.abs(f.depois - f.antes));
    return [...escolhidas].sort((a, b) => peso(b) - peso(a) || a.marca.localeCompare(b.marca));
  }, [daLista, mudam, filtro]);
  const padrao = previa?.fatores.find((f) => f.marca === MARCA_PADRAO);

  const abrir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const escolhido = e.target.files?.[0];
    e.target.value = '';
    if (!escolhido) return;
    setErro('');
    setFeito('');
    setPrevia(null);
    setEstado('lendo');
    try {
      const tabela = lerTabelaDeMarkups(await abasDoArquivo(await escolhido.arrayBuffer()));
      setArquivo(escolhido.name);
      setPrevia(previaDaTabela(tabela, fatores, apelidos));
      setFiltro('mudam');
    } catch (falha) {
      setErro((falha as Error).message);
    } finally {
      setEstado('');
    }
  };

  const gravar = async () => {
    if (!previa) return;
    setEstado('gravando');
    setErro('');
    try {
      const r = await aoGravar(
        arquivo,
        previa.fatores.map((f) => ({ marca: f.marca, variante: f.variante, fator: f.depois }))
      );
      setFeito(
        `Gravado: ${r.gravados} fatores da ${arquivo} — ${r.mudaram} mudaram${r.novos ? `, ${r.novos} marcas novas` : ''}. A cotação já usa os novos.`
      );
      setPrevia(null);
    } catch (falha) {
      setErro(`Nada foi gravado: ${(falha as Error).message}`);
    } finally {
      setEstado('');
    }
  };

  return (
    <CartaoLista
      barra={
        <>
          <span className="flex min-w-0 items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--c-acento)]" />
            <span className="min-w-0">
              <span className="block text-xs font-bold text-[var(--c-texto)]">Tabela de Markups de Compras</span>
              <span className="block truncate text-[10px] text-[var(--c-texto-3)]">
                {ultima
                  ? `Última atualização ${quando(ultima.quando)}${ultima.por_nome ? ` por ${ultima.por_nome}` : ''} · ${ultima.planilha}`
                  : 'Ainda não foi atualizada por aqui. A última carga, a planilha de 17/11, entrou pelo SQL.'}
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2">
            <input ref={entrada} type="file" accept=".xlsx" className="hidden" onChange={abrir} aria-label="Planilha de markups" />
            <button
              type="button"
              className={previa ? classeDoBotao.secundario : classeDoBotao.principal}
              disabled={estado !== ''}
              onClick={() => entrada.current?.click()}
            >
              {estado === 'lendo' ? 'Lendo…' : previa ? 'Escolher outra' : 'Atualizar pela planilha'}
            </button>
          </span>
        </>
      }
    >
      {erro && <p className="px-4 py-3 text-xs text-[var(--c-erro)]">{erro}</p>}
      {feito && <p className="px-4 py-3 text-xs font-bold text-[var(--c-ok)]">{feito}</p>}

      {!previa && !erro && !feito && (
        <p className="px-4 py-3 text-xs leading-5 text-[var(--c-texto-3)]">
          Escolha a planilha da semana (.xlsx, com as abas Markups e Marca nova). Antes de gravar, a tela mostra marca por marca o
          fator de hoje e o novo. O fator de cada marca é a média das faixas dela, cada subgrupo pesando as peças dele; lubrificantes
          ficam com o fator de sempre. A planilha substitui o que foi ajustado à mão.
        </p>
      )}

      {previa && resumo && (
        <div className="flex flex-col gap-4 px-4 py-4">
          <p className="text-xs text-[var(--c-texto-2)]">
            Prévia de <b className="text-[var(--c-texto)]">{arquivo}</b> — nada foi gravado ainda.
          </p>
          <div className="grid gap-3 sm:grid-cols-4">
            <CartaoNumero rotulo="Sobem" valor={resumo.sobem} tom={resumo.sobem ? 'ok' : 'neutro'} detalhe="fator maior, venda maior" />
            <CartaoNumero rotulo="Descem" valor={resumo.descem} tom={resumo.descem ? 'erro' : 'neutro'} detalhe="fator menor, venda menor" />
            <CartaoNumero rotulo="Iguais" valor={resumo.iguais} detalhe="continuam como estão" />
            <CartaoNumero
              rotulo={resumo.ajustadasNaTela ? 'Ajustes da tela' : 'Marcas novas'}
              valor={resumo.ajustadasNaTela || resumo.novas}
              tom={resumo.ajustadasNaTela ? 'atencao' : 'neutro'}
              detalhe={resumo.ajustadasNaTela ? 'a planilha sobrescreve' : 'entram na lista'}
            />
          </div>

          {padrao && (
            <p className="text-xs text-[var(--c-texto-2)]">
              Fator padrão (marca sem cadastro):{' '}
              <b className="tabular-nums text-[var(--c-texto)]">
                {padrao.antes === null ? '—' : mostrarFator(padrao.antes)} → {mostrarFator(padrao.depois)}
              </b>
            </p>
          )}

          {previa.avisos.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-xl bg-[var(--c-superficie-2)] p-3 text-[11px] text-[var(--c-texto-2)]">
              {previa.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
              <li className="text-[var(--c-texto-3)]">
                {previa.ficam.length} fatores da lista não estão na planilha e ficam como estão.
              </li>
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <FiltroSegmentado
              opcoes={[
                { id: 'mudam', rotulo: 'Mudam', contador: mudam.length },
                { id: 'todas', rotulo: 'Todas', contador: daLista.length },
              ]}
              ativo={filtro}
              aoEscolher={setFiltro}
            />
            <span className="flex items-center gap-2">
              <button type="button" className={classeDoBotao.secundario} disabled={estado !== ''} onClick={() => setPrevia(null)}>
                Cancelar
              </button>
              <button type="button" className={classeDoBotao.principal} disabled={estado !== ''} onClick={gravar}>
                {estado === 'gravando' ? 'Gravando…' : `Gravar ${previa.fatores.length} fatores`}
              </button>
            </span>
          </div>

          <div className="max-h-[28rem] overflow-y-auto rounded-xl border border-[var(--c-borda)]">
            {linhas.length === 0 ? (
              <p className="px-4 py-3 text-xs text-[var(--c-texto-3)]">Nenhum fator muda com esta planilha.</p>
            ) : (
              linhas.map((f) => <LinhaDaPrevia key={`${f.marca}|${f.variante}`} f={f} />)
            )}
          </div>
        </div>
      )}
    </CartaoLista>
  );
};
