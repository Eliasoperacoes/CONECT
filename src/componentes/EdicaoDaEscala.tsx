/**
 * A edição da escala — CONECTA / Malachias Autopeças
 *
 * O menu de um dia e a ficha de uma pessoa na escala (horário, rodízio,
 * saída e o registro do que mudou). As regras não moram aqui: quem pode e
 * que dia aceita vêm de `edicaoDaEscala.ts`, e o banco confere tudo de novo
 * ao gravar (escala-editavel.sql).
 */
import React, { useEffect, useState } from 'react';
import { X, History, LogOut, Save } from 'lucide-react';
import type { Colaborador } from '../tipos';
import { formatarDataBR, dataDeHoje, ROTULO_DO_DIA_DA_ESCALA } from '../servicos/ponto';
import { diaDaSemana, type CodigoDaEscala, type HorarioDaEscala } from '../servicos/escala';
import { ROTULO_DA_MARCA, textoDoHorario, type DiaDaPessoaNaEscala, type PessoaDoMes } from '../servicos/escalaDoMes';
import { nuvem } from '../servicos/nuvem';
import { classeDoBotao } from './PadraoWeb';
import { useVoltar } from '../servicos/voltar';

const NOME_DO_DIA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** A moldura dos dois: um cartão sobre a tela, que no celular sobe de baixo. */
const Janela: React.FC<{ titulo: string; subtitulo?: string; aoFechar: () => void; children: React.ReactNode }> = ({
  titulo,
  subtitulo,
  aoFechar,
  children,
}) => {
  // O voltar do celular fecha a janela, e não a tela de trás
  useVoltar(true, aoFechar);
  return (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={aoFechar}>
    <div
      role="dialog"
      aria-label={titulo}
      onClick={(e) => e.stopPropagation()}
      className="bg-[var(--c-superficie)] w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--c-borda)] shadow-xl"
    >
      <div className="sticky top-0 bg-[var(--c-superficie)] px-4 pt-4 pb-3 flex items-start gap-3 border-b border-[var(--c-borda)]">
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold text-[var(--c-texto)] truncate">{titulo}</h3>
          {subtitulo && <p className="text-xs text-[var(--c-texto-3)] mt-0.5">{subtitulo}</p>}
        </div>
        <button type="button" onClick={aoFechar} aria-label="Fechar" className="p-1.5 rounded-lg text-[var(--c-texto-3)] hover:text-[var(--c-texto)]">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 flex flex-col gap-4">{children}</div>
    </div>
  </div>
  );
};

// ---------------------------------------------------------------
// O DIA
// ---------------------------------------------------------------

interface OpcaoDoDia {
  codigo: CodigoDaEscala | null;
  rotulo: string;
  detalhe: string;
}

/**
 * O que um dia pode virar. Falta e feriado não estão aqui de propósito: a
 * falta é o ponto que diz, e o feriado vem do calendário. "Volta ao padrão"
 * só para quem não faz rodízio — para quem faz, dia sem escala é dia sem
 * planilha.
 */
const opcoesDoDia = (p: PessoaDoMes, dia: string): OpcaoDoDia[] => {
  const sabado = diaDaSemana(dia) === 6;
  const opcoes: OpcaoDoDia[] = sabado
    ? [
        { codigo: 'trabalha', rotulo: 'Trabalha o sábado', detalhe: '8h às 12h · a semana vira de 9h' },
        { codigo: 'folga', rotulo: 'Folga', detalhe: 'Não trabalha o sábado' },
        { codigo: 'ferias', rotulo: 'Férias', detalhe: '' },
      ]
    : [
        { codigo: 'trabalha', rotulo: 'Trabalha', detalhe: textoDoHorario(p.horario) },
        { codigo: 'folga', rotulo: 'Folga', detalhe: p.fazRodizio ? 'A folga da semana com sábado' : 'Desconta do banco de horas' },
        { codigo: 'meio_periodo', rotulo: '8h às 12h', detalhe: p.fazRodizio ? 'Meio período' : 'O resto do dia desconta do banco' },
        { codigo: 'ferias', rotulo: 'Férias', detalhe: '' },
      ];
  if (!p.fazRodizio) opcoes.push({ codigo: null, rotulo: 'Volta ao padrão', detalhe: sabado ? 'Sábado de folga' : 'Trabalha no horário de sempre' });
  return opcoes;
};

