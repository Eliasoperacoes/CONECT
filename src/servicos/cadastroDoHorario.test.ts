/**
 * O HORÁRIO NO CADASTRO — Painel ADM e ficha do RH escolhem o turno
 *
 * O Painel ADM oferecia "Jornada Diária" com 4h00 a 8h48, sem o 8h10 dos
 * turnos A e B, e gravava 8h00 ao abrir e salvar qualquer ficha. O
 * previsto virava 8h00 e o sistema deixava de conhecer o horário de cada
 * batida — a tolerância por marcação não valia para essa pessoa.
 */
import { expect, test } from 'bun:test';

const ler = (caminho: string) => Bun.file(new URL(caminho, import.meta.url)).text();
const semComentarios = (fonte: string) =>
  fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('o Painel ADM escolhe o HORÁRIO (turno), com a mesma lista da ficha do RH', async () => {
  const painel = semComentarios(await ler('../componentes/PainelAdministrativo.tsx'));
  const ficha = semComentarios(await ler('../componentes/ModalCadastroColaborador.tsx'));

  // O seletor de horas soltas saiu
  expect(painel).not.toContain('id="campo-carga-horaria"');
  expect(painel).not.toContain('<option value={480}>');

  // A lista de turnos é a mesma nas duas telas porque o SELETOR é o mesmo
  // (HorarioDaFicha, 19/10/2026): A e B, os de estágio e o horário próprio
  expect(painel).toContain('<SeletorDeHorario');
  expect(ficha).toContain('<SeletorDeHorario');
  expect(painel).toContain('<SeletorDeSabado');
  expect(ficha).toContain('<SeletorDeSabado');
  const seletor = semComentarios(await ler('../componentes/HorarioDaFicha.tsx'));
  expect(seletor).toContain('turnosDoPerfil(ehEstagio)');
  expect(seletor).toContain('<option value={TURNO_PROPRIO}>');
});

test('abrir e salvar uma ficha NÃO grava 8h00 de carga própria', async () => {
  const painel = semComentarios(await ler('../componentes/PainelAdministrativo.tsx'));
  expect(painel).not.toContain('?? CARGA_HORARIA_PADRAO_MINUTOS');
  expect(painel).toContain('cargaHorariaDiariaMinutos: colab.cargaHorariaDiariaMinutos ?? undefined');
  // E o turno vai junto na gravação
  expect(painel).toContain('bancoDados.criarColaborador({ ...formColab, turno, ...horario })');
});

test('o cadastro novo nasce no turno escolhido, e não sempre no A', async () => {
  const banco = semComentarios(await ler('./bancoDados.ts'));
  expect(banco).toContain('turno: dados.turno || TURNO_PADRAO');
});

