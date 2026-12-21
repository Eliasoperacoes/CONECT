/**
 * Quadro da escala do mês — CONECTA / Malachias Autopeças
 *
 * A escala de Pirassununga e Porto Ferreira, como o sistema usa para o
 * ponto: uma linha por pessoa, uma coluna por dia (segunda a sábado). A
 * pergunta do gestor é "quem está na loja no dia 16" e "quem faz o sábado",
 * e uma grade responde as duas sem abrir nada.
 *
 * SÓ LEITURA, por enquanto (etapa 1). A escala vem da planilha do RH; montar
 * na tela é a etapa 2. O que cada dia é NÃO se calcula aqui: vem pronto de
 * `montarEscalaDoMes`, a mesma leitura da apuração.
 *
 * O dia comum de trabalho fica quase em branco de propósito: num mês de 26
 * dias e 30 pessoas, o que importa é a exceção — o sábado, a folga, o dia de
 * 9h. Pintar tudo esconderia justamente isso.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Search, AlertTriangle } from 'lucide-react';
import type { Loja } from '../tipos';
import { formatarDataBR } from '../servicos/ponto';
import { diaDaSemana, minutosDoHorario } from '../servicos/escala';
import {
  trabalhaNoDia,
  textoDoHorario,
  chaveDoRascunho,
  ROTULO_DA_MARCA,
  type EscalaDoMes,
  type MarcaDoDia,
  type PessoaDoMes,
  type DiaDaPessoaNaEscala,
} from '../servicos/escalaDoMes';

/**
 * A EDIÇÃO (etapa 2). Sem ela, o quadro só mostra. Com ela, o dia que aceita
 * alteração vira botão e o nome abre a ficha da pessoa na escala. Quem pode
 * e que dia aceita vêm de fora (`edicaoDaEscala.ts`); o banco confere de novo.
 */
export interface EdicaoNoQuadro {
  podeEditar: (p: PessoaDoMes) => boolean;
  diaAceita: (colaboradorId: string, dia: string) => boolean;
  aoTocarDia: (p: PessoaDoMes, d: DiaDaPessoaNaEscala) => void;
  aoTocarPessoa: (p: PessoaDoMes) => void;
  /** Botões do topo: gerar o mês, incluir pessoa, selecionar vários. */
  acoes?: React.ReactNode;
  /**
   * VÁRIOS DIAS DE UMA VEZ (Elias, 21/12/2026: "se o escalante tiver que
   * clicar de um em um seria um trabalho muito demorado"). Arrastar sobre os
   * dias, Ctrl/Shift + clique, ou o modo de seleção (o do celular) juntam os
   * dias aqui; a barra da tela aplica o mesmo código a todos.
   */
  selecionados: Set<string>;
  /** No modo de seleção, tocar marca o dia (e o nome e o dia do cabeçalho marcam a linha e a coluna). */
  modoSelecao: boolean;
  aoSelecionar: (chaves: string[], como: 'somar' | 'alternar') => void;
}

interface Arraste {
  l0: number;
  c0: number;
  l1: number;
  c1: number;
}

interface Props {
  escala: EscalaDoMes;
  /** O mês, com as setas — mora no topo do quadro. */
  navegacaoDoMes: React.ReactNode;
  edicao?: EdicaoNoQuadro;
}

const NOME_DO_DIA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** A cor de cada marca na célula e na legenda. A sigla e o nome vêm de `ROTULO_DA_MARCA`. */
const COR_DA_MARCA: Record<MarcaDoDia, string> = {
  trabalha: 'bg-[var(--c-superficie-2)]',
  trabalha_9h: 'bg-[var(--c-acento-suave)] text-[var(--c-acento)]',
  sabado: 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)]',
  folga: 'bg-amber-500/15 text-amber-700',
  folga_banco: 'bg-red-500/10 text-red-600 ring-1 ring-inset ring-red-500/40',
  meio_periodo: 'bg-sky-500/15 text-sky-700',
  ferias: 'bg-teal-500/15 text-teal-700',
  falta: 'bg-red-500/15 text-red-700',
  feriado: 'bg-[var(--c-canvas)] text-[var(--c-texto-3)]',
  nao_se_aplica: 'bg-[var(--c-canvas)] text-[var(--c-texto-3)]',
  sem_planilha: 'border border-dashed border-[var(--c-borda-forte)] text-[var(--c-texto-3)]',
  fora_da_escala: 'text-[var(--c-texto-3)]',
};

