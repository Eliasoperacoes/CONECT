/**
 * Verificação da jornada semanal — CONECTA
 *
 * O QUE MOTIVOU, relatado por quem usa: "o app na hora de bater o ponto
 * está considerando que todo colaborador sairia às 18h ou não cumpriu sua
 * carga diária".
 *
 * A rede não tem uma jornada só:
 *
 *   - colaborador     8h10 por dia + 4h de sábado  = 44h50 na semana
 *   - estagiário A    6h por dia, NÃO vem sábado   = 30h na semana
 *   - estagiário B    menos por dia, VEM no sábado = 30h na semana
 *
 * Cobrar por DIA reprovava os dois estagiários todo dia, sem que nada
 * estivesse errado.
 */
import { test, expect } from 'bun:test';
import {
  cargaSemanalDe,
  trabalhaNoSabado,
  temIntervaloNoDia,
  ehDeEstagio,
  MINUTOS_SEMANA_PADRAO,
  MINUTOS_SEMANA_ESTAGIO,
  CARGA_HORARIA_PADRAO_MINUTOS,
  MINUTOS_SABADO,
} from '../tipos';

test('a semana do colaborador é a da CLT: 8h por dia útil e 4h de sábado', () => {
  /*
    01/10/2026, Elias com a Dani: a jornada é a da CLT. O relógio do turno
    dá 8h10 (07:30–17:10 com 1h30 de almoço); os 10 minutos são a
    compensação do sábado (`compensacaoDoSabadoDe`), e não jornada.
  */
  expect(CARGA_HORARIA_PADRAO_MINUTOS).toBe(480);
  expect(MINUTOS_SABADO).toBe(240);

  // Cinco dias úteis mais o sábado
  expect(MINUTOS_SEMANA_PADRAO).toBe(480 * 5 + 240);
  expect(MINUTOS_SEMANA_PADRAO).toBe(2640); // 44h
});

/**
 * A SEMANA SAI DO TURNO, E NÃO DO SETOR.
 *
 * Era `estágio ? 30h : 44h50` — dois números para uma rede que tem cinco
 * jornadas. O Elias listou três só no estágio: 07:30–13:30 com 15 min,
 * 07:30–12:30 direto (sai para a escola) e 13:00–18:00 com 15 min.
 *
 * A manhã fecha 30h; as outras duas, 25h. Tratá-las como "30h de
 * qualquer jeito" errava o banco de horas de todo estagiário, em
 * silêncio.
 */
test('cada turno fecha a SUA semana, e não um numero do setor', () => {
  // A pausa de 15 min NÃO desconta (decisão do Elias); o almoço sim
  expect(cargaSemanalDe({ setor: "Estágio", turno: "E1" })).toBe(5 * 360); // 6h × 5
  // O de 5h completa a semana no sábado: 5h × 5 + 4h
  expect(cargaSemanalDe({ setor: 'Estágio', turno: 'E2' })).toBe(5 * 300 + MINUTOS_SABADO);
  expect(cargaSemanalDe({ setor: "Estágio", turno: "E3" })).toBe(5 * 300 + MINUTOS_SABADO);

  // O integral: desde 15/12/2026 (meia hora a mais, almoço de 1h36), 8h24 × 5 mais as 4h de sábado
  expect(cargaSemanalDe({ setor: 'Balcão', turno: 'A' })).toBe(504 * 5 + MINUTOS_SABADO);
});

test('quem vem ao SÁBADO soma as 4h dele', () => {
  /**
   * É o caso que o Elias descreveu: o estagiário que faz menos na semana
   * e completa no sábado. Antes os dois davam 30h fixos, e o sábado dele
   * não entrava em lugar nenhum.
   */
  // A ficha que diz "não vem" tira o sábado do turno; a que não diz nada, vale o turno
  const semSabado = cargaSemanalDe({ setor: 'Estágio', turno: 'E2', trabalhaSabado: false });
  const comSabado = cargaSemanalDe({ setor: 'Estágio', turno: 'E2' });

  expect(comSabado - semSabado).toBe(MINUTOS_SABADO);
});

test('o estagiario JÁ CADASTRADO não vira 8h10 de uma vez', () => {
  /**
   * Toda ficha de estágio tem o Turno A gravado — o formulário sempre
   * salvou um turno e o padrão era o A. Enquanto a jornada saía do setor
   * isso não fazia diferença.
   *
   * Obedecer a esse A agora daria 8h10 e quatro batidas a quem faz seis
   * horas e bate duas vezes: o espelho de todo estagiário quebrado no
   * mesmo dia. O encaixe E0 segura isso até alguém classificar a pessoa.
   */
  const comTurnoErrado = { setor: 'Estágio', cargo: 'Estagiário', turno: 'A' };

  expect(cargaSemanalDe(comTurnoErrado)).toBe(MINUTOS_SEMANA_ESTAGIO); // 30h
  expect(temIntervaloNoDia(comTurnoErrado)).toBe(false); // duas batidas
  expect(trabalhaNoSabado(comTurnoErrado)).toBe(false);
});