test('os horários A e B são os oficiais: 8h24 desde 15/12/2026, 8h30 em 14/12, 8h de 01 a 13/12, 8h10 até 30/11', async () => {
  const { TURNOS, minutosDoTurno, turnoDe } = await import('../tipos');
  const a = TURNOS.find((t) => t.chave === 'A')!;
  const b = TURNOS.find((t) => t.chave === 'B')!;

  // Fim da escala 6x1: o B entra às 08:30 (Elias, 30/11/2026); meia hora a mais
  // na saída desde 14/12 (Elias, 15/12/2026); almoço de 1h36 desde 15/12 (14/12)
  expect([a.entrada, a.intervalo?.saida, a.intervalo?.retorno, a.saida]).toEqual([
    '07:30', '12:30', '14:06', '17:30',
  ]);
  expect([b.entrada, b.intervalo?.saida, b.intervalo?.retorno, b.saida]).toEqual([
    '08:30', '11:00', '12:36', '18:30',
  ]);
  expect(minutosDoTurno(a)).toBe(504);
  expect(minutosDoTurno(b)).toBe(504);

  // 14/12: já com a meia hora na saída, ainda com o almoço de 1h30 — 8h30
  const a14 = turnoDe({ turno: 'A' }, '2026-12-14');
  expect([a14.saida, a14.intervalo?.retorno]).toEqual(['17:30', '14:00']);
  expect(minutosDoTurno(a14)).toBe(510);

  // De 01 a 13/12: sem os 10 minutos, sem a meia hora, com o almoço de 1h30
  const aDez = turnoDe({ turno: 'A' }, '2026-12-13');
  const bDez = turnoDe({ turno: 'B' }, '2026-12-13');
  expect([aDez.entrada, aDez.intervalo?.saida, aDez.intervalo?.retorno, aDez.saida]).toEqual([
    '07:30', '12:30', '14:00', '17:00',
  ]);
  expect([bDez.entrada, bDez.intervalo?.saida, bDez.intervalo?.retorno, bDez.saida]).toEqual([
    '08:30', '11:00', '12:30', '18:00',
  ]);
  expect(minutosDoTurno(aDez)).toBe(480);
  expect(minutosDoTurno(bDez)).toBe(480);
  expect(minutosDoTurno(turnoDe({ turno: 'A' }, '2026-12-15'))).toBe(504);

  // Os dias até 30/11 continuam com o relógio de antes
  const aAntes = turnoDe({ turno: 'A' }, '2026-11-30');
  const bAntes = turnoDe({ turno: 'B' }, '2026-11-30');
  expect([aAntes.entrada, aAntes.intervalo?.saida, aAntes.intervalo?.retorno, aAntes.saida]).toEqual([
    '07:30', '12:30', '14:00', '17:10',
  ]);
  expect([bAntes.entrada, bAntes.intervalo?.saida, bAntes.intervalo?.retorno, bAntes.saida]).toEqual([
    '08:20', '11:00', '12:30', '18:00',
  ]);
  expect(minutosDoTurno(aAntes)).toBe(490);
  expect(minutosDoTurno(bAntes)).toBe(490);
  expect(turnoDe({ turno: 'A' }, '2026-12-01').saida).toBe('17:00');
});

test('O BANCO ACEITA TODO TURNO QUE A TELA OFERECE', async () => {
  /**
   * A trava do banco só conhecia A e B, e a tela oferecia também os turnos
   * de estágio: nenhum estagiário conseguiu gravar o dele. A Lyvia ficou no
   * A, com 8h10 de carga, e foi cobrada como integral. Descoberto quando o
   * SQL que a punha no E3 foi recusado (29/09/2026).
   */
  const { TURNOS, TURNO_PROPRIO } = await import('../tipos');
  const esquema = await Bun.file('supabase/esquema.sql').text();

  const travas = [
    ...esquema.matchAll(/colaboradores_turno_check\s+check \(turno in \(([^)]*)\)\)/g),
  ];
  expect(travas.length).toBeGreaterThan(0);
  // A última definição é a que vale
  const aceitos = travas[travas.length - 1][1]
    .split(',')
    .map((v) => v.trim().replace(/'/g, ''))
    .sort();

  // E o horário digitado (horario-proprio.sql), que não está na lista fixa
  expect(aceitos).toEqual([...TURNOS.map((t) => t.chave), TURNO_PROPRIO].sort());
});

test('a ficha reabre como está GRAVADA, e não a cópia de quando a tela abriu (19/10/2026)', async () => {
  // Pela busca, a ficha recebia a pessoa do momento do clique: salvar o
  // horário próprio e reabrir mostrava o turno A — e salvar de novo o gravava
  const ficha = semComentarios(await ler('../componentes/ModalCadastroColaborador.tsx'));
  expect(ficha).toContain('const gravado = bancoDados.obterColaboradorPorId(colaborador.id) || colaborador;');
  expect(ficha).toContain('turno: gravado.turno || TURNO_PADRAO,');
  expect(ficha).toContain('horarioProprio: gravado.horarioProprio,');
  expect(ficha).not.toContain('turno: colaborador.turno || TURNO_PADRAO');
});
