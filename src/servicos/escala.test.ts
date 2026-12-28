/**
 * A ESCALA DA REDE (escala.ts): o que cada dia prevê pela planilha da Dani.
 *
 * A regra foi conferida contra as abas "Horas" das planilhas reais de
 * Pirassununga e Porto Ferreira (572 semanas, todas iguais), fora do
 * repositório. Aqui, os mesmos casos com dados INVENTADOS.
 */
import { test, expect, describe } from 'bun:test';
import {
  abonoDaSemana,
  diaNoPadrao,
  jornadaDaEscala,
  lerCodigoDaPlanilha,
  lerHorarioDaPlanilha,
  segundaDaSemana,
  semanaComSabado,
  type CodigoDaEscala,
  type DiaDaEscala,
  type PessoaNaEscala,
} from './escala';

const HORARIO = { entrada: '07:30', saida: '17:30', intervaloSaida: '12:36', intervaloRetorno: '14:12' };
const rodizio: PessoaNaEscala = { colaboradorId: 'ana', fazRodizio: true, horario: HORARIO };
const semRodizio: PessoaNaEscala = { colaboradorId: 'bia', fazRodizio: false, horario: HORARIO };

/** Uma semana de segunda a sábado, a partir de uma segunda, com os códigos dados. */
const semana = (segunda: string, codigos: CodigoDaEscala[]): DiaDaEscala[] =>
  codigos.map((codigo, i) => {
    const [a, m, d] = segunda.split('-').map(Number);
    const dia = new Date(Date.UTC(a, m - 1, d + i)).toISOString().slice(0, 10);
    return { colaboradorId: 'x', dia, codigo };
  });

const T = 'trabalha' as const, F = 'folga' as const, M = 'meio_periodo' as const, H = 'feriado' as const;

describe('ler a planilha', () => {
  test('os códigos das duas planilhas (rodízio e 5x2), com e sem acento e caixa', () => {
    const casos: [string, CodigoDaEscala | null][] = [
      ['Trabalha', 'trabalha'], ['T', 'trabalha'], ['Folga', 'folga'], ['FOLGA', 'folga'],
      ['8h às 12h', 'meio_periodo'], ['08h00 - 12h00', 'meio_periodo'], ['Férias', 'ferias'],
      ['Falta', 'falta'], ['FALTA', 'falta'], ['Não se aplica', 'nao_se_aplica'],
      ['Natal', 'feriado'], ['ANO NOVO', 'feriado'], ['Carnaval', 'feriado'], ['Domingo', null], ['', null],
    ];
    for (const [texto, codigo] of casos) expect([texto, lerCodigoDaPlanilha(texto)]).toEqual([texto, codigo]);
    expect(() => lerCodigoDaPlanilha('Plantão')).toThrow(/desconhecido/);
  });

  test('o horário: quatro horas com almoço, duas sem almoço; "cobre quem folga" não tem horário', () => {
    expect(lerHorarioDaPlanilha('07h30 – 17h30\nalmoço 12h36 – 14h12\nsemana c/ sábado: 12h36-13h36')).toEqual(HORARIO);
    expect(lerHorarioDaPlanilha('8h às 18h | almoço 11h às 12h36')).toEqual({
      entrada: '08:00', saida: '18:00', intervaloSaida: '11:00', intervaloRetorno: '12:36',
    });
    expect(lerHorarioDaPlanilha('7h30 às 13h30\nsem almoço')).toEqual({ entrada: '07:30', saida: '13:30' });
    expect(lerHorarioDaPlanilha('cobre quem folga\nalmoço o de quem folga')).toBeNull();
    // O almoço da semana com sábado não é o almoço do dia: sem almoço próprio, não há horário
    expect(lerHorarioDaPlanilha('8h às 18h\nsemana c/ sábado: 11h-12h')).toBeNull();
  });
});