test('a carga da FICHA vence o turno', () => {
  // É o contrato individual, e ele manda sobre qualquer padrão
  expect(
    cargaSemanalDe({ setor: 'Estágio', turno: 'E1', cargaSemanalMinutos: 1200 })
  ).toBe(1200);
});

test('O ESTÁGIO DE 5H VEM AO SÁBADO pelo turno; o de 6h, não', () => {
  /*
    Os estagiários de 5h sem nada na ficha tinham o sábado previsto em
    zero, e as 4h trabalhadas viravam hora extra (Elias, 05/10/2026: "o
    mesmo caso da Lyvia"). O sábado é o que fecha a semana deles.
  */
  expect(trabalhaNoSabado({ setor: 'Estágio', turno: 'E2' })).toBe(true);
  expect(trabalhaNoSabado({ setor: 'Estágio', turno: 'E3' })).toBe(true);
  expect(trabalhaNoSabado({ setor: 'Estágio', turno: 'E1' })).toBe(false);
  expect(trabalhaNoSabado({ setor: 'Estágio', turno: 'E0' })).toBe(false);
});

test('o padrao do estagio e NAO vir ao sabado, e o do colaborador e vir', () => {
  expect(trabalhaNoSabado({ setor: 'Estágio' })).toBe(false);
  expect(trabalhaNoSabado({ setor: 'Balcão' })).toBe(true);

  /**
   * E a ficha VENCE o padrão: entre os estagiários há os dois contratos, e
   * deduzir pelo setor deixaria metade deles errada. O padrão é só o ponto
   * de partida.
   */
  expect(trabalhaNoSabado({ setor: 'Estágio', trabalhaSabado: true })).toBe(true);
  expect(trabalhaNoSabado({ setor: 'Balcão', trabalhaSabado: false })).toBe(false);
});

test('jornada de ate 6h nao tem intervalo, e por isso bate duas vezes', () => {
  /**
   * Cobrar do estagiário a saída e o retorno do almoço deixava o dia
   * eternamente "pela metade" — era isto que fazia o sistema dizer que ele
   * não cumpriu a jornada.
   */
  expect(temIntervaloNoDia({ setor: 'Estágio' })).toBe(false);
  expect(temIntervaloNoDia({ setor: 'Estoque' })).toBe(true);

  // E a ficha vence também aqui
  expect(temIntervaloNoDia({ setor: 'Estágio', temIntervalo: true })).toBe(true);
});

test('a ficha vence o setor na carga da semana', () => {
  /**
   * O setor é o PADRÃO, nunca a verdade. Um dia pode haver estagiário fora
   * do setor Estágio, e há contratos de 20h e 25h.
   */
  expect(cargaSemanalDe({ setor: 'Estágio', cargaSemanalMinutos: 20 * 60 })).toBe(1200);
  expect(cargaSemanalDe({ setor: 'Balcão', cargaSemanalMinutos: 1800 })).toBe(1800);
});

test('reconhece o estagio pelo setor e pelo cargo', () => {
  expect(ehDeEstagio({ setor: 'Estágio' })).toBe(true);
  expect(ehDeEstagio({ setor: 'Balcão', cargo: 'Estagiário de TI' })).toBe(true);
  expect(ehDeEstagio({ setor: 'Compras', cargo: 'Comprador' })).toBe(false);
});

/**
 * AS BATIDAS ESPERADAS SÃO DA PESSOA, NÃO DA DATA.
 *
 * Era daqui que vinha o defeito: `marcacoesEsperadas(data)` olhava só o
 * calendário, então cobrava de todo mundo quatro batidas e um sábado.
 */
test('quem nao vem ao sabado nao tem batida esperada no sabado', async () => {
  const { marcacoesEsperadas } = await import('./ponto');

  // 2026-09-19 é um sábado
  const sabado = '2026-09-19';
  const estagiario = { id: 'e1', setor: 'Estágio' } as never;
  const colaborador = { id: 'c1', setor: 'Balcão' } as never;

  expect(marcacoesEsperadas(sabado, estagiario)).toEqual([]);
  expect(marcacoesEsperadas(sabado, colaborador)).toEqual(['entrada', 'saida']);
});

