/**
 * A ESCALA DENTRO DA APURAÇÃO (Elias, 21/12/2026): com a escala carregada,
 * o horário, as batidas esperadas e o previsto de cada dia saem dela; fora
 * dela, nada muda. Mesma montagem de `apuracaoDoDia.test.ts` (a fonte do
 * servidor, batidas em UTC). Dados INVENTADOS.
 */
import { test, expect, beforeEach, describe } from 'bun:test';
import { usarFonteDaApuracao, minutosEmBrasilia, jornadaDoDia, marcacoesEsperadas, horariosEsperadosDoDia, cargaPrevistaEmMinutos, decidirApuracao, decidirLevantamento } from './apuracaoDoDia';
import { registrarEscala, abonoDaSemanaDe, estaNaEscala } from './escalaVigente';
import { turnoDe } from '../tipos';
import type { CodigoDaEscala, DiaDaEscala } from './escala';

const pessoa = (id: string) =>
  ({
    id, nome: id, login: id, cargo: 'Balconista', setor: 'Balcão', loja: 'Pirassununga',
    nivel: 1, turno: 'A', ativo: true, foto: '', presenca: 'disponivel', vistoPorUltimo: '', criadoEm: '',
  }) as any;
const ANA = pessoa('ana'); // faz rodízio
const BIA = pessoa('bia'); // não faz rodízio

let batidas: any[] = [];
let feriados: any[] = [];
let ajustes: Record<string, any> = {};

const batida = (quem: string, data: string, tipo: string, hora: string) => {
  const [h, m] = hora.split(':').map(Number);
  const utc = new Date(`${data}T00:00:00.000Z`);
  utc.setUTCHours(h + 3, m);
  batidas.push({ id: `${quem}-${data}-${tipo}`, colaboradorId: quem, data, tipo, horario: utc.toISOString(), horaFormatada: hora });
};
const dia = (quem: string, data: string, horas: string[]) => {
  const tipos = horas.length === 4 ? ['entrada', 'saida_almoco', 'retorno_almoco', 'saida'] : ['entrada', 'saida'];
  horas.forEach((h, i) => batida(quem, data, tipos[i], h));
};

/** Uma semana de segunda a sábado para uma pessoa. */
const semana = (quem: string, segunda: string, codigos: CodigoDaEscala[]): DiaDaEscala[] =>
  codigos.map((codigo, i) => {
    const [a, m, d] = segunda.split('-').map(Number);
    return { colaboradorId: quem, dia: new Date(Date.UTC(a, m - 1, d + i)).toISOString().slice(0, 10), codigo };
  });

const HORARIO = { entrada: '07:30', saida: '17:30', intervaloSaida: '12:36', intervaloRetorno: '14:12' };
const T = 'trabalha' as const, F = 'folga' as const, M = 'meio_periodo' as const, H = 'feriado' as const;

beforeEach(() => {
  batidas = [];
  feriados = [];
  ajustes = {};
  usarFonteDaApuracao({
    colaborador: (id) => ({ ana: ANA, bia: BIA })[id as 'ana' | 'bia'],
    marcacoesDoDia: (id, data) => batidas.filter((b) => b.colaboradorId === id && b.data === data),
    situacaoDoDia: () => 'normal',
    feriadoEm: (data, loja) => feriados.find((f) => f.data === data && (!f.loja || f.loja === loja)),
    ajusteDoDia: (id, data) => ajustes[`${id}|${data}`] ?? null,
    batePonto: () => true,
    hoje: () => '2027-03-01',
    minutosDoHorario: minutosEmBrasilia,
    tolerancias: () => ({ porMarcacao: 5, diaria: 10 }),
  });
  registrarEscala(
    [
      { colaboradorId: 'ana', fazRodizio: true, horario: HORARIO },
      { colaboradorId: 'bia', fazRodizio: false, horario: HORARIO },
    ],
    [
      // Semana de 04/01: Ana folga segunda e trabalha o sábado
      ...semana('ana', '2027-01-04', [F, T, T, T, T, T]),
      // Semana do Natal: Bia trabalha 24/12 das 8h às 12h e folga o sábado
      ...semana('bia', '2026-12-21', [T, T, T, M, H, F]),
      // Semana do Ano-Novo: Bia folga segunda (28/12) e a véspera (31/12)
      ...semana('bia', '2026-12-28', [F, T, T, F, H, F]),
      // Carnaval: a planilha escreve "Trabalha" na terça
      ...semana('ana', '2027-02-08', [T, T, T, T, F, T]),
    ]
  );
});

