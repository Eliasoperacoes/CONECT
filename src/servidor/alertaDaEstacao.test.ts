/**
 * O AVISO DE ESTAÇÃO FORA DO AR: quando sai, para quem, e uma vez por janela.
 * O caso de verdade: último sinal às 17:54 de 22/12 (terça), e a estação sem
 * ligar na manhã de 23/12 (quarta).
 */
import { test, expect } from 'bun:test';
import { planejarAlertaDaEstacao, noHorarioDaEstacao, type PessoaQueAtende } from './alertaDaEstacao';

const pessoas: PessoaQueAtende[] = [
  { id: 'juliana', setor: 'Compras', nivel: 1 },
  { id: 'elias', setor: 'TI', nivel: 5 },
  { id: 'bia', setor: 'Balcão', nivel: 1 },
  { id: 'gil', setor: 'Gerência', nivel: 3 },
  { id: 'ex', setor: 'Compras', nivel: 1, ativo: false },
];
const ULTIMO = '2026-12-22T17:54:00-03:00';
const em = (t: string) => new Date(`${t}-03:00`);
const alerta = (agora: string, naFila: string[] = [], sinais = [ULTIMO]) =>
  planejarAlertaDaEstacao({ sinais, naFila, pessoas }, em(agora));

test('a manhã de 23/12: avisa Compras e TI, no horário, com o último sinal de ontem', () => {
  // 17:54 + 10 min = 18:04; de 30 em 30 min, 08:04 de quarta é uma rodada
  const l = alerta('2026-12-23T08:04:00');
  expect(l.map((x) => x.colaboradorId)).toEqual(['juliana', 'elias']);
  expect(l[0].dados).toMatchObject({
    conversa: 'Estação de cotação fora do ar',
    texto: 'Sem sinal desde 17:54 de ontem. No PC de Compras, abra o CONECTA e toque em "Reativar" na faixa vermelha do topo.',
    tipo: 'secao',
    conversaId: 'painel_compras',
    mensagemId: 'alerta-estacao-cotacao-juliana',
  });
});

test('UMA VEZ POR JANELA: a rodada seguinte não repete; volta 30 min depois', () => {
  const rodadas = ['08:04', '08:09', '08:14', '08:29', '08:34', '08:39'].map((h) => alerta(`2026-12-23T${h}:00`).length > 0);
  expect(rodadas).toEqual([true, false, false, false, true, false]);
});

test('fora do horário e sem ninguém esperando: não avisa (noite, sábado)', () => {
  // 18:04 de terça: 10 min depois do sinal, mas fora do horário
  expect(alerta('2026-12-22T18:04:00')).toEqual([]);
  // Sábado 26/12, numa rodada da âncora
  expect(alerta('2026-12-26T09:04:00', [], ['2026-12-26T08:54:00-03:00'])).toEqual([]);
});

test('COM PEDIDO ESPERANDO, avisa a qualquer hora, contando do pedido — e diz quantos', () => {
  const sabado = ['2026-12-26T08:54:00-03:00'];
  // O pedido entrou 10:00; 3 min depois é a primeira rodada
  expect(alerta('2026-12-26T10:02:00', ['2026-12-26T10:00:00-03:00'], sabado)).toEqual([]);
  const l = alerta('2026-12-26T10:03:00', ['2026-12-26T10:00:00-03:00', '2026-12-26T10:01:00-03:00'], sabado);
  // O segundo pedido ainda não esperou 3 min: conta só o que já espera
  expect(l[0].dados.texto).toBe(
    'Sem sinal desde 08:54 · 1 pedido esperando cotação. No PC de Compras, abra o CONECTA e toque em "Reativar" na faixa vermelha do topo.'
  );
  expect(alerta('2026-12-26T10:33:00', ['2026-12-26T10:00:00-03:00', '2026-12-26T10:01:00-03:00'], sabado)[0].dados.texto).toContain(
    '2 pedidos esperando cotação'
  );
});

test('estação no ar (sinal há menos de 3 min) não avisa, mesmo com pedido parado', () => {
  // O pedido de 09:56 está na rodada (09:59 + 3 min de folga): só o sinal de 10:00 o segura
  expect(alerta('2026-12-23T10:02:00', ['2026-12-23T09:56:00-03:00'], ['2026-12-23T10:00:00-03:00'])).toEqual([]);
  expect(alerta('2026-12-23T10:02:00', ['2026-12-23T09:56:00-03:00'], ['2026-12-23T09:58:00-03:00'])).toHaveLength(2);
});

test('nenhuma estação jamais deu sinal: nada a avisar', () => {
  expect(alerta('2026-12-23T08:04:00', ['2026-12-23T08:00:00-03:00'], [])).toEqual([]);
});

test('o sinal de dias atrás vem com a data', () => {
  // 17:04 + 10 min = 17:14; 09:14 de quarta é uma rodada
  const l = alerta('2026-12-23T09:14:00', [], ['2026-12-20T17:04:00-03:00']);
  expect(l[0].dados.texto).toContain('Sem sinal desde 17:04 de 20/12.');
});

test('o horário da estação: segunda a sexta, 08:00–18:00 de Brasília', () => {
  expect(
    ['2026-12-23T07:59:00', '2026-12-23T08:00:00', '2026-12-23T17:59:00', '2026-12-23T18:00:00', '2026-12-26T10:00:00', '2026-12-27T10:00:00'].map(
      (t) => noHorarioDaEstacao(em(t))
    )
  ).toEqual([false, true, true, false, false, false]);
});