describe('o dia', () => {
  test('dia útil: o horário da pessoa, 8h24', () => {
    const dias = semana('2027-01-04', [T, T, T, T, T, F]);
    expect(jornadaDaEscala(rodizio, dias, '2027-01-05')).toEqual({ codigo: 'trabalha', horario: HORARIO, previstoMinutos: 504 });
    expect(semanaComSabado(dias, '2027-01-05')).toBe(false);
  });

  test('semana com sábado: quem faz rodízio volta do almoço 36 min antes (9h); o sábado é 8h às 12h', () => {
    const dias = semana('2027-01-04', [F, T, T, T, T, T]);
    expect(jornadaDaEscala(rodizio, dias, '2027-01-05')).toEqual({
      codigo: 'trabalha', horario: { ...HORARIO, intervaloRetorno: '13:36' }, previstoMinutos: 540,
    });
    expect(jornadaDaEscala(rodizio, dias, '2027-01-09')).toEqual({
      codigo: 'trabalha', horario: { entrada: '08:00', saida: '12:00' }, previstoMinutos: 240,
    });
    expect(jornadaDaEscala(rodizio, dias, '2027-01-04')).toEqual({ codigo: 'folga', horario: null, previstoMinutos: 0 });
    // Quem não faz rodízio não encurta o almoço
    expect(jornadaDaEscala(semRodizio, dias, '2027-01-05')?.previstoMinutos).toBe(504);
  });

  test('o sábado de turma reduzida ("8h às 12h") também faz a semana de 9h', () => {
    const dias = semana('2026-12-21', [T, T, T, F, H, M]);
    expect(semanaComSabado(dias, '2026-12-21')).toBe(true);
    expect(jornadaDaEscala(rodizio, dias, '2026-12-21')?.previstoMinutos).toBe(540);
  });

  test('meio período em dia útil prevê 4h para todos, com ou sem rodízio (Elias, 28/12/2026)', () => {
    const dias = semana('2026-12-28', [T, T, T, M, H, F]);
    expect(jornadaDaEscala(semRodizio, dias, '2026-12-31')).toEqual({
      codigo: 'meio_periodo', horario: { entrada: '08:00', saida: '12:00' }, previstoMinutos: 240,
    });
    expect(jornadaDaEscala(rodizio, dias, '2026-12-31')?.previstoMinutos).toBe(240);
  });

  test('quem não faz rodízio: a folga em dia útil desconta o que o dia valia — o dia inteiro, ou as 4h da véspera', () => {
    const comFolga = semana('2026-12-21', [F, T, T, F, H, F]);
    const vespera = (d: string) => (d === '2026-12-24' ? 240 : null);
    // Dia comum: o dia inteiro
    expect(jornadaDaEscala(semRodizio, comFolga, '2026-12-21', vespera)).toEqual({ codigo: 'folga', horario: null, previstoMinutos: 504 });
    // Véspera de 4h no calendário: só as 4h
    expect(jornadaDaEscala(semRodizio, comFolga, '2026-12-24', vespera)).toEqual({ codigo: 'folga', horario: null, previstoMinutos: 240 });
    // O sábado de folga não é dia útil: zero para todos
    expect(jornadaDaEscala(semRodizio, comFolga, '2026-12-26', vespera)?.previstoMinutos).toBe(0);
    // Quem faz rodízio: folga não desconta nada, véspera ou não
    expect(jornadaDaEscala(rodizio, comFolga, '2026-12-24', vespera)?.previstoMinutos).toBe(0);
  });

  test('feriado, férias, falta e "não se aplica" não preveem nada; dia fora da escala é nulo', () => {
    const dias = semana('2027-01-04', ['feriado', 'ferias', 'falta', 'nao_se_aplica', T, F]);
    for (const dia of ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']) {
      expect(jornadaDaEscala(semRodizio, dias, dia)).toMatchObject({ horario: null, previstoMinutos: 0 });
    }
    expect(jornadaDaEscala(rodizio, dias, '2027-02-01')).toBeNull();
  });

  test('o calendário vence o código: "Trabalha" num feriado é feriado', () => {
    const dias = semana('2027-02-08', [T, T, T, T, F, T]);
    const carnaval = (d: string) => (d === '2027-02-09' ? 0 : null);
    expect(jornadaDaEscala(rodizio, dias, '2027-02-09', carnaval)).toEqual({ codigo: 'feriado', horario: null, previstoMinutos: 0 });
    expect(jornadaDaEscala(rodizio, dias, '2027-02-09')?.previstoMinutos).toBe(540);
  });
});