describe('quem faz rodízio', () => {
  test('dia útil da semana com sábado: horário da escala com almoço de 1h, 9h previstas, saldo zero', () => {
    dia('ana', '2027-01-05', ['07:30', '12:36', '13:36', '17:30']);
    const j = jornadaDoDia('ana', '2027-01-05');
    expect([j.minutosPrevistos, j.minutosTrabalhados, j.saldoMinutos]).toEqual([540, 540, 0]);
    expect(horariosEsperadosDoDia(ANA, '2027-01-05')).toEqual({
      entrada: 7 * 60 + 30, saida_almoco: 12 * 60 + 36, retorno_almoco: 13 * 60 + 36, saida: 17 * 60 + 30,
    });
    // O horário vem da escala, e não do turno A da ficha (almoço 12:30–14:06)
    expect(turnoDe(ANA, '2027-01-05')).toMatchObject({ chave: 'ESCALA', entrada: '07:30', intervalo: { saida: '12:36', retorno: '13:36' } });
  });

  test('a folga do rodízio não prevê nem espera nada; o sábado prevê 8h às 12h', () => {
    expect([cargaPrevistaEmMinutos(ANA, '2027-01-04'), marcacoesEsperadas('2027-01-04', ANA)]).toEqual([0, []]);
    expect([cargaPrevistaEmMinutos(ANA, '2027-01-09'), marcacoesEsperadas('2027-01-09', ANA)]).toEqual([240, ['entrada', 'saida']]);
    expect(horariosEsperadosDoDia(ANA, '2027-01-09')).toEqual({ entrada: 8 * 60, saida: 12 * 60 });
  });

  test('o abono da semana com sábado: 2h', () => {
    expect(abonoDaSemanaDe('ana', '2027-01-04')).toBe(120);
  });

  test('feriado fechado vence a escala: "Trabalha" no Carnaval não prevê nem espera nada', () => {
    feriados.push({ data: '2027-02-09', nome: 'Carnaval', minutosPrevistos: 0 });
    expect([cargaPrevistaEmMinutos(ANA, '2027-02-09'), marcacoesEsperadas('2027-02-09', ANA)]).toEqual([0, []]);
    // E o dia de 9h da semana continua: o sábado 13/02 é trabalhado
    expect(cargaPrevistaEmMinutos(ANA, '2027-02-10')).toBe(540);
  });
});

describe('quem não faz rodízio', () => {
  test('24/12 das 8h às 12h: espera entrada e saída, prevê 4h e fecha zerado (Elias, 28/12/2026)', () => {
    // Até 28/12 previa o dia inteiro, e as 4h24 iam de débito ao banco
    feriados.push({ data: '2026-12-24', nome: 'Véspera de Natal', minutosPrevistos: 240 });
    dia('bia', '2026-12-24', ['08:00', '12:00']);
    expect(marcacoesEsperadas('2026-12-24', BIA)).toEqual(['entrada', 'saida']);
    const j = jornadaDoDia('bia', '2026-12-24');
    expect([j.minutosPrevistos, j.minutosTrabalhados, j.saldoMinutos]).toEqual([240, 240, 0]);
    expect(abonoDaSemanaDe('bia', '2026-12-21')).toBe(0);
  });

  test('folga na véspera (31/12): desconta as 4h do dia, e não 8h24', () => {
    feriados.push({ data: '2026-12-31', nome: 'Véspera de Ano-Novo', minutosPrevistos: 240 });
    expect([cargaPrevistaEmMinutos(BIA, '2026-12-31'), marcacoesEsperadas('2026-12-31', BIA)]).toEqual([240, []]);
    // Sem a véspera no calendário, a folga em dia útil desconta o dia inteiro
    expect(cargaPrevistaEmMinutos(BIA, '2026-12-28')).toBe(504);
  });

  test('a hora extra na véspera conta simples: véspera não é feriado', () => {
    feriados.push({ data: '2026-12-24', nome: 'Véspera de Natal', minutosPrevistos: 240 });
    dia('bia', '2026-12-24', ['07:00', '12:30']);
    const j = jornadaDoDia('bia', '2026-12-24');
    expect(j.dobroDoFeriadoMinutos).toBe(0);
    expect(j.saldoMinutos).toBe(j.tolerancia.saldoApurado);
    expect(j.saldoMinutos).toBeGreaterThan(0);
  });

  test('o almoço não encurta: dia útil comum de 8h24', () => {
    expect(cargaPrevistaEmMinutos(BIA, '2026-12-22')).toBe(504);
    expect(turnoDe(BIA, '2026-12-22')).toMatchObject({ chave: 'ESCALA', intervalo: { retorno: '14:12' } });
  });
});