export const MenuDoDia: React.FC<{
  pessoa: PessoaDoMes;
  dia: DiaDaPessoaNaEscala;
  /** undefined desfaz a alteração do rascunho. */
  aoEscolher: (codigo: CodigoDaEscala | null | undefined) => void;
  aoFechar: () => void;
}> = ({ pessoa, dia, aoEscolher, aoFechar }) => (
  <Janela
    titulo={pessoa.colaborador.nome}
    subtitulo={`${NOME_DO_DIA[diaDaSemana(dia.dia)]}, ${formatarDataBR(dia.dia)} · está como: ${ROTULO_DA_MARCA[dia.marca].nome.toLowerCase()}`}
    aoFechar={aoFechar}
  >
    <ul className="flex flex-col gap-1.5">
      {opcoesDoDia(pessoa, dia.dia).map((o) => (
        <li key={String(o.codigo)}>
          <button
            type="button"
            onClick={() => aoEscolher(o.codigo)}
            className="w-full px-3 py-2.5 rounded-xl border border-[var(--c-borda)] text-left hover:border-[var(--c-acento)] hover:bg-[var(--c-acento-suave)] transition-colors"
          >
            <span className="block text-sm font-semibold text-[var(--c-texto)]">{o.rotulo}</span>
            {o.detalhe && <span className="block text-[11px] text-[var(--c-texto-3)]">{o.detalhe}</span>}
          </button>
        </li>
      ))}
    </ul>
    {dia.alterado && (
      <button type="button" onClick={() => aoEscolher(undefined)} className={classeDoBotao.secundario}>
        Desfazer a alteração deste dia
      </button>
    )}
    <p className="text-[11px] text-[var(--c-texto-3)]">A escolha entra no rascunho. Nada muda até você salvar.</p>
  </Janela>
);

// ---------------------------------------------------------------
// A PESSOA NA ESCALA
// ---------------------------------------------------------------

const HORA = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** O que o formulário diz antes de perguntar ao banco — o banco confere de novo. */
export const problemaDoHorario = (h: { entrada: string; saida: string; intervaloSaida: string; intervaloRetorno: string }): string | null => {
  if (!HORA.test(h.entrada) || !HORA.test(h.saida)) return 'Informe a entrada e a saída (ex.: 08:00).';
  if (h.entrada >= h.saida) return 'A saída tem de ser depois da entrada.';
  const comAlmoco = !!h.intervaloSaida || !!h.intervaloRetorno;
  if (comAlmoco) {
    if (!HORA.test(h.intervaloSaida) || !HORA.test(h.intervaloRetorno)) return 'Informe a saída e a volta do almoço, ou deixe as duas em branco.';
    if (!(h.entrada < h.intervaloSaida && h.intervaloSaida < h.intervaloRetorno && h.intervaloRetorno < h.saida))
      return 'O almoço tem de caber entre a entrada e a saída.';
  }
  return null;
};

const CampoHora: React.FC<{ rotulo: string; valor: string; aoMudar: (v: string) => void }> = ({ rotulo, valor, aoMudar }) => (
  <label className="flex flex-col gap-1">
    <span className="text-[11px] font-semibold text-[var(--c-texto-2)]">{rotulo}</span>
    <input
      type="time"
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      className="px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-sm text-[var(--c-texto)] tabular-nums"
    />
  </label>
);

type Alteracao = Awaited<ReturnType<typeof nuvem.alteracoesDaEscala>>[number];

const ROTULO_DA_ALTERACAO: Record<string, string> = { dia: 'Dia', horario: 'Horário', entrada: 'Entrou na escala', saida: 'Saiu da escala' };

/** O antes e o depois como o espelho escreve: "8h às 12h", e não "meio_periodo". */
const textoDaAlteracao = (h: Alteracao, valor: string | null, vazio: string): string =>
  valor === null ? vazio : h.oQue === 'dia' ? (ROTULO_DO_DIA_DA_ESCALA as Record<string, string>)[valor] ?? valor : valor;

