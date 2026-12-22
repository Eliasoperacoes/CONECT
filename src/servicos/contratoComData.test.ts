/**
 * O CONTRATO TEM DATA (Elias, 22/12/2026).
 *
 * O Isaac saiu do estágio (E3, 5h) para auxiliar de estoque em 16/12. O RH
 * mudou a ficha, e o espelho INTEIRO dele passou a ser contado como de
 * efetivo. Aqui: a ficha de cada dia (`fichaNaData`), a troca que guarda o
 * contrato de antes (`trocarContrato`), a conta do dia e o cadastro que
 * grava o histórico. Dados INVENTADOS.
 */
import { test, expect, describe, beforeEach } from 'bun:test';

class ArmazenamentoFalso {
  private dados = new Map<string, string>();
  get length() { return this.dados.size; }
  key(i: number) { return [...this.dados.keys()][i] ?? null; }
  getItem(k: string) { return this.dados.has(k) ? this.dados.get(k)! : null; }
  setItem(k: string, v: string) { this.dados.set(k, String(v)); }
  removeItem(k: string) { this.dados.delete(k); }
  clear() { this.dados.clear(); }
}
(globalThis as any).localStorage = new ArmazenamentoFalso();

const {
  fichaNaData,
  trocarContrato,
  mudouOContrato,
  turnoDe,
  minutosDeDiaUtilDe,
  trabalhaNoSabado,
  temIntervaloNoDia,
  cargaSemanalDe,
  compensacaoDoSabadoDe,
} = await import('../tipos');
const { bancoDados } = await import('./bancoDados');

