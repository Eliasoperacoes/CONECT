/**
 * "A ESTAÇÃO DE COTAÇÃO ESTÁ FORA DO AR" — o aviso que sai do servidor
 * (Elias, 23/12/2026: "um aviso mais eficiente que avise que a estação está off").
 *
 * Só o Painel de Compras dizia que a estação tinha caído, e só para quem o
 * abria. Em 22/12 o último sinal foi às 17:54; em 23/12 a estação não ligou,
 * e quem soube foi o vendedor, esperando a cotação. O aviso não pode sair do
 * PC de Compras — é justamente ele que parou —, por isso mora aqui, no
 * agendamento de 5 em 5 minutos (`?semBater=1` da lembrar-pendencias).
 *
 * QUANDO AVISA: sem sinal há `MINUTOS_PARA_AVISAR` e com motivo para isso —
 * pedido esperando na fila, ou o horário em que as lojas cotam. Repete a cada
 * `REPETE_A_CADA_MINUTOS` enquanto não voltar.
 *
 * SEM GUARDAR "JÁ AVISEI": como o `semBater`, cada aviso tem uma janela de 5
 * minutos (a do agendamento), contada da âncora — o pedido mais antigo que
 * espera, ou o último sinal. Rodando de 5 em 5, cada janela é vista uma vez.
 *
 * QUEM RECEBE: quem atende a fila (`podeAtenderFila`: Compras e TI) — quem
 * pode reativar a estação. Sem banco e sem Deno: só dados entram.
 */
import type { Lembrete } from './lembretes';
import { podeAtenderFila } from '../tipos';

/** A mesma régua de `estacao_online()`: sem sinal há 3 minutos, fora do ar */
export const MINUTOS_SEM_SINAL = 3;
/** Fora há tanto, sem ninguém esperando: avisa (dá tempo de um F5 se resolver sozinho) */
export const MINUTOS_PARA_AVISAR = 10;
/** O pedido que espera há tanto já é a estação faltando para alguém */
export const MINUTOS_DE_ESPERA = 3;
export const REPETE_A_CADA_MINUTOS = 30;
/** A janela do agendamento (alerta-sem-bater-2-agendar.sql): de 5 em 5 minutos */
const JANELA_MINUTOS = 5;

/**
 * O horário em que a estação faz falta mesmo com a fila vazia: segunda a
 * sexta, 08:00–18:00 de Brasília. Fora dele (sábado, noite), só avisa se
 * houver pedido esperando.
 */
export const HORARIO_DA_ESTACAO = { inicio: 8 * 60, fim: 18 * 60 };

export interface PessoaQueAtende {
  id: string;
  setor: string;
  nivel: number;
  ativo?: boolean;
}

const MINUTO = 60_000;

const emBrasilia = (t: Date) => {
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', hour: 'numeric', minute: 'numeric', hour12: false, weekday: 'short',
    day: '2-digit', month: '2-digit', year: 'numeric',
  }).formatToParts(t);
  const v = (tipo: string) => p.find((x) => x.type === tipo)!.value;
  return {
    minutoDoDia: (Number(v('hour')) % 24) * 60 + Number(v('minute')),
    diaDaSemana: v('weekday'),
    dia: `${v('year')}-${v('month')}-${v('day')}`,
    hora: `${String(Number(v('hour')) % 24).padStart(2, '0')}:${v('minute')}`,
    diaMes: `${v('day')}/${v('month')}`,
  };
};

export const noHorarioDaEstacao = (agora: Date): boolean => {
  const b = emBrasilia(agora);
  if (b.diaDaSemana === 'Sat' || b.diaDaSemana === 'Sun') return false;
  return b.minutoDoDia >= HORARIO_DA_ESTACAO.inicio && b.minutoDoDia < HORARIO_DA_ESTACAO.fim;
};

/** Passou `depois` minutos da âncora, e esta é a rodada (uma a cada `REPETE_A_CADA_MINUTOS`)? */
const naJanela = (ancora: Date, depois: number, agora: Date): boolean => {
  const m = (agora.getTime() - ancora.getTime()) / MINUTO - depois;
  return m >= 0 && m % REPETE_A_CADA_MINUTOS < JANELA_MINUTOS;
};

/** "17:54 de ontem", "09:10", "17:54 de 20/12" */
const quando = (t: Date, agora: Date): string => {
  const a = emBrasilia(agora);
  const b = emBrasilia(t);
  if (a.dia === b.dia) return b.hora;
  const ontem = emBrasilia(new Date(agora.getTime() - 24 * 60 * MINUTO));
  return ontem.dia === b.dia ? `${b.hora} de ontem` : `${b.hora} de ${b.diaMes}`;
};

export const planejarAlertaDaEstacao = (
  entrada: {
    /** O último sinal de cada estação (`estacoes_cotacao.visto_em`) */
    sinais: string[];
    /** Quando entrou cada pedido que está na fila (`cotacoes_b2b`, situação na_fila) */
    naFila: string[];
    pessoas: PessoaQueAtende[];
  },
  agora: Date
): Lembrete[] => {
  // Nenhuma estação jamais deu sinal: não há o que "voltar"
  if (!entrada.sinais.length) return [];
  const ultimo = new Date(Math.max(...entrada.sinais.map((s) => new Date(s).getTime())));
  if (agora.getTime() - ultimo.getTime() < MINUTOS_SEM_SINAL * MINUTO) return [];

  const esperando = entrada.naFila
    .map((c) => new Date(c))
    .filter((c) => agora.getTime() - c.getTime() >= MINUTOS_DE_ESPERA * MINUTO)
    .sort((a, b) => a.getTime() - b.getTime());

  // Com pedido esperando, a âncora é ele (avisa já); sem, o último sinal, no horário
  const hora = esperando.length
    ? naJanela(esperando[0], MINUTOS_DE_ESPERA, agora)
    : noHorarioDaEstacao(agora) && naJanela(ultimo, MINUTOS_PARA_AVISAR, agora);
  if (!hora) return [];

  const fila = esperando.length
    ? ` · ${esperando.length} ${esperando.length === 1 ? 'pedido esperando' : 'pedidos esperando'} cotação`
    : '';
  const texto =
    `Sem sinal desde ${quando(ultimo, agora)}${fila}. ` +
    'No PC de Compras, abra o CONECTA e toque em "Reativar" na faixa vermelha do topo.';

  return entrada.pessoas
    .filter((p) => p.ativo !== false && podeAtenderFila(p))
    .map((p) => ({
      colaboradorId: p.id,
      dados: {
        // Fixo por pessoa: o aviso novo substitui o anterior na barra
        mensagemId: `alerta-estacao-cotacao-${p.id}`,
        ehGrupo: 'true',
        remetente: 'Cotação',
        conversa: 'Estação de cotação fora do ar',
        texto,
        // O toque abre o Painel de Compras, onde aparece a situação da estação
        tipo: 'secao',
        conversaId: 'painel_compras',
      },
    }));
};