test('quem nao tem intervalo bate duas vezes no dia util', async () => {
  const { marcacoesEsperadas } = await import('./ponto');

  const terca = '2026-09-15';
  const estagiario = { id: 'e1', setor: 'Estágio' } as never;
  const colaborador = { id: 'c1', setor: 'Balcão' } as never;

  expect(marcacoesEsperadas(terca, estagiario)).toEqual(['entrada', 'saida']);
  expect(marcacoesEsperadas(terca, colaborador)).toHaveLength(4);
});

test('sem a pessoa, vale o dia comum da rede', async () => {
  const { marcacoesEsperadas } = await import('./ponto');

  /**
   * Há chamadas que só sabem a data. Para elas o dia comum é a resposta
   * certa — e mudar isso para uma lista vazia sumiria com pendência de
   * verdade.
   */
  expect(marcacoesEsperadas('2026-09-15')).toHaveLength(4);
  expect(marcacoesEsperadas('2026-09-19')).toEqual(['entrada', 'saida']);
});

/**
 * O CICLO É DE SÁBADO A SEXTA. É o ciclo da casa, e não uma semana de
 * calendário.
 *
 * Eu havia feito de segunda a domingo por conta própria, argumentando que
 * assim o sábado caía no fim. Estava errado, e o Elias corrigiu: quem fecha
 * o ciclo é a SEXTA, e o sábado ABRE o seguinte.
 *
 * E faz sentido justamente por causa da conferência: quando o líder senta
 * no sábado para olhar o banco de horas, o ciclo que ele confere terminou
 * na véspera. Com o sábado no fim, ele estaria conferindo um ciclo que
 * ainda não acabou — o dia dele mesmo.
 */
test('o ciclo vai de sabado a sexta', async () => {
  const { semanaDe } = await import('./ponto');

  // 2026-09-19 é um sábado: ele ABRE o ciclo
  expect(semanaDe('2026-09-19')).toEqual({ inicio: '2026-09-19', fim: '2026-09-25' });

  // 2026-09-18 é a sexta anterior: ela FECHA o ciclo que começou dia 12
  expect(semanaDe('2026-09-18')).toEqual({ inicio: '2026-09-12', fim: '2026-09-18' });

  // Domingo, segunda e quarta caem no ciclo aberto pelo sábado dia 19
  expect(semanaDe('2026-09-20').inicio).toBe('2026-09-19');
  expect(semanaDe('2026-09-21').inicio).toBe('2026-09-19');
  expect(semanaDe('2026-09-23').inicio).toBe('2026-09-19');

  // E todo ciclo tem sete dias
  const ciclo = semanaDe('2026-09-16');
  expect(ciclo).toEqual({ inicio: '2026-09-12', fim: '2026-09-18' });
});

test('o sabado da conferencia olha o ciclo que ACABOU', async () => {
  const { semanaDe } = await import('./ponto');

  /**
   * No sábado o líder confere o ciclo anterior — o que fechou na sexta. O
   * ciclo do próprio sábado mal começou, e conferir ele seria olhar um dia
   * só.
   */
  const sabado = '2026-09-19';
  const doProprioSabado = semanaDe(sabado);
  expect(doProprioSabado.inicio).toBe(sabado);

  // O anterior é o que interessa na conferência: fecha na véspera
  const anterior = semanaDe('2026-09-18');
  expect(anterior.fim).toBe('2026-09-18');
});

/**
 * A RELAÇÃO DO BANCO DE HORAS DO CICLO.
 *
 * É o que o líder abre no sábado: uma linha por pessoa da equipe dele, com
 * o que ela trabalhou no ciclo que fechou, o que devia, o saldo e o que
 * ficou pendente de batida.
 */
const lerPonto = async (): Promise<string> =>
  Bun.file(new URL('./ponto.ts', import.meta.url)).text();

const semComentarios = (fonte: string): string =>
  fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

test('a relacao do ciclo e so da equipe de quem abre', async () => {
  const codigo = semComentarios(await lerPonto());
  const inicio = codigo.indexOf('relacaoSemanalDaEquipe');
  const corpo = codigo.slice(inicio, inicio + 3000);

  /**
   * A relação da rede inteira não é do líder para olhar — e a pergunta é a
   * MESMA da fila de decisão. Se esta lista divergisse, apareceria
   * pendência sem quem a decida, ou o contrário.
   */
  expect(corpo).toContain('this.obterColaboradoresVisiveis()');
  expect(corpo).toContain('this.podeDecidirSobre(c)');
});