const ESTAGIO = { ate: '2026-12-15', cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' };
/** Como a ficha do Isaac ficou: estoquista no B desde 16/12, estagiário E3 até 15/12. */
const ISAAC = { id: 'isaac', cargo: 'Auxiliar de Estoque', setor: 'Estoque', turno: 'B', contratosAnteriores: [ESTAGIO] };

describe('a ficha de cada dia', () => {
  test('até o `ate`, inclusive, o contrato de antes; depois, o de hoje; sem data, o de hoje', () => {
    expect(fichaNaData(ISAAC, '2026-12-15')).toMatchObject({ cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' });
    expect(fichaNaData(ISAAC, '2026-11-03')?.turno).toBe('E3');
    expect(fichaNaData(ISAAC, '2026-12-16')).toBe(ISAAC);
    expect(fichaNaData(ISAAC, undefined)).toBe(ISAAC);
  });

  test('a ficha devolvida não traz o histórico: pedir de novo não muda nada', () => {
    const antes = fichaNaData(ISAAC, '2026-12-01')!;
    expect(antes.contratosAnteriores).toBeUndefined();
    expect(fichaNaData(antes, '2026-12-20')).toEqual(antes);
  });

  test('com dois contratos de antes, cada dia acha o seu', () => {
    const c = { ...ISAAC, contratosAnteriores: [ESTAGIO, { ate: '2026-10-31', cargo: 'Jovem aprendiz', setor: 'Estágio', turno: 'E1' }] };
    expect(fichaNaData(c, '2026-10-31')?.turno).toBe('E1');
    expect(fichaNaData(c, '2026-11-01')?.turno).toBe('E3');
    expect(fichaNaData(c, '2026-12-16')?.turno).toBe('B');
  });
});

describe('a conta do dia usa o contrato do dia (o espelho do Isaac)', () => {
  test('o turno e a jornada: E3 de 5h até 15/12; B de 8h24 desde 16/12', () => {
    expect(turnoDe(ISAAC, '2026-12-10').chave).toBe('E3');
    expect(minutosDeDiaUtilDe(ISAAC, '2026-12-10')).toBe(300);
    expect(turnoDe(ISAAC, '2026-12-16').chave).toBe('B');
    expect(minutosDeDiaUtilDe(ISAAC, '2026-12-16')).toBe(504);
  });

  test('o que a ficha de hoje escreve não vaza para os dias de antes', () => {
    // Hoje: carga própria de 4h, sem sábado, com intervalo, semana de 20h.
    // Antes (até 15/12, turno A): nada disso escrito — vale o turno do dia.
    const hoje = {
      cargo: 'Meio período', setor: 'Balcão', turno: 'B',
      cargaHorariaDiariaMinutos: 240, trabalhaSabado: false, temIntervalo: true, cargaSemanalMinutos: 1200,
      contratosAnteriores: [{ ate: '2026-12-15', cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' }],
    };
    expect(minutosDeDiaUtilDe(hoje, '2026-12-10')).toBe(300);
    expect(minutosDeDiaUtilDe(hoje, '2026-12-16')).toBe(240);
    expect(trabalhaNoSabado(hoje, '2026-12-12')).toBe(true);
    expect(trabalhaNoSabado(hoje, '2026-12-19')).toBe(false);
    expect(temIntervaloNoDia(hoje, '2026-12-10')).toBe(false);
    expect(cargaSemanalDe(hoje, '2026-12-10')).toBe(300 * 5 + 240);
    expect(cargaSemanalDe(hoje, '2026-12-16')).toBe(1200);
    // Novembro, turno A sem carga própria: os 10 min de compensação voltam
    const comA = { ...hoje, contratosAnteriores: [{ ate: '2026-12-15', cargo: 'Balconista', setor: 'Balcão', turno: 'A' }] };
    expect(compensacaoDoSabadoDe(comA, '2026-11-10')).toBe(10);
  });

  test('o sábado, o intervalo e a semana também', () => {
    // O E3 vem ao sábado e não tem almoço batido; o B do estoque, ao contrário
    expect(trabalhaNoSabado(ISAAC, '2026-12-12')).toBe(true);
    expect(temIntervaloNoDia(ISAAC, '2026-12-10')).toBe(false);
    expect(temIntervaloNoDia(ISAAC, '2026-12-16')).toBe(true);
    expect(cargaSemanalDe(ISAAC, '2026-12-10')).toBe(300 * 5 + 240);
  });
});

describe('a troca de contrato', () => {
  const ATUAL = { cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' };

  test('a primeira mudança guarda o de antes até a véspera', () => {
    expect(trocarContrato(ATUAL, '2026-12-16')).toEqual([
      {
        ate: '2026-12-15', cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3',
        cargaHorariaDiariaMinutos: undefined, cargaSemanalMinutos: undefined, trabalhaSabado: undefined,
        temIntervalo: undefined, horarioProprio: undefined,
      },
    ]);
  });

  test('mudar de novo no mesmo dia em que o atual começou é correção: o histórico não cresce', () => {
    expect(trocarContrato(ISAAC, '2026-12-16')).toEqual([ESTAGIO]);
  });

  test('uma mudança mais tarde guarda o atual até a véspera dela', () => {
    const h = trocarContrato(ISAAC, '2027-02-01');
    expect(h.map((c) => [c.ate, c.turno])).toEqual([['2026-12-15', 'E3'], ['2027-01-31', 'B']]);
  });

  test('corrigir para uma data anterior encurta o contrato de antes, sem apagá-lo', () => {
    // O estágio ia até 15/12; a mudança passa a valer desde 10/12
    const h = trocarContrato(ISAAC, '2026-12-10');
    expect(h.map((c) => [c.ate, c.turno])).toEqual([['2026-12-09', 'E3']]);
  });

  test('o que mudou e o que não mudou', () => {
    expect(mudouOContrato(ATUAL, { cargo: 'Auxiliar de Estoque' })).toBe(true);
    expect(mudouOContrato(ATUAL, { turno: 'E2' })).toBe(true);
    expect(mudouOContrato({ ...ATUAL, cargaHorariaDiariaMinutos: null as any }, { cargaHorariaDiariaMinutos: undefined })).toBe(false);
    expect(mudouOContrato(ATUAL, { cargo: 'Estagiário(a) ' })).toBe(false);
    expect(mudouOContrato(ATUAL, {})).toBe(false);
  });
});

describe('o cadastro grava o histórico', () => {
  const pessoa = (id: string, setor: string, nivel: number, extra: object = {}) => ({
    id, nome: id, login: id, cargo: 'x', setor, loja: 'Pirassununga', nivel,
    foto: '', presenca: 'disponivel', vistoPorUltimo: '', ativo: true, ...extra,
  });

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      'conecta_v4_colaboradores',
      JSON.stringify([
        pessoa('dani', 'RH', 4),
        pessoa('isaac', 'Estágio', 1, { cargo: 'Estagiário(a)', turno: 'E3' }),
      ])
    );
    localStorage.setItem('conecta_v4_colaborador_atual', 'dani');
  });

  const fichaDoIsaac = () => bancoDados.obterColaboradorPorId('isaac')!;

  test('com a data, o contrato de antes fica até a véspera', async () => {
    const r = await bancoDados.atualizarColaborador(
      'isaac',
      { cargo: 'Auxiliar de Estoque', setor: 'Estoque' as any, turno: 'B' },
      { contratoValeDesde: '2026-12-16' }
    );
    expect(r.sucesso).toBe(true);
    expect(fichaDoIsaac().turno).toBe('B');
    expect(fichaDoIsaac().contratosAnteriores?.map((c) => [c.ate, c.cargo, c.turno])).toEqual([['2026-12-15', 'Estagiário(a)', 'E3']]);
    expect(turnoDe(fichaDoIsaac(), '2026-12-10').chave).toBe('E3');
  });

  test('sem a data, é correção: não guarda histórico', async () => {
    await bancoDados.atualizarColaborador('isaac', { cargo: 'Auxiliar de Estoque', setor: 'Estoque' as any, turno: 'B' });
    expect(fichaDoIsaac().contratosAnteriores).toBeUndefined();
  });

  test('mudar só o contato não mexe no contrato, mesmo com data', async () => {
    await bancoDados.atualizarColaborador('isaac', { telefone: '19 1234' }, { contratoValeDesde: '2026-12-16' });
    expect(fichaDoIsaac().contratosAnteriores).toBeUndefined();
  });
});

describe('a linha do banco', () => {
  test('ida e volta guardam o contrato, inclusive o horário próprio; o torto fica de fora', async () => {
    const { paraLinhaContratosAnteriores, deLinhaContratosAnteriores, paraColaboradorDaLinha } = await import('./linhasDoBanco');
    const contratos = [
      { ate: '2026-10-31', cargo: 'Balconista', setor: 'Balcão', turno: 'P', cargaHorariaDiariaMinutos: 240, trabalhaSabado: false,
        horarioProprio: { entrada: '08:00', saida: '12:00' } },
      { ate: '2026-12-15', cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' },
    ];
    const linha = paraLinhaContratosAnteriores(contratos)!;
    expect(linha[0]).toMatchObject({ carga_horaria_diaria_minutos: 240, trabalha_sabado: false, horario_proprio: { entrada: '08:00', saida: '12:00' } });
    expect(deLinhaContratosAnteriores(linha)).toEqual(contratos as any);
    // Sem `ate` não se sabe até quando valeu; lista vazia é nenhum histórico
    expect(deLinhaContratosAnteriores([{ cargo: 'x', setor: 'y' } as any, linha[1]])).toEqual([contratos[1]] as any);
    expect(deLinhaContratosAnteriores([])).toBeUndefined();
    expect(paraLinhaContratosAnteriores([])).toBeNull();
    // E a ficha que chega do banco já traz o histórico
    expect(paraColaboradorDaLinha({ id: 'i', contratos_anteriores: linha } as any, '').contratosAnteriores).toEqual(contratos as any);
  });
});