describe('o abono da semana (quem faz rodízio)', () => {
  test('semana com sábado: 4 dias de 9h + 4h = 40h, abona 2h', () => {
    expect(abonoDaSemana(rodizio, semana('2027-01-04', [F, T, T, T, T, T]), '2027-01-04')).toBe(120);
  });

  test('sábado trabalhado sem folga na semana: passou da jornada, o abono é zero (nunca negativo)', () => {
    expect(abonoDaSemana(rodizio, semana('2027-01-04', [T, T, T, T, T, T]), '2027-01-04')).toBe(0);
  });

  test('semana sem sábado: 42h cheias, nada a abonar', () => {
    expect(abonoDaSemana(rodizio, semana('2027-01-04', [T, T, T, T, T, F]), '2027-01-04')).toBe(0);
  });

  test('semana do Natal sem sábado: 3 × 8h24 + 4h contra 33h36 = 4h24', () => {
    expect(abonoDaSemana(rodizio, semana('2026-12-21', [T, T, T, M, H, F]), '2026-12-21')).toBe(264);
  });

  test('semana do Ano Novo com o sábado reduzido: 3 × 9h + 4h contra 33h36 = 2h36', () => {
    expect(abonoDaSemana(rodizio, semana('2026-12-28', [T, T, T, F, H, M]), '2026-12-28')).toBe(156);
  });

  test('Carnaval trabalhado: o feriado sai da jornada e não conta como dia útil (2h36)', () => {
    const dias = semana('2027-02-08', [T, T, T, T, F, T]);
    expect(abonoDaSemana(rodizio, dias, '2027-02-08', (d) => (d === '2027-02-09' ? 0 : null))).toBe(156);
  });

  test('férias a semana toda: nada a abonar; quem não faz rodízio nunca tem abono', () => {
    expect(abonoDaSemana(rodizio, semana('2027-01-04', ['ferias', 'ferias', 'ferias', 'ferias', 'ferias', 'ferias']), '2027-01-04')).toBe(0);
    expect(abonoDaSemana(semRodizio, semana('2027-01-04', [F, T, T, T, T, T]), '2027-01-04')).toBe(0);
  });

  test('a semana vai de segunda a domingo', () => {
    expect(['2026-12-14', '2026-12-19', '2026-12-20', '2026-12-21'].map(segundaDaSemana)).toEqual([
      '2026-12-14', '2026-12-14', '2026-12-14', '2026-12-21',
    ]);
  });
});

describe('o padrão de quem não faz rodízio (a 5x2 não tem planilha mensal)', () => {
  test('sem linha importada: segunda a sexta trabalha no horário da pessoa, sábado folga, domingo fora', () => {
    // 01/03/2027 é segunda
    const dias = ['2027-03-01', '2027-03-05', '2027-03-06', '2027-03-07'].map((d) => jornadaDaEscala(semRodizio, [], d));
    expect(dias.map((j) => j && [j.codigo, j.previstoMinutos])).toEqual([['trabalha', 504], ['trabalha', 504], ['folga', 0], null]);
    expect(dias[0]?.horario).toEqual(HORARIO);
  });

  test('o dia importado vence o padrão', () => {
    const importado: DiaDaEscala[] = [{ colaboradorId: 'bia', dia: '2027-03-03', codigo: 'ferias' }];
    expect(jornadaDaEscala(semRodizio, importado, '2027-03-03')?.codigo).toBe('ferias');
  });

  test('quem faz rodízio não tem padrão, e nada vale antes de 14/12/2026', () => {
    expect(jornadaDaEscala(rodizio, [], '2027-03-01')).toBeNull();
    expect(diaNoPadrao(semRodizio, '2026-12-11')).toBeNull();
    expect(diaNoPadrao(semRodizio, '2026-12-14')?.codigo).toBe('trabalha');
  });

  test('o feriado vence o padrão, como vence a planilha', () => {
    expect(jornadaDaEscala(semRodizio, [], '2027-03-01', (d) => (d === '2027-03-01' ? 0 : null))?.codigo).toBe('feriado');
  });
});

