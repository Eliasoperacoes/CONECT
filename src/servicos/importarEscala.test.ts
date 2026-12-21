/**
 * O IMPORTADOR DA ESCALA (scripts/importar-escala.ts), com planilhas
 * INVENTADAS montadas aqui nos dois formatos da Dani. O de verdade foi
 * conferido fora do repositório: 3.378 dias iguais à leitura independente.
 */
import { test, expect, describe } from 'bun:test';
import * as XLSX from 'xlsx';
import { datasDoCabecalho, lerPlanilha5x2, lerPlanilhaDeRodizio, montarSqlDaImportacao } from '../../scripts/importar-escala';

const livro = (abas: Record<string, unknown[][]>): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();
  for (const [nome, linhas] of Object.entries(abas)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome);
  // Ida e volta pelo formato do arquivo, como a planilha real chega
  return XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
};

const rodizio = livro({
  'Como ler': [['texto']],
  'Escala dezembro': [
    ['ESCALA DE DEZEMBRO'],
    ['Preencha aqui'],
    [],
    ['Nome', 'Horário', 'Seg\n28/12', 'Ter\n29/12', 'Qua\n30/12', 'Qui\n31/12', 'Sex\n01/01\nAno Novo', 'Sáb\n02/01', 'Dom\n03/01', 'Atenção', 'Faz rodízio\nde sábado?'],
    ['VENDEDORES · BALCÃO'],
    ['Ana', '07h30 – 17h30\nalmoço 12h36 – 14h12\nsemana c/ sábado: 12h36-13h36', 'Trabalha', 'Trabalha', 'Trabalha', 'Folga', 'Ano Novo', '8h às 12h', 'Domingo', null, 'Sim'],
    ['Bia', '8h às 18h\nalmoço 11h às 12h36', 'Trabalha', 'Trabalha', 'Trabalha', '8h às 12h', 'Ano Novo', 'Folga', 'Domingo', null, 'Não'],
    ['Trabalha', null, 'Dia de 9h (almoço de 1h)', 'Sábado 8h às 12h', '8h às 12h', 'Folga', 'Feriado', 'Domingo'],
  ],
  'Horas dezembro': [['não é escala']],
  'Escala janeiro': [
    [], [], [],
    ['Nome', 'Horário', 'Seg\n04/01', 'Ter\n05/01', 'Faz rodízio\nde sábado?'],
    ['Ana', '07h30 – 17h30\nalmoço 12h36 – 14h12', 'Folga', 'Trabalha', 'Sim'],
  ],
});

const cincoPorDois = livro({
  DEZEMBRO: [
    ['ESCALA – DEZEMBRO 2026'],
    ['NOME', 'HORÁRIO', 'ALMOÇO', 'SEMANA 28/12 A 02/01'],
    [null, null, null, 'SEG\n28/12', 'TER\n29/12', 'QUA\n30/12', 'QUI\n31/12', 'SEX\n01/01\nANO NOVO', 'SÁB\n02/01'],
    ['DESCALVADO'],
    ['CAIO', '08h00 - 17h54', '11h00 - 12h30', 'T', 'T', 'T', '08h00 - 12h00', 'ANO NOVO', 'FOLGA'],
  ],
});