test('a folga do sabado JA VEM DESCONTADA do previsto do ciclo', async () => {
  const codigo = await lerPonto();

  /**
   * É automático, e precisa ser: o previsto de cada dia zera em ausência
   * APROVADA, e a folga de sábado é uma delas. Quem folgou naquele sábado
   * específico tem 4 horas a menos de previsto no ciclo e fecha em dia.
   *
   * Se alguém acrescentar um desconto de folga à parte, a folga passa a
   * ser descontada DUAS vezes e a pessoa fecha o ciclo com crédito falso.
   */
  // Sem batida no dia (ver o caso da Fernanda em ponto.test.ts): com
  // batida, o previsto é a jornada normal e o saldo não desce de zero
  // A regra do previsto mora em `apuracaoDoDia` (01/10/2026), lida pela fonte
  const regras = await Bun.file(new URL('./apuracaoDoDia.ts', import.meta.url)).text();
  // ...e o DESCANSO (folga, férias) zera mesmo com batida: o que se trabalha
  // nele é crédito (05/10/2026, o sábado de folga trabalhado da Fernanda)
  expect(regras.replace(/\s+/g, ' ')).toContain(
    "situacao !== 'normal' && (ehDescanso(situacao) || fonte.marcacoesDoDia(colaborador.id, data).length === 0) ) { return 0; }"
  );

  const inicio = codigo.indexOf('relacaoSemanalDaEquipe');
  const corpo = codigo.slice(inicio, inicio + 3000);
  expect(corpo).not.toContain('MINUTOS_SABADO');
});

test('o ciclo marca QUEM folgou, para a conta nao parecer errada', async () => {
  const codigo = semComentarios(await lerPonto());
  const inicio = codigo.indexOf('relacaoSemanalDaEquipe');
  const corpo = codigo.slice(inicio, inicio + 3000);

  /**
   * Sem esta marca o líder vê 40h50 numa linha e 44h50 na de baixo sem
   * explicação, e desconfia da conta.
   */
  expect(corpo).toContain('folgouNoCiclo');
  // Folgou DE VERDADE: a folga aprovada e trabalhada não conta (05/10/2026)
  expect(corpo).toContain('folgouNoSabado(colaborador.id, data)');
});

test('quem precisa de decisao vem primeiro na relacao', async () => {
  const codigo = semComentarios(await lerPonto());
  const inicio = codigo.indexOf('relacaoSemanalDaEquipe');
  const corpo = codigo.slice(inicio, inicio + 3500);

  /**
   * A relação existe para agir, não para consultar: o que precisa de
   * decisão tem de estar no alto, e não no meio de oitenta linhas
   * ordenadas por nome.
   */
  expect(corpo).toContain('b.diasComPendencia.length - a.diasComPendencia.length');
  expect(corpo).toContain('a.saldoMinutos - b.saldoMinutos');
});

test('o painel do ciclo abre no ciclo FECHADO, nao no de hoje', async () => {
  const tela = await Bun.file(
    new URL('../componentes/CicloSemanal.tsx', import.meta.url)
  ).text();

  /**
   * A conferência é de sábado, e no sábado o ciclo do dia mal começou —
   * olhar para ele mostraria um dia só.
   */
  expect(tela).toContain('useState(-1)');

  // E não deixa avançar para o futuro
  expect(tela).toContain('Math.min(d + 1, 0)');
});

test('o painel do ciclo mostra so quem precisa de decisao', async () => {
  const tela = await Bun.file(
    new URL('../componentes/CicloSemanal.tsx', import.meta.url)
  ).text();

  /**
   * Não é uma segunda lista da equipe: a de baixo responde "como está minha
   * equipe no mês", esta responde "o que precisa de mim neste ciclo". Duas
   * listas iguais seriam duas telas para a mesma coisa.
   */
  expect(tela).toContain('const precisamDeVoce = [...totais.comPendencia, ...totais.devendo]');
  expect(tela).toContain('aoEscolherPeriodo(relacao.inicio, relacao.fim)');
});

/**
 * A JORNADA PRECISA TER ONDE SER EDITADA E TEM QUE CHEGAR AO BANCO.
 *
 * Achado no pente fino: os três campos existiam no tipo e na regra, mas não
 * tinham tela nem coluna. Na prática só o padrão do setor funcionava — e o
 * estagiário que VEM ao sábado, que é justamente a exceção, não tinha como
 * ser marcado.
 */
