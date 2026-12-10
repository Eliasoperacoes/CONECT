/**
 * O CONVITE DA CENTRAL — o que a tela confere antes de publicar, e a lista
 * de presença que sai dele. O banco tem as travas dele
 * (conviteNoBanco.test.ts); aqui é o que o Elias vê e o que vai no Excel.
 */
import { test, expect } from 'bun:test';
import type { AvisoRede, Colaborador } from '../tipos';
import {
  ehConvite,
  prazoEncerrado,
  problemaDoConvite,
  prazoDoFormulario,
  textoDoConvite,
  minhaResposta,
  resumoDasRespostas,
  linhasDaPlanilha,
  nomeDaPlanilha,
  limparOpcoes,
} from './convite';

const AGORA = new Date('2026-12-10T15:00:00.000Z'); // 12:00 em Brasília
const AMANHA = '2026-12-11T21:00:00.000Z'; // 18:00 em Brasília

const pessoa = (id: string, nome: string, loja: string, extra: Partial<Colaborador> = {}): Colaborador =>
  ({ id, nome, loja, setor: 'Balcão', cargo: 'Vendedor', nivel: 1, ativo: true, ...extra }) as Colaborador;

const convite = (extra: Partial<AvisoRede> = {}): AvisoRede =>
  ({
    id: 'festa',
    titulo: 'Confraternização 2026',
    conteudo: '',
    autorId: 'dani',
    autorNome: 'Daniela Rocha',
    lojaDestino: 'Todas',
    destinos: [{ alcance: 'rede', valor: '' }],
    opcoesResposta: ['SIM', 'NÃO'],
    prazoResposta: AMANHA,
    respostas: [],
    lidoPorIds: [],
    confirmacoesIds: [],
    ...extra,
  }) as AvisoRede;

const rede = [
  pessoa('dani', 'Daniela Rocha', 'Pirassununga', { setor: 'RH' }),
  pessoa('bia', 'Beatriz Lima', 'Pirassununga'),
  pessoa('ana', 'Ana Prado', 'Pirassununga'),
  pessoa('caio', 'Caio Nunes', 'Descalvado'),
  pessoa('zeca', 'Zeca Antigo', 'Descalvado', { ativo: false }),
];

// ============================================================
// ANTES DE PUBLICAR
// ============================================================

test('convite certo passa', () => {
  expect(problemaDoConvite(['SIM', 'NÃO'], AMANHA, AGORA)).toBeNull();
  expect(problemaDoConvite(['QUERO', 'NÃO QUERO', 'TALVEZ', 'JÁ TENHO'], AMANHA, AGORA)).toBeNull();
});

test('opções: de 2 a 4, sem vazias, sem repetidas, que caibam no botão', () => {
  expect(problemaDoConvite(['SIM', '  '], AMANHA, AGORA)).toContain('pelo menos 2');
  expect(problemaDoConvite(['A', 'B', 'C', 'D', 'E'], AMANHA, AGORA)).toContain('No máximo 4');
  // "sim" e "SIM" são o mesmo botão para quem lê
  expect(problemaDoConvite(['SIM', 'sim '], AMANHA, AGORA)).toContain('repetida');
  expect(problemaDoConvite(['SIM', 'X'.repeat(31)], AMANHA, AGORA)).toContain('passa de 30');
  expect(problemaDoConvite(['SIM', 'X'.repeat(30)], AMANHA, AGORA)).toBeNull();
});

test('prazo: obrigatório e à frente de agora', () => {
  expect(problemaDoConvite(['SIM', 'NÃO'], null, AGORA)).toContain('Escolha o prazo');
  expect(problemaDoConvite(['SIM', 'NÃO'], 'lixo', AGORA)).toContain('Escolha o prazo');
  expect(problemaDoConvite(['SIM', 'NÃO'], AGORA.toISOString(), AGORA)).toContain('já passou');
  expect(problemaDoConvite(['SIM', 'NÃO'], '2026-12-10T15:01:00.000Z', AGORA)).toBeNull();
});

test('opções gravadas sem espaço sobrando', () => {
  expect(limparOpcoes(['  NÃO   QUERO ', '', 'SIM'])).toEqual(['NÃO QUERO', 'SIM']);
});