describe('ler as planilhas', () => {
  test('o ano: o mês que volta (dezembro → janeiro) já é do ano seguinte', () => {
    expect(datasDoCabecalho(['Nome', 'Seg\n28/12', 'Sex\n01/01\nAno Novo', 'x'], 2026)).toEqual([null, '2026-12-28', '2027-01-01', null]);
  });

  test('rodízio: todas as abas de escala, setor e legenda de fora, rodízio pela coluna, domingo de fora', () => {
    const pessoas = lerPlanilhaDeRodizio(rodizio, 'Pirassununga', 2026);
    expect(pessoas.map((p) => [p.nome, p.fazRodizio, p.horario?.intervaloRetorno])).toEqual([
      ['Ana', true, '14:12'],
      ['Bia', false, '12:36'],
    ]);
    const ana = pessoas[0];
    expect(ana.dias).toEqual([
      { dia: '2026-12-28', codigo: 'trabalha' }, { dia: '2026-12-29', codigo: 'trabalha' }, { dia: '2026-12-30', codigo: 'trabalha' },
      { dia: '2026-12-31', codigo: 'folga' }, { dia: '2027-01-01', codigo: 'feriado' }, { dia: '2027-01-02', codigo: 'meio_periodo' },
      // A aba de janeiro, no ano seguinte
      { dia: '2027-01-04', codigo: 'folga' }, { dia: '2027-01-05', codigo: 'trabalha' },
    ]);
  });

  test('5x2: horário e almoço em colunas separadas, a linha da loja de fora', () => {
    const [caio, ...resto] = lerPlanilha5x2(cincoPorDois, 'Descalvado', 2026);
    expect(resto).toEqual([]);
    expect(caio).toMatchObject({ loja: 'Descalvado', nome: 'CAIO', fazRodizio: false, horario: { entrada: '08:00', saida: '17:54', intervaloSaida: '11:00', intervaloRetorno: '12:30' } });
    expect(caio.dias.map((d) => d.codigo)).toEqual(['trabalha', 'trabalha', 'trabalha', 'meio_periodo', 'feriado', 'folga']);
  });
});

describe('o SQL', () => {
  const planilha = [...lerPlanilhaDeRodizio(rodizio, 'Pirassununga', 2026), ...lerPlanilha5x2(cincoPorDois, 'Descalvado', 2026)];

  test('só quem está na ligação entra; o horário e o rodízio da ligação vencem os da planilha', () => {
    const r = montarSqlDaImportacao(planilha, [
      { loja: 'Pirassununga', nome: 'Ana', colaboradorId: 'colab-ana' },
      { loja: 'Descalvado', nome: 'CAIO', colaboradorId: 'colab-caio', fazRodizio: true, horario: { entrada: '08:30', saida: '18:30' } },
    ]);
    expect([r.pessoas, r.dias]).toEqual([2, 14]);
    expect(r.sql).toContain("('colab-ana', true, '07:30', '17:30', '12:36', '14:12', '2026-12-28')");
    expect(r.sql).toContain("('colab-caio', true, '08:30', '18:30', null, null, '2026-12-28')");
    // O horário vale do primeiro dia importado; o que a tela mudou dentro do período dá lugar à planilha
    expect(r.sql).toContain('on conflict (colaborador_id, desde) do update');
    expect(r.sql).toContain("and desde > '2026-12-28' and desde <= '2027-01-05'");
    expect(r.sql).not.toContain('Bia');
    expect(r.sql).toContain("where colaborador_id in ('colab-ana', 'colab-caio')\n   and dia between '2026-12-28' and '2027-01-05'");
    expect(r.sql).toMatch(/^begin;$/m);
    expect(r.sql).toMatch(/^commit;$/m);
    expect(r.sql.trim().endsWith(';')).toBe(true);
  });

  test('o que não fecha é recusado com o nome: fora da planilha, sem horário, ligado duas vezes', () => {
    expect(() => montarSqlDaImportacao(planilha, [{ loja: 'Pirassununga', nome: 'Zeca', colaboradorId: 'z' }])).toThrow(/não na planilha: Pirassununga · Zeca/);
    const semHorario = [{ ...planilha[0], horario: null }];
    expect(() => montarSqlDaImportacao(semHorario, [{ loja: 'Pirassununga', nome: 'Ana', colaboradorId: 'a' }])).toThrow(/Sem horário.*Ana/);
    expect(() =>
      montarSqlDaImportacao(planilha, [
        { loja: 'Pirassununga', nome: 'Ana', colaboradorId: 'mesmo' },
        { loja: 'Pirassununga', nome: 'Bia', colaboradorId: 'mesmo' },
      ])
    ).toThrow(/duas vezes: mesmo/);
  });

  test('aspas no id não quebram o SQL', () => {
    const r = montarSqlDaImportacao(planilha, [{ loja: 'Pirassununga', nome: 'Ana', colaboradorId: "o'ana" }]);
    expect(r.sql).toContain("'o''ana'");
  });
});