test('a jornada da semana chega ao banco nos dois sentidos', async () => {
  const ponte =
    (await Bun.file(new URL('./nuvem.ts', import.meta.url)).text()) +
    (await Bun.file(new URL('./linhasDoBanco.ts', import.meta.url)).text());

  // Sobe
  expect(ponte).toContain('carga_semanal_minutos: c.cargaSemanalMinutos ?? null');
  expect(ponte).toContain('trabalha_sabado: c.trabalhaSabado ?? null');
  expect(ponte).toContain('tem_intervalo: c.temIntervalo ?? null');

  // E desce
  expect(ponte).toContain('cargaSemanalMinutos: linha.carga_semanal_minutos ?? undefined');
  expect(ponte).toContain('trabalhaSabado: linha.trabalha_sabado ?? undefined');
  expect(ponte).toContain('temIntervalo: linha.tem_intervalo ?? undefined');
});

test('VAZIO quer dizer "padrao do setor", e nunca zero', async () => {
  const ponte =
    (await Bun.file(new URL('./nuvem.ts', import.meta.url)).text()) +
    (await Bun.file(new URL('./linhasDoBanco.ts', import.meta.url)).text());

  /**
   * Uma carga semanal de ZERO faria a pessoa fechar todo ciclo com crédito
   * da semana inteira. E um número copiado do padrão congelaria a pessoa
   * numa jornada que ninguém escolheu — mudar o padrão depois não a
   * alcançaria mais.
   */
  expect(ponte).not.toContain('carga_semanal_minutos: c.cargaSemanalMinutos ?? 0');
  expect(ponte).not.toContain('cargaSemanalMinutos: linha.carga_semanal_minutos ?? 0');

  const sql = await Bun.file(
    new URL('../../supabase/jornada-por-pessoa.sql', import.meta.url)
  ).text();
  // Sem `not null` e sem default: é o nulo que guarda o sentido de "padrão"
  expect(sql).toContain('add column if not exists carga_semanal_minutos integer');
  expect(sql).not.toContain('not null');
  expect(sql).toContain("notify pgrst, 'reload schema'");
});

test('a ficha deixa marcar o estagiario que VEM ao sabado', async () => {
  const modal = await Bun.file(
    new URL('../componentes/ModalCadastroColaborador.tsx', import.meta.url)
  ).text();

  // As exceções ao turno, e as duas com a opção de seguir o padrão
  expect(modal).toContain('id="cad-semanal"');
  expect(modal).toContain('id="cad-sabado"');

  /**
   * "PADRÃO DO SETOR" SÓ SOBROU NO SÁBADO.
   *
   * A carga semanal deixou de sair do setor e passou a sair do turno, e
   * o rótulo mostra o NÚMERO junto. Era o que faltava para não escolher
   * "30h (estágio)" achando que é o número da categoria — o RH conferiu
   * e os estagiários fecham 27h45, que é o horário deles somado.
   */
  // E nem no sábado sobrou (17/10/2026): o padrão dele também é o turno
  // (`trabalhaNoSabado`), e a opção diz qual — "vem" ou "não vem"
  expect((modal.match(/Padrão do setor/g) || []).length).toBe(0);
  expect(modal).toContain('Padrão do turno ·');
  // O seletor do sábado é o compartilhado (HorarioDaFicha, 19/10/2026)
  const seletor = await Bun.file(new URL('../componentes/HorarioDaFicha.tsx', import.meta.url)).text();
  expect(modal).toContain('<SeletorDeSabado');
  expect(seletor).toContain("Como o turno · {turnoEscolhido.sabado ? 'vem, 08:00 às 12:00' : 'não vem'}");

  /**
   * "TEM INTERVALO" SAIU DO FORMULÁRIO.
   *
   * Era a mesma pergunta que o turno responde, num segundo lugar — e os
   * dois podiam discordar. O turno traz o intervalo dele: 1h30 nos
   * integrais, 15 minutos no estágio da manhã e da tarde, nenhum no da
   * escola. Devolver o campo devolve a contradição.
   */
  expect(modal).not.toContain('id="cad-intervalo"');

  // E o que for escolhido tem de sair do formulário para a ficha
  expect(modal).toContain('cargaSemanalMinutos: form.cargaSemanalMinutos');
  expect(modal).toContain('trabalhaSabado: form.trabalhaSabado');
});

test('o cadastro so oferece os turnos do contrato, e mostra o que cada um implica', async () => {
  const modal = await Bun.file(
    new URL('../componentes/ModalCadastroColaborador.tsx', import.meta.url)
  ).text();

  /**
   * Oferecer a jornada de 8h10 a um estagiário é convidar ao erro — e
   * turno errado desalinha o espelho por meses sem ninguém notar.
   */
  expect(modal).toContain('turnosDoPerfil(ehDeEstagio(form))');
  expect(modal).not.toContain('TURNOS.map(');

  // E quem cadastra precisa VER a consequência do que acabou de escolher
  expect(modal).toContain('minutosDoTurno(turnoEscolhido)');
  expect(modal).toContain('marcacoesDoTurno(turnoEscolhido)');
  expect(modal).toContain('cargaSemanalDe(');
});