export const FichaNaEscala: React.FC<{
  /** A pessoa na escala, ou — para incluir — a lista de quem pode entrar. */
  pessoa?: PessoaDoMes;
  candidatos?: Colaborador[];
  aoSalvar: (dados: { colaboradorId: string; desde: string; fazRodizio: boolean; horario: HorarioDaEscala }) => Promise<string | null>;
  aoTirar?: (colaboradorId: string, desde: string) => Promise<string | null>;
  aoFechar: () => void;
}> = ({ pessoa, candidatos, aoSalvar, aoTirar, aoFechar }) => {
  const hoje = dataDeHoje();
  const [escolhido, setEscolhido] = useState(pessoa?.colaborador.id ?? '');
  const [entrada, setEntrada] = useState(pessoa?.horario.entrada ?? '');
  const [saida, setSaida] = useState(pessoa?.horario.saida ?? '');
  const [intervaloSaida, setIntervaloSaida] = useState(pessoa?.horario.intervaloSaida ?? '');
  const [intervaloRetorno, setIntervaloRetorno] = useState(pessoa?.horario.intervaloRetorno ?? '');
  const [fazRodizio, setFazRodizio] = useState(pessoa?.fazRodizio ?? true);
  const [desde, setDesde] = useState(hoje);
  const [saiDesde, setSaiDesde] = useState(hoje);
  const [confirmarSaida, setConfirmarSaida] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [historico, setHistorico] = useState<Alteracao[] | null>(null);

  useEffect(() => {
    if (!pessoa) return;
    let vivo = true;
    nuvem.alteracoesDaEscala(pessoa.colaborador.id).then((h) => vivo && setHistorico(h));
    return () => {
      vivo = false;
    };
  }, [pessoa]);

  const salvar = async () => {
    const problema = !escolhido
      ? 'Escolha quem entra na escala.'
      : desde < hoje
        ? 'A escala só muda de hoje em diante.'
        : problemaDoHorario({ entrada, saida, intervaloSaida, intervaloRetorno });
    if (problema) return setErro(problema);
    setSalvando(true);
    const falha = await aoSalvar({
      colaboradorId: escolhido,
      desde,
      fazRodizio,
      horario: { entrada, saida, ...(intervaloSaida ? { intervaloSaida, intervaloRetorno } : {}) },
    });
    setSalvando(false);
    if (falha) setErro(falha);
    else aoFechar();
  };

  const tirar = async () => {
    if (!aoTirar || !pessoa) return;
    if (saiDesde < hoje) return setErro('A escala só muda de hoje em diante.');
    setSalvando(true);
    const falha = await aoTirar(pessoa.colaborador.id, saiDesde);
    setSalvando(false);
    if (falha) setErro(falha);
    else aoFechar();
  };

  return (
    <Janela
      titulo={pessoa ? pessoa.colaborador.nome : 'Incluir na escala'}
      subtitulo={
        pessoa
          ? `${pessoa.colaborador.loja} · horário atual: ${textoDoHorario(pessoa.horario)} · ${pessoa.fazRodizio ? 'rodízio de sábado' : 'segunda a sexta'}`
          : 'A pessoa passa a seguir a escala a partir do dia escolhido.'
      }
      aoFechar={aoFechar}
    >
      {!pessoa && (
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-[var(--c-texto-2)]">Quem</span>
          <select
            value={escolhido}
            onChange={(e) => setEscolhido(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-sm text-[var(--c-texto)]"
          >
            <option value="">Escolha…</option>
            {(candidatos ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} · {c.loja}
              </option>
            ))}
          </select>
        </label>
      )}

      <section className="flex flex-col gap-3">
        <h4 className="text-xs font-bold text-[var(--c-texto)]">{pessoa ? 'Horário e rodízio' : 'Horário'}</h4>
        <div className="grid grid-cols-2 gap-2">
          <CampoHora rotulo="Entrada" valor={entrada} aoMudar={setEntrada} />
          <CampoHora rotulo="Saída" valor={saida} aoMudar={setSaida} />
          <CampoHora rotulo="Sai para o almoço" valor={intervaloSaida} aoMudar={setIntervaloSaida} />
          <CampoHora rotulo="Volta do almoço" valor={intervaloRetorno} aoMudar={setIntervaloRetorno} />
        </div>
        <label className="flex items-start gap-2.5 cursor-pointer">
          <input type="checkbox" checked={fazRodizio} onChange={(e) => setFazRodizio(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[var(--c-acento)]" />
          <span className="text-sm text-[var(--c-texto)]">
            Faz rodízio de sábado
            <span className="block text-[11px] text-[var(--c-texto-3)]">
              Na semana com sábado, o almoço encurta 36 minutos e o que faltar para as 42h é abonado. Sem rodízio: segunda a sexta, sábado de folga.
            </span>
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-[var(--c-texto-2)]">Vale a partir de</span>
          <input
            type="date"
            min={hoje}
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            className="px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-sm text-[var(--c-texto)]"
          />
          <span className="text-[11px] text-[var(--c-texto-3)]">Os dias de antes continuam com o horário de antes.</span>
        </label>
        <button type="button" onClick={salvar} disabled={salvando} className={classeDoBotao.principal}>
          <Save className="w-4 h-4" />
          {salvando ? 'Salvando…' : pessoa ? 'Salvar horário' : 'Incluir na escala'}
        </button>
      </section>

      {erro && <p className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs font-semibold text-red-600">{erro}</p>}

      {pessoa && aoTirar && (
        <section className="flex flex-col gap-2 pt-3 border-t border-[var(--c-borda)]">
          <h4 className="text-xs font-bold text-[var(--c-texto)]">Sair da escala</h4>
          <p className="text-[11px] text-[var(--c-texto-3)]">
            A partir do dia escolhido, o ponto volta ao turno da ficha e os dias da escala dali em diante são apagados. O que já passou não muda.
          </p>
          <div className="flex items-end gap-2">
            <label className="flex-1 flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-[var(--c-texto-2)]">A partir de</span>
              <input
                type="date"
                min={hoje}
                value={saiDesde}
                onChange={(e) => {
                  setSaiDesde(e.target.value);
                  setConfirmarSaida(false);
                }}
                className="px-2.5 py-2 rounded-xl bg-[var(--c-canvas)] border border-[var(--c-borda)] text-sm text-[var(--c-texto)]"
              />
            </label>
            {confirmarSaida ? (
              <button type="button" onClick={tirar} disabled={salvando} className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1.5">
                <LogOut className="w-4 h-4" />
                Confirmar saída em {formatarDataBR(saiDesde)}
              </button>
            ) : (
              <button type="button" onClick={() => setConfirmarSaida(true)} className={classeDoBotao.secundario}>
                <LogOut className="w-4 h-4" />
                Tirar da escala
              </button>
            )}
          </div>
        </section>
      )}

      {pessoa && (
        <section className="flex flex-col gap-2 pt-3 border-t border-[var(--c-borda)]">
          <h4 className="text-xs font-bold text-[var(--c-texto)] flex items-center gap-1.5">
            <History className="w-3.5 h-3.5" />
            O que mudou na escala
          </h4>
          {historico === null ? (
            <p className="text-[11px] text-[var(--c-texto-3)]">Carregando…</p>
          ) : historico.length === 0 ? (
            <p className="text-[11px] text-[var(--c-texto-3)]">Nada mudou pela tela. A escala veio da planilha.</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {historico.map((h, i) => (
                <li key={i} className="text-[11px] text-[var(--c-texto-2)]">
                  <strong className="text-[var(--c-texto)]">{ROTULO_DA_ALTERACAO[h.oQue] ?? h.oQue}</strong>
                  {h.dia ? ` de ${formatarDataBR(h.dia)}` : ''}: {textoDaAlteracao(h, h.antes, h.oQue === 'dia' ? 'padrão' : '—')} →{' '}
                  {textoDaAlteracao(h, h.depois, 'padrão')}
                  <span className="block text-[var(--c-texto-3)]">
                    {h.autorNome} · {new Date(h.feitoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Janela>
  );
};
