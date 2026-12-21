/**
 * Escala de folgas — CONECTA / Malachias Autopeças
 *
 * A ESCALA DO MÊS de Pirassununga e Porto Ferreira, como o ponto a usa: uma
 * linha por pessoa, uma coluna por dia. Quem tem alçada monta aqui mesmo —
 * troca o dia, muda o horário, inclui e tira da escala, gera o mês seguindo o
 * rodízio (Elias, 21/12/2026).
 *
 * O QUADRO DE SÁBADOS SAIU (Elias, 21/12/2026). Era a folga de sábado mensal,
 * arrastada para o sábado e aprovada aqui. Com a escala, o sábado de quem
 * está nela já vem dela, e quem está fora segue o turno da ficha: ninguém
 * mais pede folga de sábado. As folgas aprovadas antes continuam valendo no
 * ponto — só saiu o jeito de marcar novas.
 *
 * Continua sendo um CALENDÁRIO do mês, e não uma lista: a pergunta do gestor
 * é "quem está na loja no dia 19".
 */
import React, { useMemo, useState } from 'react';
import { CalendarDays, Printer, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Colaborador } from '../tipos';
import { servicoPonto, formatarDataBR } from '../servicos/ponto';
import { QuadroDaEscala, type EdicaoNoQuadro } from './QuadroDaEscala';
import { MenuDoDia, FichaNaEscala } from './EdicaoDaEscala';
import {
  montarEscalaDoMes,
  chaveDoRascunho,
  aplicarNoRascunho,
  type RascunhoDaEscala,
  type PessoaDoMes,
  type DiaDaPessoaNaEscala,
} from '../servicos/escalaDoMes';
import { podeEditarEscalaDe, diaAceitaAlteracao, gerarRascunhoDoMes, salvarRascunho } from '../servicos/edicaoDaEscala';
import { pessoaNaEscalaDe } from '../servicos/escalaVigente';
import type { CodigoDaEscala } from '../servicos/escala';
import { nuvem } from '../servicos/nuvem';
import { batePonto, dataDeHoje } from '../servicos/ponto';
import { Wand2, UserPlus, Save as SalvarIcone, Undo2, CheckSquare } from 'lucide-react';
import { documentoDaEscalaDoMes, linhasDaEscalaEmCsv } from '../servicos/documentoDaEscala';
import { bancoDados } from '../servicos/bancoDados';
import { imprimirDocumento } from '../servicos/visorDeDocumento';
import { useTelaEmbutida, margemDaTela, AcaoNoCabecalho } from './TelaEmbutida';
import { classeDoBotao } from './PadraoWeb';

interface Props {
  colaboradorAtual: Colaborador;
}