/**
 * O AVISO DE PENDÊNCIA JÁ EXISTIA — E NUNCA DISPARAVA.
 *
 * Dois bugs se protegendo:
 *
 *  - `levantarDiasIncompletos` só rodava DENTRO da aba "Aprovar jornadas".
 *    A pendência só nascia se o responsável abrisse exatamente a tela que a
 *    lista — e o aviso que deveria chamá-lo até lá depende dela existir;
 *  - o aviso ficava calado na primeira passada, para não dar susto com
 *    coisa antiga. Só que quem abre o sistema de manhã com cinco jornadas
 *    paradas não era avisado de nenhuma.
 *
 * Na prática, o aviso existia para quem já estava com a tela aberta quando
 * a pendência nascesse. Ou seja: ninguém.
 */
test('o levantamento nao depende de alguem abrir a aba certa', async () => {
  const app = await Bun.file(new URL('../App.tsx', import.meta.url)).text();
  expect(app).toContain('servicoPonto.levantarDiasIncompletos().catch(() => {})');

  // E a tela continua levantando: quem abre a fila quer o quadro do momento
  const tela = await Bun.file(
    new URL('../componentes/AprovacaoJornada.tsx', import.meta.url)
  ).text();
  expect(tela).toContain('void servicoPonto.levantarDiasIncompletos()');
});

test('O AVISO NAO REPETE COISA VELHA A CADA LOGIN', async () => {
  /**
   * A DECISÃO MUDOU, por relato de uso.
   *
   * Antes a primeira passada avisava de propósito: quem abria o sistema de
   * manhã com cinco jornadas paradas não ficava sabendo de nenhuma, porque
   * o aviso só existia para quem já estava com a tela aberta quando a
   * sexta chegasse.
   *
   * Na prática virou pior: a cada login vinha a mesma notificação da mesma
   * pendência de sempre. Aviso que repete coisa velha é aviso que a pessoa
   * aprende a ignorar — inclusive os novos, que é o que ele existia para
   * entregar.
   *
   * A necessidade original continua atendida, por outro caminho: o SINO
   * mostra o que está esperando o tempo todo, sem interromper ninguém.
   * Notificação do sistema fica para o que é novidade de verdade.
   */
  const app = await Bun.file(new URL('../App.tsx', import.meta.url)).text();

  expect(app).toContain('const primeiraPassada = vistas === null');
  expect(app).toContain('if (primeiraPassada) return');

  /**
   * E É POR PEDIDO, NÃO PELO NÚMERO (01/10/2026).
   *
   * Comparava o total com o da passada anterior. A fila oscilava entre 1
   * e 6 (o cache trocava de janela) e cada subida virava notificação: o
   * Elias recebia aviso sem parar da mesma pendência. Agora só avisa o
   * pedido que nunca foi visto — o número indo e voltando não toca nada.
   */
  expect(app).toContain('const novas = ids.filter((id) => !vistas.has(id)).length;');
  expect(app).toContain('if (novas === 0) return;');
  expect(app).toContain('refPendenciasVistas.current = new Set([...(vistas || []), ...ids]);');
  expect(app).not.toContain('const novas = total - antes');
});