describe('fora da escala, nada muda', () => {
  test('dia sem escala: o turno da ficha (A) e o previsto de sempre', () => {
    expect(estaNaEscala('ana', '2027-03-02')).toBe(false);
    expect(turnoDe(ANA, '2027-03-02').chave).toBe('A');
    expect(horariosEsperadosDoDia(ANA, '2027-03-02')?.retorno_almoco).toBe(14 * 60 + 6);
  });

  test('feriado fechado fora da escala: como sempre, nenhuma batida e nada previsto', () => {
    feriados.push({ data: '2027-03-02', nome: 'Feriado inventado', minutosPrevistos: 0 });
    expect([cargaPrevistaEmMinutos(ANA, '2027-03-02'), marcacoesEsperadas('2027-03-02', ANA)]).toEqual([0, []]);
  });

  test('sem escala carregada, ninguém está nela', () => {
    registrarEscala([], []);
    expect(turnoDe(ANA, '2027-01-05').chave).toBe('A');
    expect(cargaPrevistaEmMinutos(ANA, '2027-01-04')).not.toBe(0);
    expect(abonoDaSemanaDe('ana', '2027-01-04')).toBeNull();
  });
});

describe('a 5x2 depois da última planilha: o padrão (Elias, 21/12/2026)', () => {
  test('dia útil sem linha importada: o horário da escala e 8h24, não o turno da ficha', () => {
    dia('bia', '2027-03-02', ['07:30', '12:36', '14:12', '17:30']);
    expect(estaNaEscala('bia', '2027-03-02')).toBe(true);
    expect(turnoDe(BIA, '2027-03-02')).toMatchObject({ chave: 'ESCALA', entrada: '07:30', intervalo: { retorno: '14:12' } });
    const j = jornadaDoDia('bia', '2027-03-02');
    expect([j.minutosPrevistos, j.minutosTrabalhados, j.saldoMinutos]).toEqual([504, 504, 0]);
  });

  test('o sábado é folga: nada previsto, nenhuma batida esperada', () => {
    expect([cargaPrevistaEmMinutos(BIA, '2027-03-06'), marcacoesEsperadas('2027-03-06', BIA)]).toEqual([0, []]);
  });

  test('feriado fechado continua vencendo o padrão', () => {
    feriados.push({ data: '2027-03-03', nome: 'Feriado inventado', minutosPrevistos: 0 });
    expect([cargaPrevistaEmMinutos(BIA, '2027-03-03'), marcacoesEsperadas('2027-03-03', BIA)]).toEqual([0, []]);
  });

  test('antes de 14/12/2026 vale o regime antigo; e quem faz rodízio não tem padrão', () => {
    expect(estaNaEscala('bia', '2026-12-11')).toBe(false);
    expect(turnoDe(BIA, '2026-12-11').chave).toBe('A');
    expect(estaNaEscala('ana', '2027-03-02')).toBe(false);
  });
});

describe('a reabertura de 14/12: o que a regra antiga lançou, refeito pela escala', () => {
  const faltaReaberta = (quem: string, data: string) => {
    ajustes[`${quem}|${data}`] = {
      id: `inc-${quem}-${data}`, colaboradorId: quem, data, tipo: 'dia_incompleto', minutos: 504,
      minutosTrabalhados: 0, minutosPrevistos: 504, estado: 'pendente', origem: 'pendencia',
      observacao: 'Reaberto: escala nova', criadoEm: '2026-12-15T06:00:00Z',
    };
  };
  const opcoes = { agora: '2026-12-21T20:00:00Z', novoId: () => 'novo' };

  test('falta lançada num dia útil que virou folga do rodízio: sai da fila com zero', () => {
    faltaReaberta('ana', '2027-01-04');
    // O levantamento não cria nem resolve: segue para a apuração do dia
    expect(decidirLevantamento(ANA, '2027-01-04', opcoes.agora).acao).toBe('nada');
    const d = decidirApuracao('ana', '2027-01-04', opcoes);
    expect(d.acao === 'gravar' && [d.ajuste.estado, d.ajuste.minutos, d.ajuste.origem]).toEqual(['aprovado', 0, 'tolerancia_automatica']);
  });

  test('falta lançada na folga da 5x2 em dia útil: vira débito do dia inteiro, para o líder confirmar', () => {
    registrarEscala(
      [{ colaboradorId: 'bia', fazRodizio: false, horario: HORARIO }],
      [{ colaboradorId: 'bia', dia: '2026-12-24', codigo: 'folga' }]
    );
    faltaReaberta('bia', '2026-12-24');
    const d = decidirApuracao('bia', '2026-12-24', opcoes);
    expect(d.acao === 'gravar' && [d.ajuste.tipo, d.ajuste.minutos, d.ajuste.estado, d.ajuste.observacao]).toEqual([
      'debito', 504, 'pendente', 'Reaberto: escala nova',
    ]);
  });
});