const NOMES_DOS_MESES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const EscalaDeFolgas: React.FC<Props> = ({ colaboradorAtual }) => {
  /** Dentro da estrutura do computador: sem o título próprio, na margem padrão. */
  const embutida = useTelaEmbutida();
  const hoje = new Date();
  const [ano, setAno] = useState(hoje.getFullYear());
  const [mes, setMes] = useState(hoje.getMonth());
  const [versao, setVersao] = useState(0);
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null);

  const mostrar = (texto: string, erro = false) => {
    setAviso({ texto, erro });
    setTimeout(() => setAviso(null), 5000);
  };

  /**
   * A equipe é a mesma da alçada: quem o gestor aprova é quem ele escala.
   * Montar a escala com gente que ele não aprova seria planejar a folga de
   * quem responde a outro.
   *
   * E ELE MESMO ENTRA NA LISTA.
   *
   * Antes havia um `filter` tirando o próprio da relação — escrito quando
   * ninguém decidia sobre a própria jornada. Essa regra mudou: quem
   * responde por alguém aprova as próprias horas, e por isso também lança
   * as próprias férias. A líder abria a escala e via só a subordinada,
   * sem ter por onde marcar as dela.
   *
   * `podeDecidirSobre` é quem responde isso, igual à relação semanal e à
   * fila de aprovação. Quem não responde por ninguém continua fora da
   * própria lista, e depende de quem responde por ele.
   */
  const equipe = useMemo(
    () =>
      servicoPonto
        .obterColaboradoresVisiveis()
        .filter((c) => servicoPonto.podeDecidirSobre(c))
        .sort((a, b) => a.nome.localeCompare(b.nome)),
    [colaboradorAtual.id]
  );

  /**
   * O RASCUNHO DA ESCALA (etapa 2): o que foi mexido e ainda não foi salvo.
   * Montar o mês é tentativa — põe a Ana no sábado, vê a loja, tira —, e
   * gravar cada toque encheria o registro de alterações desfeitas no segundo
   * seguinte. Grava-se de uma vez.
   */
  const [rascunho, setRascunho] = useState<RascunhoDaEscala>(new Map());
  const [diaAberto, setDiaAberto] = useState<{ pessoa: PessoaDoMes; dia: DiaDaPessoaNaEscala } | null>(null);
  const [fichaAberta, setFichaAberta] = useState<PessoaDoMes | 'incluir' | null>(null);
  const [salvandoRascunho, setSalvandoRascunho] = useState(false);

  /**
   * VÁRIOS DIAS DE UMA VEZ (Elias, 21/12/2026). A grade junta os dias aqui —
   * arrastando, com Ctrl/Shift ou no modo de seleção —, e a barra aplica o
   * mesmo código a todos, no rascunho.
   */
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [modoSelecao, setModoSelecao] = useState(false);
  const selecionar = (chaves: string[], como: 'somar' | 'alternar') =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      for (const k of chaves) {
        if (como === 'somar' || !novo.has(k)) novo.add(k);
        else novo.delete(k);
      }
      return novo;
    });
  const limparSelecao = () => {
    setSelecionados(new Set());
    setModoSelecao(false);
  };

  /** A escala do mês, com o rascunho por cima: quem está nela, numa loja com rodízio de sábado. */
  const escalaDoMes = useMemo(() => {
    void versao;
    return montarEscalaDoMes(equipe, ano, mes, undefined, rascunho);
  }, [equipe, ano, mes, versao, rascunho]);

  const hojeNaEscala = dataDeHoje();
  /** Quem pode entrar na escala: bate ponto, está fora dela hoje e é de uma loja do rodízio que esta pessoa altera. */
  const candidatos = useMemo(
    () =>
      equipe.filter(
        (c) => c.ativo !== false && batePonto(c) && !pessoaNaEscalaDe(c.id, hojeNaEscala) && escalaDoMes.lojas.includes(c.loja) && podeEditarEscalaDe(c)
      ),
    [equipe, escalaDoMes.lojas, hojeNaEscala, versao]
  );
  const editaAlguem = escalaDoMes.pessoas.some((p) => podeEditarEscalaDe(p.colaborador));
  /** Há dia do rodízio sem escala neste mês, de hoje em diante: o mês ainda não foi montado. */
  const mesPorMontar = escalaDoMes.pessoas.some(
    (p) => p.fazRodizio && podeEditarEscalaDe(p.colaborador) && p.dias.some((d) => d.marca === 'sem_planilha' && d.dia >= hojeNaEscala)
  );

  const mudarDia = (pessoa: PessoaDoMes, dia: string, codigo: CodigoDaEscala | null | undefined) => {
    setRascunho((atual) => {
      const novo = new Map(atual);
      const chave = chaveDoRascunho(pessoa.colaborador.id, dia);
      if (codigo === undefined) novo.delete(chave);
      else novo.set(chave, codigo);
      return novo;
    });
    setDiaAberto(null);
  };

  /**
   * Aplica o código a todos os dias marcados. "Padrão" (nulo) só serve a quem
   * não faz rodízio: para quem faz, dia sem escala é dia sem planilha — esses
   * ficam como estão, e o aviso diz quantos.
   */
  const aplicarNaSelecao = (codigo: CodigoDaEscala | null) => {
    const rodizio = new Set(escalaDoMes.pessoas.filter((p) => p.fazRodizio).map((p) => p.colaborador.id));
    const r = aplicarNoRascunho(rascunho, selecionados, codigo, (id) => rodizio.has(id));
    setRascunho(r.rascunho);
    limparSelecao();
    mostrar(
      r.pulados
        ? `${r.aplicados} dia(s) no rascunho. ${r.pulados} de quem faz rodízio ficaram como estavam: "padrão" é só de quem trabalha de segunda a sexta.`
        : `${r.aplicados} dia(s) no rascunho. Confira e salve.`
    );
  };

  const gerarMes = () => {
    const proposto = gerarRascunhoDoMes(escalaDoMes, ano, mes);
    if (proposto.size === 0) {
      mostrar('Nada a gerar: o mês já está montado, ou não há semanas anteriores para seguir o rodízio.', true);
      return;
    }
    setRascunho((atual) => new Map([...proposto, ...atual]));
    mostrar(`Rascunho de ${NOMES_DOS_MESES[mes]} gerado: ${proposto.size} dias. Confira as turmas de cada sábado e salve.`);
  };

  const salvarEscala = async () => {
    setSalvandoRascunho(true);
    const res = await salvarRascunho(rascunho);
    setSalvandoRascunho(false);
    if (res.erro) {
      mostrar(res.erro, true);
      return;
    }
    setRascunho(new Map());
    setVersao((v) => v + 1);
    if (res.recusados.length === 0) {
      mostrar(`Escala salva: ${res.gravados} dia(s) alterado(s).`);
      return;
    }
    mostrar(
      `${res.gravados} salvo(s). Ficaram de fora: ${res.recusados
        .map((r) => `${nomeDe(r.colaboradorId)} em ${formatarDataBR(r.dia)} (${r.motivo})`)
        .join(' · ')}`,
      true
    );
  };

  const edicao: EdicaoNoQuadro | undefined =
    editaAlguem || candidatos.length > 0
      ? {
          podeEditar: (p) => podeEditarEscalaDe(p.colaborador),
          diaAceita: (id, dia) => diaAceitaAlteracao(id, dia, hojeNaEscala),
          aoTocarDia: (pessoa, dia) => setDiaAberto({ pessoa, dia }),
          aoTocarPessoa: (p) => setFichaAberta(p),
          selecionados,
          modoSelecao,
          aoSelecionar: selecionar,
          acoes: (
            <>
              {editaAlguem && (
                <button
                  type="button"
                  onClick={() => (modoSelecao ? limparSelecao() : setModoSelecao(true))}
                  aria-pressed={modoSelecao}
                  className={modoSelecao ? classeDoBotao.principal : classeDoBotao.secundario}
                  title="Marque vários dias e aplique a mesma escolha a todos. No computador, também dá para arrastar sobre os dias."
                >
                  <CheckSquare className="w-4 h-4" />
                  {modoSelecao ? 'Concluir seleção' : 'Selecionar vários'}
                </button>
              )}
              {mesPorMontar && (
                <button type="button" onClick={gerarMes} className={classeDoBotao.secundario} title="Monta o rascunho do mês seguindo o rodízio das últimas semanas">
                  <Wand2 className="w-4 h-4" />
                  Gerar {NOMES_DOS_MESES[mes].toLowerCase()}
                </button>
              )}
              {candidatos.length > 0 && (
                <button type="button" onClick={() => setFichaAberta('incluir')} className={classeDoBotao.secundario}>
                  <UserPlus className="w-4 h-4" />
                  Incluir pessoa
                </button>
              )}
            </>
          ),
        }
      : undefined;

  const nomeDe = (id: string) => bancoDados.obterColaboradorPorId(id)?.nome || id;

  const mudarMes = (passo: number) => {
    const d = new Date(ano, mes + passo, 1);
    setAno(d.getFullYear());
    setMes(d.getMonth());
  };

  /**
   * O DOCUMENTO DA ESCALA.
   *
   * Sai com o mesmo desenho do espelho de ponto: mesma régua preta no
   * cabeçalho, mesma grade, mesmas assinaturas. Antes tinha HTML e CSS
   * próprios — título de 30px, cinzas claros, etiquetas arredondadas — e
   * na mesa do RH os dois papéis não pareciam sair do mesmo sistema.
   *
   * O que é comum mora em `servicos/documento`; o miolo, em
   * `servicos/documentoDaEscala` — uma folha por loja, em paisagem.
   */
  const semEscala = (): boolean => {
    if (escalaDoMes.pessoas.length > 0) return false;
    mostrar('Não há escala neste mês para a sua equipe.', true);
    return true;
  };

  const imprimir = () => {
    if (semEscala()) return;
    if (!imprimirDocumento(documentoDaEscalaDoMes(escalaDoMes, `${NOMES_DOS_MESES[mes]} de ${ano}`))) {
      mostrar('O navegador bloqueou a janela de impressão. Libere o pop-up.', true);
    }
  };

  const exportarCsv = () => {
    if (semEscala()) return;
    // Ponto e vírgula: é o que o Excel em português abre sem perguntar nada
    const linhas = linhasDaEscalaEmCsv(escalaDoMes);

    // ﻿: sem ele o Excel come os acentos
    const conteudo = '﻿' + linhas.join('\r\n');
    const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `escala-${ano}-${String(mes + 1).padStart(2, '0')}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const navegacaoDoMes = (
    <div className={`flex items-center gap-3 ${embutida ? 'justify-between' : 'justify-center'}`}>
      <button
        type="button"
        onClick={() => mudarMes(-1)}
        className="p-2 rounded-lg border border-[var(--c-borda)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)]"
        aria-label="Mês anterior"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="text-sm font-bold text-[var(--c-texto)] min-w-[160px] text-center">
        {NOMES_DOS_MESES[mes]} de {ano}
      </span>
      <button
        type="button"
        onClick={() => mudarMes(1)}
        className="p-2 rounded-lg border border-[var(--c-borda)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)]"
        aria-label="Próximo mês"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  return (
    <div className={`w-full flex flex-col gap-4 ${margemDaTela(embutida)}`}>
      <div className={embutida ? 'hidden' : 'flex flex-col sm:flex-row sm:items-center gap-3 justify-between'}>
        <div className={embutida ? 'hidden' : ''}>
          <h2 className="text-sm font-bold text-[var(--c-texto)] flex items-center gap-2">
            <CalendarDays className="w-4 h-4" />
            Escala de folgas
          </h2>
          <p className="text-xs text-[var(--c-texto-3)]">
            A escala de Pirassununga e Porto Ferreira como o ponto a usa: quem trabalha,
            quem folga e quem faz o sábado em cada dia. Toque num dia ou num nome para alterar.
          </p>
        </div>

        <div className={embutida ? 'hidden' : 'flex items-center gap-1.5'}>
          <button
            type="button"
            onClick={exportarCsv}
            className="px-3 py-2 rounded-xl border border-[var(--c-borda)] text-xs font-bold text-[var(--c-texto-2)] hover:text-[var(--c-texto)] transition-colors flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar
          </button>
          <button
            type="button"
            onClick={imprimir}
            className="px-3 py-2 rounded-xl bg-[var(--c-acento)] text-[var(--c-sobre-acento)] text-xs font-bold hover:brightness-110 transition-all flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir
          </button>
        </div>
      </div>

      <AcaoNoCabecalho>
        <button type="button" onClick={exportarCsv} className={classeDoBotao.secundario}>
          <Download className="w-4 h-4" />
          Exportar
        </button>
        <button type="button" onClick={imprimir} className={classeDoBotao.principal}>
          <Printer className="w-4 h-4" />
          Imprimir
        </button>
      </AcaoNoCabecalho>

      {aviso && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold ${
            aviso.erro
              ? 'bg-red-500/10 border border-red-500/20 text-red-600'
              : 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-700'
          }`}
        >
          {aviso.texto}
        </div>
      )}



      {/* A ESCALA DO MÊS: quem está na escala de uma loja com rodízio. */}
      <QuadroDaEscala escala={escalaDoMes} navegacaoDoMes={navegacaoDoMes} edicao={edicao} />

      {/* A SELEÇÃO: o que aplicar aos dias marcados */}
      {(selecionados.size > 0 || modoSelecao) && (
        <div className="sticky bottom-3 z-30 mx-auto w-full max-w-3xl px-3 py-2.5 rounded-2xl bg-[var(--c-superficie)] border-2 border-[var(--c-acento)] shadow-xl flex flex-wrap items-center gap-2">
          <span className="flex-1 min-w-[150px] text-xs font-bold text-[var(--c-texto)]">
            {selecionados.size === 0
              ? 'Toque nos dias para marcar'
              : `${selecionados.size} ${selecionados.size === 1 ? 'dia marcado' : 'dias marcados'}`}
            <span className="block font-normal text-[var(--c-texto-3)]">
              {selecionados.size === 0 ? 'O dia no cabeçalho marca a coluna; o nome, o mês da pessoa.' : 'Escolha o que eles viram:'}
            </span>
          </span>
          {selecionados.size > 0 &&
            ([
              ['trabalha', 'Trabalha'],
              ['folga', 'Folga'],
              ['meio_periodo', '8h às 12h'],
              ['ferias', 'Férias'],
              [null, 'Padrão'],
            ] as Array<[CodigoDaEscala | null, string]>).map(([codigo, rotulo]) => (
              <button
                key={rotulo}
                type="button"
                onClick={() => aplicarNaSelecao(codigo)}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-[var(--c-borda)] text-[var(--c-texto)] hover:border-[var(--c-acento)] hover:bg-[var(--c-acento-suave)]"
                title={codigo === null ? 'Volta ao padrão (só de quem trabalha de segunda a sexta)' : undefined}
              >
                {rotulo}
              </button>
            ))}
          <button
            type="button"
            onClick={limparSelecao}
            className="px-3 py-2 rounded-xl text-xs font-bold text-[var(--c-texto-3)] hover:text-[var(--c-texto)]"
          >
            {selecionados.size > 0 ? 'Limpar' : 'Cancelar'}
          </button>
        </div>
      )}

      {/* O RASCUNHO: quantas alterações esperam, e os dois caminhos — salvar ou jogar fora */}
      {rascunho.size > 0 && (
        <div className="sticky bottom-3 z-30 mx-auto w-full max-w-xl px-3 py-2.5 rounded-2xl bg-[var(--c-texto)] text-[var(--c-superficie)] shadow-xl flex items-center gap-3">
          <span className="flex-1 min-w-0 text-xs font-bold">
            {rascunho.size} {rascunho.size === 1 ? 'dia alterado' : 'dias alterados'} no rascunho
            <span className="block font-normal opacity-75">Contornados na grade. Nada muda até salvar.</span>
          </span>
          <button
            type="button"
            onClick={() => setRascunho(new Map())}
            disabled={salvandoRascunho}
            className="px-3 py-2 rounded-xl text-xs font-bold border border-white/25 hover:bg-white/10 flex items-center gap-1.5"
          >
            <Undo2 className="w-4 h-4" />
            Desfazer
          </button>
          <button
            type="button"
            onClick={salvarEscala}
            disabled={salvandoRascunho}
            className="px-3 py-2 rounded-xl text-xs font-bold bg-[var(--c-acento)] text-[var(--c-sobre-acento)] hover:brightness-110 flex items-center gap-1.5"
          >
            <SalvarIcone className="w-4 h-4" />
            {salvandoRascunho ? 'Salvando…' : 'Salvar escala'}
          </button>
        </div>
      )}

      {diaAberto && (
        <MenuDoDia
          pessoa={diaAberto.pessoa}
          dia={diaAberto.dia}
          aoEscolher={(codigo) => mudarDia(diaAberto.pessoa, diaAberto.dia.dia, codigo)}
          aoFechar={() => setDiaAberto(null)}
        />
      )}

      {fichaAberta && (
        <FichaNaEscala
          pessoa={fichaAberta === 'incluir' ? undefined : fichaAberta}
          candidatos={fichaAberta === 'incluir' ? candidatos : undefined}
          aoSalvar={async (dados) => {
            const res = await nuvem.salvarPessoaNaEscala(dados);
            if (!res.sucesso) return res.erro || 'Não foi possível salvar.';
            setVersao((v) => v + 1);
            mostrar(fichaAberta === 'incluir' ? `${nomeDe(dados.colaboradorId)} entrou na escala a partir de ${formatarDataBR(dados.desde)}.` : `Horário de ${nomeDe(dados.colaboradorId)} salvo, a partir de ${formatarDataBR(dados.desde)}.`);
            return null;
          }}
          aoTirar={async (id, desde) => {
            const res = await nuvem.tirarDaEscala(id, desde);
            if (!res.sucesso) return res.erro || 'Não foi possível tirar da escala.';
            setVersao((v) => v + 1);
            mostrar(`${nomeDe(id)} sai da escala a partir de ${formatarDataBR(desde)}.`);
            return null;
          }}
          aoFechar={() => setFichaAberta(null)}
        />
      )}

    </div>
  );
};