test('o prazo do formulário é hora de Brasília, qualquer que seja o fuso do aparelho', () => {
  expect(prazoDoFormulario('2026-12-11', '18:00')).toBe(AMANHA);
  expect(prazoDoFormulario('2026-12-11', '')).toBeNull();
  expect(prazoDoFormulario('', '18:00')).toBeNull();
});

test('prazo encerrado só depois do instante', () => {
  const p = convite();
  expect(prazoEncerrado(p, new Date(AMANHA))).toBe(false);
  expect(prazoEncerrado(p, new Date(new Date(AMANHA).getTime() + 1))).toBe(true);
});

test('é convite quem tem ao menos 2 opções', () => {
  expect(ehConvite(convite())).toBe(true);
  expect(ehConvite(convite({ opcoesResposta: undefined }))).toBe(false);
  expect(ehConvite(convite({ opcoesResposta: ['SIM'] }))).toBe(false);
});

test('o recado do chat diz quem pede e até quando', () => {
  expect(textoDoConvite(convite(), 'Daniela Rocha')).toBe(
    '📩 Confraternização 2026\nDaniela Rocha pediu sua resposta.\nResponda até sex, 11/12 às 18:00.'
  );
});

// ============================================================
// A LISTA DE PRESENÇA
// ============================================================

const respondido = convite({
  respostas: [
    { colaboradorId: 'caio', resposta: 'SIM', respondidoEm: '2026-12-10T13:05:00.000Z' },
    { colaboradorId: 'ana', resposta: 'SIM', respondidoEm: '2026-12-10T13:00:00.000Z' },
    { colaboradorId: 'bia', resposta: 'NÃO', respondidoEm: '2026-12-10T13:10:00.000Z' },
  ],
});

test('minha resposta', () => {
  expect(minhaResposta(respondido, 'bia')).toBe('NÃO');
  expect(minhaResposta(respondido, 'dani')).toBeNull();
});

test('resumo: por opção, sem a autora, sem quem saiu, em ordem de nome', () => {
  const r = resumoDasRespostas(respondido, rede);
  expect(r.alvo.map((c) => c.id).sort()).toEqual(['ana', 'bia', 'caio']);
  expect(r.porOpcao.map((o) => [o.opcao, o.pessoas.map((c) => c.id)])).toEqual([
    ['SIM', ['ana', 'caio']],
    ['NÃO', ['bia']],
  ]);
  expect(r.semResposta).toEqual([]);
});

test('resposta de quem o convite não alcança mais não entra na lista', () => {
  // Só Descalvado: Ana respondeu quando era de lá, mas hoje está em Pirassununga
  const soDescalvado = convite({
    destinos: [{ alcance: 'loja', valor: 'Descalvado' }],
    respostas: [{ colaboradorId: 'ana', resposta: 'SIM', respondidoEm: '2026-12-10T13:00:00.000Z' }],
  });
  const r = resumoDasRespostas(soDescalvado, rede);
  expect(r.porOpcao[0].pessoas).toEqual([]);
  expect(r.semResposta.map((c) => c.id)).toEqual(['caio']);
});

test('planilha: todos que o convite alcança, por loja e nome, com "Sem resposta"', () => {
  const meio = convite({ respostas: [respondido.respostas![0]] });
  const linhas = linhasDaPlanilha(meio, rede);
  expect(linhas.map((l) => [l.Loja, l.Nome, l.Resposta])).toEqual([
    ['Descalvado', 'Caio Nunes', 'SIM'],
    ['Pirassununga', 'Ana Prado', 'Sem resposta'],
    ['Pirassununga', 'Beatriz Lima', 'Sem resposta'],
  ]);
  // hora de Brasília, não a do servidor
  expect(linhas[0]['Respondido em']).toBe('10/12/2026, 10:05');
  expect(linhas[1]['Respondido em']).toBe('');
});

test('nome do arquivo sem o que o Windows recusa', () => {
  expect(nomeDaPlanilha('Confraternização 2026')).toBe('Lista - Confraternização 2026.xlsx');
  expect(nomeDaPlanilha('Festa: 12/12?')).toBe('Lista - Festa 1212.xlsx');
});