test('AVISO DO SISTEMA SO QUANDO A TELA NAO ESTA A VISTA', async () => {
  /**
   * A verificação existia em UM dos chamadores — o de mensagem, e só para
   * a conversa aberta. Quem estava no Ponto recebia uma janela do Windows
   * por cima de um sistema que ele estava usando, avisando de algo que
   * estava a um clique dali.
   *
   * A regra é do aviso, não de quem chama: no aviso, chamador novo não
   * precisa lembrar dela.
   */
  const fonte = await Bun.file(
    new URL('./notificacoes.ts', import.meta.url)
  ).text();

  /**
   * FATIA ATÉ O FIM DA FUNÇÃO, e não por contagem de caracteres.
   *
   * Isto era `fonte.slice(inicio, inicio + 1200)`. Um comentário novo
   * dentro da função empurrou a linha para além dos 1200 e o teste
   * falhou sobre um código correto — a segunda vez que um corte por
   * posição me trai neste projeto, depois do `descreverOrigem`.
   *
   * Pior: se a asserção fosse `not.toContain`, teria passado calada.
   */
  const inicio = fonte.indexOf('export const mostrarAvisoDeMensagem');
  const fim = fonte.indexOf('\nexport const', inicio + 10);
  const corpo = fonte.slice(inicio, fim === -1 ? undefined : fim);

  expect(corpo.length).toBeGreaterThan(400);
  // A exceção é pedida, nunca o padrão: só quem não tem outro aviso na tela
  expect(corpo).toContain('if (janelaEstaVisivel() && !dados.mesmoComJanelaVisivel) return;');

  /**
   * QUEM PEDE A EXCEÇÃO: só o recado do cotador (Elias, 22/10/2026: "o balão polui o
   * design; deixe só as notificações externas"). O chat e o ponto seguem
   * calados com a tela à vista — um chamador novo que copie a opção sem
   * motivo faz este teste falhar.
   */
  const { readdirSync, readFileSync } = await import('node:fs');
  const quemUsa = (readdirSync('src', { recursive: true }) as string[])
    .map((f) => f.replace(/\\/g, '/'))
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))
    .filter((f) => /mesmoComJanelaVisivel:/.test(readFileSync(`src/${f}`, 'utf8')));
  expect(quemUsa).toEqual(['App.tsx']);
  // E lá, só para o recado do cotador (a mensagem com aviso_encomenda), nunca o chat inteiro
  expect(readFileSync('src/App.tsx', 'utf8')).toContain('mesmoComJanelaVisivel: daConversa.some((m) => !!m.avisoEncomenda)');

  /**
   * E o aplicativo nativo sai ANTES de tudo.
   *
   * Decisão do Elias: "o app não pode dar notificações de navegador".
   * Dentro da casca, quem avisa é o Android — deixar este caminho rodar
   * junto mostraria DOIS avisos da mesma mensagem.
   */
  expect(corpo).toContain('if (rodandoNoAplicativo()) return;');
  expect(corpo.indexOf('rodandoNoAplicativo')).toBeLessThan(
    corpo.indexOf('janelaEstaVisivel')
  );
});

/**
 * O SALDO DO DIA SAIU DA TELA DO COLABORADOR.
 *
 * Ele ficava vermelho a manhã inteira: a pessoa tinha trabalhado duas horas
 * de oito e a tela dizia "-6h00" como se fosse dívida. Não é — o dia só
 * fecha à tarde, e quem decide é a SEMANA.
 */
test('a tela do colaborador mostra a SEMANA, e nao o debito do dia', async () => {
  const aba = await Bun.file(
    new URL('../componentes/AbaPonto.tsx', import.meta.url)
  ).text();

  expect(aba).toContain('servicoPonto.apurarSemana(colaboradorAtual.id, dataDeHoje())');
  expect(aba).toContain('Nesta semana');
  expect(aba).not.toContain('formatarSaldo(jornadaHoje.saldoMinutos)');
});

test('falta de BATIDA e dita como batida, nao como debito de hora', async () => {
  const aba = await Bun.file(
    new URL('../componentes/AbaPonto.tsx', import.meta.url)
  ).text();

  /**
   * A primeira a pessoa resolve avisando o responsável; a segunda se
   * resolve trabalhando. Dizer as duas como "débito" faria ela tentar
   * compensar uma hora que na verdade trabalhou e esqueceu de registrar.
   */
  expect(aba).toContain('com batida faltando');
  expect(aba).toContain('avise seu responsável');
  expect(aba).toContain('semana.diasComPendencia.length > 0');
});

/**
 * O DIA "COMPLETO" DEPENDE DE QUEM É A PESSOA.
 *
 * `obterJornadaDoDia` perguntava só pela data, e por isso cobrava quatro
 * batidas de quem faz seis horas direto: o dia dela nunca ficava completo, e
 * a tela dizia jornada incompleta todo santo dia.
 *
 * Era o segundo lugar que faz a mesma pergunta — corrigi o primeiro e deixei
 * este passar.
 */
/** O serviço e as regras do dia, que saíram dele para `apuracaoDoDia` (01/10/2026). */
const lerPontoERegras = async (): Promise<string> =>
  (await lerPonto()) + (await Bun.file(new URL('./apuracaoDoDia.ts', import.meta.url)).text());

test('o dia fecha conforme a jornada da pessoa, e nao do calendario', async () => {
  const ponto = await lerPontoERegras();

  expect(ponto).toContain('marcacoesEsperadas(data, colaborador).every(');
  expect(ponto).not.toContain('marcacoesEsperadas(data).every(');
});