describe('14/12/2026: a escala vale, mas o almoço ainda era de 1h30 (Elias, 22/12/2026)', () => {
  // O almoço de 1h36 começou em 15/12. A planilha escreve o horário de hoje
  // (8h24); contar o 14/12 por ele deu 504 onde o dia tinha 510.
  const dias = semana('2026-12-14', [T, T, T, T, T, F]);

  test('em 14/12 o dia útil é de 8h30 (volta do almoço 6 min antes); em 15/12 já é 8h24', () => {
    expect(jornadaDaEscala(rodizio, dias, '2026-12-14')).toEqual({
      codigo: 'trabalha', horario: { ...HORARIO, intervaloRetorno: '14:06' }, previstoMinutos: 510,
    });
    expect(jornadaDaEscala(rodizio, dias, '2026-12-15')?.previstoMinutos).toBe(504);
    // O padrão de quem não faz rodízio, também
    expect(jornadaDaEscala(semRodizio, [], '2026-12-14')?.previstoMinutos).toBe(510);
    expect(jornadaDaEscala(semRodizio, [], '2026-12-15')?.previstoMinutos).toBe(504);
  });

  test('horário de outro tamanho que 8h24 (próprio da planilha) não muda', () => {
    const proprio = { entrada: '08:00', saida: '18:00', intervaloSaida: '12:00', intervaloRetorno: '13:00' };
    expect(jornadaDaEscala({ ...semRodizio, horario: proprio }, [], '2026-12-14')?.previstoMinutos).toBe(540);
    const direto = { entrada: '08:00', saida: '14:00' };
    expect(jornadaDaEscala({ ...semRodizio, horario: direto }, [], '2026-12-14')?.previstoMinutos).toBe(360);
    // 7h54 com almoço de 2h06: não é o 8h24 da rede
    const seteE54 = { entrada: '08:00', saida: '18:00', intervaloSaida: '10:54', intervaloRetorno: '13:00' };
    expect(jornadaDaEscala({ ...semRodizio, horario: seteE54 }, [], '2026-12-14')?.horario).toEqual(seteE54);
    // Nem com a entrada fora da meia hora: só o 8h24 perdeu os 6 min
    const entra0806 = { entrada: '08:06', saida: '18:00', intervaloSaida: '11:00', intervaloRetorno: '13:00' };
    expect(jornadaDaEscala({ ...semRodizio, horario: entra0806 }, [], '2026-12-14')?.previstoMinutos).toBe(474);
  });

  test('8h24 com almoço de 1h30: a ponta fora da meia hora volta em 14/12 (Descalvado e Palmeiras)', () => {
    const em14 = (h: typeof HORARIO) => jornadaDaEscala({ ...semRodizio, horario: h }, [], '2026-12-14');
    const em15 = (h: typeof HORARIO) => jornadaDaEscala({ ...semRodizio, horario: h }, [], '2026-12-15');
    // Entrada 08:36 (turno D era 08:30)
    const d = { entrada: '08:36', saida: '18:30', intervaloSaida: '11:00', intervaloRetorno: '12:30' };
    expect(em14(d)).toEqual({ codigo: 'trabalha', horario: { ...d, entrada: '08:30' }, previstoMinutos: 510 });
    expect(em15(d)?.previstoMinutos).toBe(504);
    // Saída 17:54 (turno C era 18:00)
    const c = { entrada: '08:00', saida: '17:54', intervaloSaida: '12:30', intervaloRetorno: '14:00' };
    expect(em14(c)).toEqual({ codigo: 'trabalha', horario: { ...c, saida: '18:00' }, previstoMinutos: 510 });
    // Volta do almoço às 13:06 (almoço de 2h06)
    const r = { entrada: '08:00', saida: '18:30', intervaloSaida: '11:00', intervaloRetorno: '13:06' };
    expect(em14(r)).toEqual({ codigo: 'trabalha', horario: { ...r, intervaloRetorno: '13:00' }, previstoMinutos: 510 });
    expect(em15(r)?.horario).toEqual(r);
  });

  test('na semana com sábado, o 14/12 encurta 36 min a partir do almoço de 1h30', () => {
    const comSabado = semana('2026-12-14', [T, F, T, T, T, T]);
    expect(jornadaDaEscala(rodizio, comSabado, '2026-12-14')?.previstoMinutos).toBe(546);
    expect(jornadaDaEscala(rodizio, comSabado, '2026-12-16')?.previstoMinutos).toBe(540);
  });

  test('o abono da semana de 14/12 não muda: a jornada do dia sobe junto com o previsto', () => {
    expect(abonoDaSemana(rodizio, semana('2026-12-14', [T, T, T, T, T, F]), '2026-12-14')).toBe(0);
    expect(abonoDaSemana(rodizio, semana('2026-12-14', [T, F, T, T, T, T]), '2026-12-14')).toBe(120);
    expect(abonoDaSemana(rodizio, semana('2026-12-14', [F, T, T, T, T, T]), '2026-12-14')).toBe(120);
  });
});