/** A ordem da legenda: do mais comum ao mais raro. */
const ORDEM_DA_LEGENDA: MarcaDoDia[] = ['trabalha', 'trabalha_9h', 'sabado', 'folga', 'folga_banco', 'meio_periodo', 'ferias', 'feriado', 'sem_planilha'];

const horas = (min: number): string => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

/** O que aparece ao parar o mouse na célula: o dia, a marca e o horário. */
const dicaDoDia = (p: PessoaDoMes, d: DiaDaPessoaNaEscala): string => {
  const cabeca = `${p.colaborador.nome} · ${NOME_DO_DIA[diaDaSemana(d.dia)]} ${formatarDataBR(d.dia)}`;
  const marca = ROTULO_DA_MARCA[d.marca].nome;
  return d.horario ? `${cabeca}\n${marca}: ${textoDoHorario(d.horario)} (${horas(minutosDoHorario(d.horario))})` : `${cabeca}\n${marca}`;
};

export const QuadroDaEscala: React.FC<Props> = ({ escala, navegacaoDoMes, edicao }) => {
  const [busca, setBusca] = useState('');
  const [loja, setLoja] = useState<Loja | 'todas'>('todas');

  const pessoas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return escala.pessoas.filter(
      (p) => (loja === 'todas' || p.colaborador.loja === loja) && (!termo || p.colaborador.nome.toLowerCase().includes(termo))
    );
  }, [escala.pessoas, busca, loja]);

  /** Os grupos da grade: loja e regime, cada um com o seu título. */
  const grupos = useMemo(() => {
    const mapa = new Map<string, { titulo: string; pessoas: PessoaDoMes[] }>();
    for (const p of pessoas) {
      const chave = `${p.colaborador.loja}|${p.fazRodizio}`;
      const titulo = `${p.colaborador.loja} · ${p.fazRodizio ? 'Rodízio de sábado' : 'Segunda a sexta'}`;
      if (!mapa.has(chave)) mapa.set(chave, { titulo, pessoas: [] });
      mapa.get(chave)!.pessoas.push(p);
    }
    return [...mapa.values()];
  }, [pessoas]);

  /** A contagem do rodapé segue o filtro: é a loja que o gestor está olhando. */
  const trabalham = useMemo(() => {
    const conta: Record<string, number> = {};
    for (const dia of escala.dias) conta[dia] = 0;
    for (const p of pessoas) for (const d of p.dias) if (trabalhaNoDia(d.marca)) conta[d.dia]++;
    return conta;
  }, [pessoas, escala.dias]);

  const ehSabado = (dia: string) => diaDaSemana(dia) === 6;

  // ---------------------------------------------------------------
  // A SELEÇÃO DE VÁRIOS DIAS
  // ---------------------------------------------------------------
  /** As pessoas na ordem em que aparecem: é nela que o arraste conta as linhas. */
  const linhas = useMemo(() => grupos.flatMap((g) => g.pessoas), [grupos]);
  const [arraste, setArraste] = useState<Arraste | null>(null);
  // Soltar o botão fora da grade encerra o arraste
  useEffect(() => {
    if (!arraste) return;
    const fim = () => setArraste(null);
    window.addEventListener('pointerup', fim);
    return () => window.removeEventListener('pointerup', fim);
  }, [arraste !== null]);

  const editavelEm = (l: number, c: number): boolean =>
    !!edicao && edicao.podeEditar(linhas[l]) && edicao.diaAceita(linhas[l].colaborador.id, escala.dias[c]);
  const chaveEm = (l: number, c: number) => chaveDoRascunho(linhas[l].colaborador.id, escala.dias[c]);
  /** Os dias que aceitam alteração dentro do retângulo arrastado. */
  const noRetangulo = (a: Arraste): string[] => {
    const chaves: string[] = [];
    for (let l = Math.min(a.l0, a.l1); l <= Math.max(a.l0, a.l1); l++)
      for (let c = Math.min(a.c0, a.c1); c <= Math.max(a.c0, a.c1); c++) if (editavelEm(l, c)) chaves.push(chaveEm(l, c));
    return chaves;
  };
  const dentroDoArraste = (l: number, c: number): boolean =>
    !!arraste &&
    l >= Math.min(arraste.l0, arraste.l1) &&
    l <= Math.max(arraste.l0, arraste.l1) &&
    c >= Math.min(arraste.c0, arraste.c1) &&
    c <= Math.max(arraste.c0, arraste.c1);

  /** Coluna ou linha inteira: se tudo já está marcado, desmarca; senão, soma o que falta. */
  const marcarTodos = (chaves: string[]) => {
    if (!edicao || !chaves.length) return;
    const todos = chaves.every((k) => edicao.selecionados.has(k));
    edicao.aoSelecionar(todos ? chaves : chaves.filter((k) => !edicao.selecionados.has(k)), todos ? 'alternar' : 'somar');
  };
  const daColuna = (c: number) => linhas.map((_, l) => l).filter((l) => editavelEm(l, c)).map((l) => chaveEm(l, c));
  const daLinha = (l: number) => escala.dias.map((_, c) => c).filter((c) => editavelEm(l, c)).map((c) => chaveEm(l, c));

  /** Um toque só: no modo de seleção (ou com algo já marcado, ou Ctrl/Shift), marca; senão, abre o menu do dia. */
  const toqueNoDia = (l: number, c: number, comTecla: boolean) => {
    if (!edicao) return;
    if (edicao.modoSelecao || edicao.selecionados.size > 0 || comTecla) edicao.aoSelecionar([chaveEm(l, c)], 'alternar');
    else edicao.aoTocarDia(linhas[l], linhas[l].dias[c]);
  };

  return (
    <div className="rounded-2xl border border-[var(--c-borda)] bg-[var(--c-superficie)] shadow-[var(--s-1)] overflow-hidden">
      {/* Topo: o mês, a busca e a loja */}
      <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 border-b border-[var(--c-borda)]">
        <div className="flex-shrink-0">{navegacaoDoMes}</div>

        {escala.lojas.length > 1 && (
          <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)]">
            {(['todas', ...escala.lojas] as Array<Loja | 'todas'>).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLoja(l)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                  loja === l ? 'bg-[var(--c-superficie)] text-[var(--c-texto)] shadow-[var(--s-1)]' : 'text-[var(--c-texto-3)] hover:text-[var(--c-texto)]'
                }`}
              >
                {l === 'todas' ? 'Todas' : l}
              </button>
            ))}
          </div>
        )}

        {edicao?.acoes && <div className="flex items-center gap-1.5">{edicao.acoes}</div>}

        <div className="relative ml-auto w-full sm:w-56">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--c-texto-3)]" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar pessoa"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-xs text-[var(--c-texto)]"
          />
        </div>
      </div>

      {/* Legenda: o que cada sigla quer dizer */}
      <div className="px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[var(--c-borda)]">
        {ORDEM_DA_LEGENDA.filter((m) => m !== 'sem_planilha' || escala.faltaPlanilha).map((m) => (
          <span key={m} className="flex items-center gap-1.5 text-[11px] text-[var(--c-texto-2)]">
            <span className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold ${COR_DA_MARCA[m]}`}>
              {ROTULO_DA_MARCA[m].sigla}
            </span>
            {ROTULO_DA_MARCA[m].nome}
          </span>
        ))}
      </div>

      {escala.faltaPlanilha && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-[var(--c-texto)]">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-px" />
          <span>
            A planilha do rodízio deste mês ainda não foi importada. Os dias marcados com <strong>?</strong> ainda não têm escala: o
            ponto deles segue o turno da ficha até a importação.
          </span>
        </div>
      )}

      {pessoas.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-[var(--c-texto-3)]">
          {escala.pessoas.length === 0
            ? 'Ninguém da sua equipe está numa loja com rodízio de sábado. Quem trabalha de segunda a sexta não tem escala para montar.'
            : 'Ninguém com esse nome na escala.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th className="sticky left-0 z-20 bg-[var(--c-superficie)] text-left px-3 py-2 min-w-[118px] sm:min-w-[190px] border-b border-[var(--c-borda)] text-[11px] font-bold text-[var(--c-texto-3)]">
                  Pessoa
                </th>
                {escala.dias.map((dia, c) => (
                  <th
                    key={dia}
                    className={`px-0.5 py-1.5 border-b border-[var(--c-borda)] text-center font-bold min-w-[30px] ${
                      ehSabado(dia) ? 'bg-[var(--c-acento-suave)] text-[var(--c-acento)]' : 'text-[var(--c-texto-2)]'
                    }`}
                  >
                    {edicao?.modoSelecao ? (
                      <button
                        type="button"
                        onClick={() => marcarTodos(daColuna(c))}
                        title="Marca o dia de todos"
                        className="w-full rounded-md hover:bg-[var(--c-acento-suave)] hover:text-[var(--c-acento)]"
                      >
                        <span className="block text-[9px] font-semibold opacity-70">{NOME_DO_DIA[diaDaSemana(dia)]}</span>
                        <span className="block text-[11px] tabular-nums underline decoration-dotted underline-offset-2">{Number(dia.slice(8))}</span>
                      </button>
                    ) : (
                      <>
                        <span className="block text-[9px] font-semibold opacity-70">{NOME_DO_DIA[diaDaSemana(dia)]}</span>
                        <span className="block text-[11px] tabular-nums">{Number(dia.slice(8))}</span>
                      </>
                    )}
                  </th>
                ))}
                <th className="px-2 py-1.5 border-b border-[var(--c-borda)] text-center text-[10px] font-bold text-[var(--c-texto-3)]" title="Sábados trabalhados no mês">
                  Sáb.
                </th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <React.Fragment key={g.titulo}>
                  <tr>
                    <td
                      colSpan={escala.dias.length + 2}
                      className="bg-[var(--c-canvas)] px-3 py-1.5 text-[11px] font-bold text-[var(--c-texto-2)] border-b border-[var(--c-borda)]"
                    >
                      {/* A célula ocupa a linha inteira; quem fica parado ao rolar de lado é o texto */}
                      <span className="sticky left-3">
                        {g.titulo} <span className="font-normal text-[var(--c-texto-3)]">· {g.pessoas.length}</span>
                      </span>
                    </td>
                  </tr>
                  {g.pessoas.map((p) => {
                    const l = linhas.indexOf(p);
                    return (
                    <tr key={p.colaborador.id} className="group">
                      <td className="sticky left-0 z-10 bg-[var(--c-superficie)] group-hover:bg-[var(--c-superficie-2)] px-3 py-1 border-b border-[var(--c-borda)]">
                        {edicao?.podeEditar(p) ? (
                          <button
                            type="button"
                            onClick={() => (edicao.modoSelecao ? marcarTodos(daLinha(l)) : edicao.aoTocarPessoa(p))}
                            className="block text-left text-[12px] font-semibold text-[var(--c-texto)] truncate max-w-[110px] sm:max-w-[220px] hover:text-[var(--c-acento)] hover:underline underline-offset-2"
                            title={edicao.modoSelecao ? `Marca o mês de ${p.colaborador.nome}` : `${p.colaborador.nome} · horário, rodízio e saída da escala`}
                          >
                            {p.colaborador.nome}
                          </button>
                        ) : (
                          <span className="block text-[12px] font-semibold text-[var(--c-texto)] truncate max-w-[110px] sm:max-w-[220px]" title={p.colaborador.nome}>
                            {p.colaborador.nome}
                          </span>
                        )}
                        {/* No celular o horário sai da coluna fixa: ela comeria metade da tela. Ele segue na dica de cada dia. */}
                        <span className="hidden sm:block text-[10px] text-[var(--c-texto-3)] tabular-nums">{textoDoHorario(p.horario)}</span>
                      </td>
                      {p.dias.map((d, c) => {
                        const editavel = !!edicao && edicao.podeEditar(p) && edicao.diaAceita(p.colaborador.id, d.dia);
                        const marcado = editavel && (edicao!.selecionados.has(chaveDoRascunho(p.colaborador.id, d.dia)) || dentroDoArraste(l, c));
                        // O que está no rascunho, ainda não salvo, aparece contornado; o selecionado, com o anel cheio
                        const classe = `mx-auto w-[26px] h-[26px] rounded-md flex items-center justify-center text-[10px] font-bold ${COR_DA_MARCA[d.marca]} ${
                          marcado
                            ? 'ring-2 ring-[var(--c-acento)] ring-offset-1 ring-offset-[var(--c-superficie)] brightness-110'
                            : d.alterado
                              ? 'outline outline-2 outline-dashed outline-offset-1 outline-[var(--c-acento)]'
                              : ''
                        }`;
                        return (
                          <td
                            key={d.dia}
                            className={`p-0.5 border-b border-[var(--c-borda)] ${ehSabado(d.dia) ? 'bg-[var(--c-acento-suave)]/40' : ''}`}
                          >
                            {editavel ? (
                              <button
                                type="button"
                                title={dicaDoDia(p, d)}
                                aria-label={dicaDoDia(p, d).replace('\n', ' · ')}
                                aria-pressed={marcado}
                                onPointerDown={(e) => {
                                  // Arrastar é do mouse; no toque, o dedo rola a grade
                                  if (e.pointerType !== 'mouse' || e.button !== 0) return;
                                  e.preventDefault();
                                  setArraste({ l0: l, c0: c, l1: l, c1: c });
                                }}
                                onPointerEnter={() => arraste && setArraste({ ...arraste, l1: l, c1: c })}
                                onPointerUp={(e) => {
                                  const a = arraste;
                                  setArraste(null);
                                  if (a && (a.l0 !== l || a.c0 !== c)) edicao!.aoSelecionar(noRetangulo({ ...a, l1: l, c1: c }), 'somar');
                                  else toqueNoDia(l, c, e.shiftKey || e.ctrlKey || e.metaKey);
                                }}
                                // O teclado (Enter, espaço) não passa por pointerup
                                onClick={(e) => e.detail === 0 && toqueNoDia(l, c, e.shiftKey || e.ctrlKey)}
                                className={`${classe} cursor-pointer select-none hover:brightness-95 hover:ring-2 hover:ring-[var(--c-acento)]/50`}
                              >
                                {ROTULO_DA_MARCA[d.marca].sigla}
                              </button>
                            ) : (
                              <span title={dicaDoDia(p, d)} className={`${classe} cursor-default ${edicao ? 'opacity-70' : ''}`}>
                                {ROTULO_DA_MARCA[d.marca].sigla}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 border-b border-[var(--c-borda)] text-center text-[11px] font-bold tabular-nums text-[var(--c-texto-2)]">
                        {p.sabadosTrabalhados || '–'}
                      </td>
                    </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="sticky left-0 z-10 bg-[var(--c-superficie)] px-3 py-2 text-[11px] font-bold text-[var(--c-texto-2)]">
                  Trabalham no dia
                </td>
                {escala.dias.map((dia) => (
                  <td
                    key={dia}
                    className={`py-2 text-center text-[11px] font-bold tabular-nums ${
                      ehSabado(dia) ? 'bg-[var(--c-acento-suave)] text-[var(--c-acento)]' : 'text-[var(--c-texto-2)]'
                    }`}
                  >
                    {trabalham[dia]}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
};