test('todo lugar que pergunta as batidas passa a PESSOA', async () => {
  const ponto = await lerPontoERegras();

  /**
   * A chamada sem pessoa continua existindo de propósito — há trechos que
   * só sabem a data. O que não pode é ela aparecer onde a pessoa ESTÁ
   * disponível: foi assim que este defeito nasceu duas vezes.
   */
  const semPessoa = [...ponto.matchAll(/marcacoesEsperadas\(([^)]*)\)/g)]
    .map((m) => m[1].trim())
    .filter((args) => !args.includes(','));

  // Só a definição da própria função
  expect(semPessoa.length).toBeLessThanOrEqual(1);
});

test('o cadastro NÃO distribui jornada diária sozinho', async () => {
  /**
   * Era `dados.cargaHorariaDiariaMinutos ?? CARGA_HORARIA_PADRAO_MINUTOS`:
   * toda ficha nova nascia com 8h10 gravados, e esse número vencia o
   * turno no cálculo do previsto.
   *
   * Foi assim que a Lyvia — estagiária da tarde — passou a dever 3h25 por
   * dia contra uma jornada que ninguém escolheu para ela. O campo existe
   * para contrato individual; preenchê-lo sozinho o transforma numa
   * armadilha que só aparece semanas depois, no espelho.
   */
  const fonte = await Bun.file(
    new URL('./bancoDados.ts', import.meta.url)
  ).text();

  expect(fonte).toContain('cargaHorariaDiariaMinutos: dados.cargaHorariaDiariaMinutos,');
  expect(fonte).not.toContain(
    'cargaHorariaDiariaMinutos:\n        dados.cargaHorariaDiariaMinutos ?? CARGA_HORARIA_PADRAO_MINUTOS'
  );

  // E o formulário também nasce vazio, com a opção de seguir o turno
  const modal = await Bun.file(
    new URL('../componentes/ModalCadastroColaborador.tsx', import.meta.url)
  ).text();
  expect(modal).toContain('Padrão do turno');
});

test('a PAUSA de 15 min não se bate; o ALMOÇO sim', async () => {
  const { marcacoesEsperadas } = await import('./ponto');
  const { marcacoesDoTurno, TURNOS, minutosDoTurno } = await import('../tipos');

  const turno = (chave: string) => TURNOS.find((t) => t.chave === chave)!;

  /**
   * Os dois turnos de estágio TÊM pausa de 15 minutos no cadastro — ela
   * existe, está escrita, e o espelho pode mostrá-la. O que ela não faz é
   * descontar da jornada nem exigir batida.
   *
   * Exigir a saída e a volta de um descanso de 15 minutos deixaria o dia
   * eternamente "pela metade" — é o mesmo defeito que já derrubou o
   * espelho do estágio uma vez, por outro caminho.
   */
  expect(turno('E1').intervalo).toBeDefined();
  expect(turno('E1').intervalo!.desconta).toBe(false);
  expect(marcacoesDoTurno(turno('E1'))).toBe(2);
  expect(minutosDoTurno(turno('E1'))).toBe(360); // 07:30→13:30 = 6h cheias

  expect(marcacoesDoTurno(turno('E3'))).toBe(2);
  expect(minutosDoTurno(turno('E3'))).toBe(300); // 13:00→18:00 = 5h cheias

  // O almoço continua saindo da jornada e sendo batido
  expect(turno('A').intervalo!.desconta).toBe(true);
  expect(marcacoesDoTurno(turno('A'))).toBe(4);
  expect(minutosDoTurno(turno('A'))).toBe(504); // 10h menos 1h36, desde 15/12/2026

  // E a regra chega na hora de cobrar a batida do dia
  const estagiarioManha = { id: 'e1', setor: 'Estágio', turno: 'E1' } as never;
  expect(marcacoesEsperadas('2026-09-15', estagiarioManha)).toEqual(['entrada', 'saida']);
});

test('o espelho de ponto sai com a folha DE PÉ', async () => {
  /**
   * Estava em paisagem porque a grade tem sete colunas e coube melhor
   * deitada. Só que espelho de ponto é documento que se arquiva, se
   * assina e se entrega — e no meio de uma pasta de papel de pé, uma
   * folha deitada é a que some.
   *
   * Prendido aqui porque é uma palavra só no código: trocar de volta não
   * quebra nada, não acusa nada, e só aparece na hora de imprimir.
   */
  const fonte = await Bun.file(new URL('./ponto.ts', import.meta.url)).text();

  const inicio = fonte.indexOf('Espelho de Ponto —');
  expect(inicio).toBeGreaterThan(-1);

  const trecho = fonte.slice(inicio, inicio + 800);
  expect(trecho).toContain("orientacao: 'retrato'");
  expect(trecho).not.toContain("orientacao: 'paisagem'");
});
