/**
 * Verificação do organograma — CONECTA
 *
 * O organograma não é desenho: é quem aprova hora de quem. O que estes
 * testes prendem é a decisão do dono do sistema — pessoa posicionada na
 * cadeia só é aprovada por quem está acima dela; pessoa ainda não
 * posicionada continua na regra automática de setor/loja, para que ninguém
 * fique com a hora parada enquanto o quadro das 5 lojas é montado.
 */
import { test, expect } from 'bun:test';
import { Colaborador } from '../tipos';
import {
  cadeiaAcimaDe,
  respondePor,
  temAlcadaSobre,
  podeSerResponsavelDe,
  montarArvoreDaLoja,
  subordinadosDiretos,
  colaboradoresSemResponsavel,
  minhaEquipe,
  regraAutomaticaDeAlcada,
  estaPosicionado,
  ehDaMinhaFila,
} from './organograma';

const pessoa = (
  id: string,
  nivel: number,
  extras: Partial<Colaborador> = {}
): Colaborador => ({
  id,
  nome: id,
  login: id,
  cargo: 'Cargo',
  setor: 'Balcão',
  loja: 'Pirassununga',
  nivel: nivel as Colaborador['nivel'],
  foto: '',
  presenca: 'disponivel',
  vistoPorUltimo: 'agora',
  ativo: true,
  ...extras,
});

// A regra automática de antes do organograma, reproduzida para os testes
const REGRA_AUTOMATICA = (quem: Colaborador, alvo: Colaborador): boolean => {
  if (quem.nivel <= alvo.nivel) return false;
  if (quem.nivel >= 3 && quem.loja === alvo.loja) return true;
  if (quem.nivel === 2 && quem.setor === alvo.setor) return true;
  return false;
};

// --- Rede de exemplo: uma loja com gerente, líder e dois balconistas ---
const GERENTE = pessoa('gerente', 3, { setor: 'Gerência' });
const LIDER = pessoa('lider', 2, { responsavelId: 'gerente' });
const ANA = pessoa('ana', 1, { responsavelId: 'lider' });
const PEDRO = pessoa('pedro', 1); // ainda não posicionado
const RH = pessoa('rh', 1, { setor: 'RH' });
const OUTRA_LOJA = pessoa('outra', 3, { loja: 'Descalvado', setor: 'Gerência' });

const REDE = [GERENTE, LIDER, ANA, PEDRO, RH, OUTRA_LOJA];

test('a cadeia sobe do subordinado até o topo', () => {
  expect(cadeiaAcimaDe(ANA, REDE).map((c) => c.id)).toEqual(['lider', 'gerente']);
  expect(cadeiaAcimaDe(LIDER, REDE).map((c) => c.id)).toEqual(['gerente']);
  expect(cadeiaAcimaDe(GERENTE, REDE)).toHaveLength(0);
});

test('a alçada vale para a cadeia inteira, não só para o chefe direto', () => {
  // O gerente não é o responsável DIRETO da Ana, mas responde por ela
  expect(respondePor(LIDER, ANA, REDE)).toBe(true);
  expect(respondePor(GERENTE, ANA, REDE)).toBe(true);

  // E não vale para baixo nem para o lado
  expect(respondePor(ANA, LIDER, REDE)).toBe(false);
  expect(respondePor(OUTRA_LOJA, ANA, REDE)).toBe(false);
});

// ============================================================
// O ORGANOGRAMA MANDA
// ============================================================

test('POSICIONADO: quem a cadeia não indica perde a alçada que a regra dava', () => {
  // Este é o ponto do pedido. O líder do Balcão aprovaria a Ana pela regra
  // automática (mesmo setor, um nível acima). Mas a Ana foi pendurada em
  // OUTRO líder — e a partir daí só a cadeia dela decide.
  const ANA_SOB_GERENTE = { ...ANA, responsavelId: 'gerente' };
  const rede = [GERENTE, LIDER, ANA_SOB_GERENTE, RH];

  // A regra automática, sozinha, deixaria o líder aprovar
  expect(REGRA_AUTOMATICA(LIDER, ANA_SOB_GERENTE)).toBe(true);

  // O organograma tira essa alçada dele
  expect(temAlcadaSobre(LIDER, ANA_SOB_GERENTE, rede, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(GERENTE, ANA_SOB_GERENTE, rede, REGRA_AUTOMATICA)).toBe(true);
});

/**
 * NÃO POSICIONADO CAI PARA O RH — e não para o líder do setor.
 *
 * Havia uma rede de segurança: líder alcançava o setor inteiro, gerente
 * alcançava a loja. O efeito prático era a líder de Compras recebendo para
 * aprovar horas de gente que não é dela, só por dividirem o setor — a
 * cadeia dizia uma coisa e a fila mostrava outra.
 *
 * Ninguém fica sem aprovador: RH, Diretoria e TI enxergam a rede. E é
 * melhor assim — a pessoa vira pendência de quem pode consertar o
 * organograma, em vez de ser entregue a um líder que não responde por ela.
 */
test('NAO POSICIONADO: so o RH alcanca', () => {
  expect(estaPosicionado(PEDRO)).toBe(false);

  // Dividir o setor não é responder por alguém. Dividir a loja também não.
  expect(temAlcadaSobre(LIDER, PEDRO, REDE, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(GERENTE, PEDRO, REDE, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(OUTRA_LOJA, PEDRO, REDE, REGRA_AUTOMATICA)).toBe(false);

  // O RH continua alcançando: ninguém fica com a hora parada
  expect(temAlcadaSobre(RH, PEDRO, REDE, REGRA_AUTOMATICA)).toBe(true);
});

test('RH, Diretoria e TI decidem por fora da cadeia', () => {
  expect(temAlcadaSobre(RH, ANA, REDE, REGRA_AUTOMATICA)).toBe(true);
  expect(temAlcadaSobre(RH, PEDRO, REDE, REGRA_AUTOMATICA)).toBe(true);
});

/**
 * QUEM LIDERA DECIDE A PRÓPRIA HORA; QUEM NÃO LIDERA, NÃO.
 *
 * Era "ninguém, em hipótese alguma". Mudou por decisão do Elias: quem
 * lidera aprova também as suas.
 *
 * "Quem lidera" é ter gente PENDURADA ABAIXO no organograma — não é cargo
 * nem nível. Um gerente sem ninguém sob ele é subordinado como qualquer
 * outro, e quem decide por ele é quem está acima.
 */
test('quem lidera decide a propria hora; quem nao lidera, nao', () => {
  // A Ana não tem ninguém abaixo: continua sem decidir sobre si
  expect(temAlcadaSobre(ANA, ANA, REDE, REGRA_AUTOMATICA)).toBe(false);

  // O líder tem a Ana pendurada nele
  const comEquipe = [LIDER, { ...ANA, responsavelId: 'lider' }];
  expect(temAlcadaSobre(LIDER, LIDER, comEquipe, REGRA_AUTOMATICA)).toBe(true);

  // E nível não basta: gerente sem ninguém abaixo não decide a própria
  expect(temAlcadaSobre(GERENTE, GERENTE, [GERENTE, PEDRO], REGRA_AUTOMATICA)).toBe(false);
});

test('subordinado não aprova o próprio chefe', () => {
  const GERENTE_SOB_DIRETOR = { ...GERENTE, responsavelId: 'diretor' };
  const DIRETOR = pessoa('diretor', 4, { setor: 'Diretoria' });
  const rede = [DIRETOR, GERENTE_SOB_DIRETOR, LIDER, ANA];

  expect(temAlcadaSobre(ANA, GERENTE_SOB_DIRETOR, rede, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(LIDER, GERENTE_SOB_DIRETOR, rede, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(DIRETOR, GERENTE_SOB_DIRETOR, rede, REGRA_AUTOMATICA)).toBe(true);
});

// ============================================================
// CICLO: não pode ser criado, e não pode travar se aparecer
// ============================================================

test('não se pendura o chefe debaixo do próprio subordinado', () => {
  // Criar o ciclo deixaria os dois sem ninguém acima — e sem aprovador
  const r = podeSerResponsavelDe(ANA, GERENTE, REDE);
  expect(r.pode).toBe(false);
  expect(r.motivo).toContain('sem ninguém acima');

  expect(podeSerResponsavelDe(ANA, ANA, REDE).pode).toBe(false);

  // O que é legítimo continua passando
  expect(podeSerResponsavelDe(GERENTE, PEDRO, REDE).pode).toBe(true);
});

test('ciclo vindo do banco não trava o sistema', () => {
  // A tela impede criar, mas dado ruim pode existir. Se isto entrar em
  // recursão infinita, o navegador de quem abrir o RH morre.
  const A = pessoa('a', 2, { responsavelId: 'b' });
  const B = pessoa('b', 2, { responsavelId: 'a' });
  const ciclo = [A, B];

  expect(cadeiaAcimaDe(A, ciclo).length).toBeLessThan(5);
  expect(() => montarArvoreDaLoja('Pirassununga', ciclo)).not.toThrow();
  expect(temAlcadaSobre(A, B, ciclo, REGRA_AUTOMATICA)).toBe(true);
});

test('responsável que não existe mais não quebra a cadeia', () => {
  // Alguém desligado: o subordinado volta a cair na regra automática
  const ORFAO = pessoa('orfao', 1, { responsavelId: 'ja-foi-embora' });
  const rede = [GERENTE, LIDER, ORFAO];

  expect(cadeiaAcimaDe(ORFAO, rede)).toHaveLength(0);
  // Continua posicionado, então a cadeia manda — e a cadeia está vazia.
  // Sobra o RH, que é quem tem de reposicionar a pessoa.
  expect(temAlcadaSobre(LIDER, ORFAO, rede, REGRA_AUTOMATICA)).toBe(false);
  expect(temAlcadaSobre(RH, ORFAO, rede, REGRA_AUTOMATICA)).toBe(true);
});

// ============================================================
// A ÁRVORE POR LOJA
// ============================================================

test('a árvore da loja começa pelo nível mais alto', () => {
  const arvore = montarArvoreDaLoja('Pirassununga', REDE);
  const raizes = arvore.map((n) => n.colaborador.id);

  // Gerente encabeça; Pedro e o RH aparecem soltos por não terem responsável
  expect(raizes[0]).toBe('gerente');
  expect(raizes).toContain('pedro');

  const doGerente = arvore.find((n) => n.colaborador.id === 'gerente')!;
  expect(doGerente.subordinados.map((n) => n.colaborador.id)).toEqual(['lider']);
  // A contagem soma a cadeia inteira abaixo: líder + Ana
  expect(doGerente.totalAbaixo).toBe(2);
  expect(doGerente.subordinados[0].subordinados[0].colaborador.id).toBe('ana');
});

test('quem responde a alguém de OUTRA loja não some do quadro da loja dele', () => {
  // O caso real: a líder de Compras atua na rede toda e tem subordinados em
  // cinco unidades. Sem isto, eles sumiriam do quadro das próprias lojas.
  const LIDER_REDE = pessoa('lider-compras', 2, { loja: 'Rede', setor: 'Compras' });
  const COMPRADOR = pessoa('comprador-desc', 1, {
    loja: 'Descalvado',
    setor: 'Compras',
    responsavelId: 'lider-compras',
  });
  const rede = [LIDER_REDE, COMPRADOR];

  const arvore = montarArvoreDaLoja('Descalvado', rede);
  expect(arvore.map((n) => n.colaborador.id)).toContain('comprador-desc');

  // E a alçada dela sobre ele continua valendo, apesar das lojas diferentes
  expect(temAlcadaSobre(LIDER_REDE, COMPRADOR, rede, REGRA_AUTOMATICA)).toBe(true);
});

test('desligado não aparece no quadro', () => {
  const SAIU = pessoa('saiu', 1, { ativo: false, responsavelId: 'gerente' });
  const arvore = montarArvoreDaLoja('Pirassununga', [...REDE, SAIU]);
  const todosOsIds = JSON.stringify(arvore);

  expect(todosOsIds).not.toContain('saiu');
});

test('a lista de quem falta posicionar traz colaborador, não liderança', () => {
  const faltando = colaboradoresSemResponsavel(REDE).map((c) => c.id);

  expect(faltando).toContain('pedro');
  // Quem já está posicionado sai da lista
  expect(faltando).not.toContain('ana');
  // RH decide por fora da cadeia; cobrar um chefe para ele é ruído
  expect(faltando).not.toContain('rh');

  /**
   * O gerente NÃO entra aqui, mesmo sem chefe.
   *
   * Ele é a estrutura: aparece no alto da árvore da loja. Quando entrava
   * nesta lista, saía nos dois lados da tela ao mesmo tempo — encabeçando o
   * quadro e, ao lado, cobrado como se estivesse faltando posicionar.
   */
  expect(faltando).not.toContain('gerente');
  expect(faltando).not.toContain('lider');
});

test('a árvore da loja guarda a estrutura, não a fila de trabalho', () => {
  // Com 89 pessoas, colaborador solto na raiz enchia o quadro de cartões
  // avulsos e escondia justamente o que a tela existe para mostrar
  const arvore = montarArvoreDaLoja('Pirassununga', REDE, {
    semColaboradoresSoltos: true,
  });
  const raizes = arvore.map((n) => n.colaborador.id);

  expect(raizes).toContain('gerente');
  // Pedro é colaborador sem ninguém embaixo: é fila, não raiz
  expect(raizes).not.toContain('pedro');

  // Mas quem já tem gente pendurada continua aparecendo, seja qual for o
  // nível — senão a equipe dele sumiria junto
  const CHEFE_N1 = pessoa('chefe-n1', 1);
  const SOB_ELE = pessoa('sob-ele', 1, { responsavelId: 'chefe-n1' });
  const comEquipe = montarArvoreDaLoja('Pirassununga', [CHEFE_N1, SOB_ELE], {
    semColaboradoresSoltos: true,
  });
  expect(comEquipe.map((n) => n.colaborador.id)).toContain('chefe-n1');
});

test('sem a opção, a árvore segue trazendo todo mundo', () => {
  // A opção é da tela, não da regra: quem chamar sem ela continua vendo tudo
  const raizes = montarArvoreDaLoja('Pirassununga', REDE).map(
    (n) => n.colaborador.id
  );
  expect(raizes).toContain('pedro');
});

test('subordinados diretos ignoram os netos', () => {
  expect(subordinadosDiretos(GERENTE, REDE).map((c) => c.id)).toEqual(['lider']);
  expect(subordinadosDiretos(LIDER, REDE).map((c) => c.id)).toEqual(['ana']);
  expect(subordinadosDiretos(ANA, REDE)).toHaveLength(0);
});

// ============================================================
// QUEM APROVA ACOMPANHA; QUEM NÃO APROVA NÃO ACOMPANHA
//
// O painel de gestão mostra saldo de banco de horas. Se a lista de quem
// aparece lá não for exatamente a lista de quem a pessoa aprova, ou o gestor
// vê dado de jornada de quem não é dele, ou aprova às cegas.
// ============================================================

test('a equipe é exatamente quem a pessoa pode aprovar', () => {
  const equipe = minhaEquipe(GERENTE, REDE).map((c) => c.id);

  for (const c of REDE) {
    const apareceNaEquipe = equipe.includes(c.id);
    const podeAprovar = temAlcadaSobre(GERENTE, c, REDE, regraAutomaticaDeAlcada);
    expect(apareceNaEquipe).toBe(podeAprovar);
  }
});

/**
 * QUEM LIDERA ENTRA NA PRÓPRIA EQUIPE.
 *
 * Ficava de fora porque "o extrato dele é da aba Eu". Deixou de valer: ele
 * APROVA as próprias horas agora, e aprovar sem ver o extrato ao lado do da
 * equipe seria decidir no escuro.
 */
test('quem lidera entra na propria equipe; quem nao lidera, nao', () => {
  const comEquipe = [GERENTE, { ...ANA, responsavelId: 'gerente' }];
  expect(minhaEquipe(GERENTE, comEquipe).map((c) => c.id)).toContain('gerente');

  // Sem ninguém abaixo, ele não aparece nem para si: não há o que aprovar
  expect(minhaEquipe(GERENTE, [GERENTE, PEDRO]).map((c) => c.id)).not.toContain('gerente');
});

test('posicionar alguém em outra cadeia TIRA ele do painel do líder', () => {
  // O mesmo movimento que tira a alçada tira a visibilidade — é o ponto de
  // ter uma regra só
  const ANA_SOB_GERENTE = { ...ANA, responsavelId: 'gerente' };
  const rede = [GERENTE, LIDER, ANA_SOB_GERENTE];

  expect(minhaEquipe(LIDER, rede).map((c) => c.id)).not.toContain('ana');
  expect(minhaEquipe(GERENTE, rede).map((c) => c.id)).toContain('ana');
});

test('RH vê a rede inteira; colaborador não vê ninguém', () => {
  expect(minhaEquipe(RH, REDE).length).toBe(REDE.length - 1);
  expect(minhaEquipe(ANA, REDE)).toHaveLength(0);
});

test('gerente de outra loja não aparece na equipe de ninguém por engano', () => {
  expect(minhaEquipe(GERENTE, REDE).map((c) => c.id)).not.toContain('outra');
  expect(minhaEquipe(OUTRA_LOJA, REDE).map((c) => c.id)).not.toContain('ana');
  expect(minhaEquipe(OUTRA_LOJA, REDE).map((c) => c.id)).not.toContain('pedro');
});

test('desligado some da equipe', () => {
  const SAIU = pessoa('saiu', 1, { ativo: false, responsavelId: 'gerente' });
  expect(minhaEquipe(GERENTE, [...REDE, SAIU]).map((c) => c.id)).not.toContain('saiu');
});

test('A FILA DO RH É A CADEIA DELE, NÃO A REDE (15/12/2026)', () => {
  // A Dani lidera a Bia; a Ana é do líder; o Pedro não tem ninguém acima
  const DANI = pessoa('dani', 2, { setor: 'RH' });
  const BIA = pessoa('bia', 1, { setor: 'RH', responsavelId: 'dani' });
  const rede = [...REDE, DANI, BIA];

  expect(ehDaMinhaFila(DANI, BIA, rede)).toBe(true);
  // Ela lidera: aprova as próprias horas, como qualquer líder
  expect(ehDaMinhaFila(DANI, DANI, rede)).toBe(true);
  // Sem aprovador, cai nela, como o sino já fazia
  expect(ehDaMinhaFila(DANI, PEDRO, rede)).toBe(true);
  // A do líder não: a fila dela não é a de todos os líderes
  expect(ehDaMinhaFila(DANI, ANA, rede)).toBe(false);
  // A alçada não muda: continua decidindo sobre a Ana pela tela de RH
  expect(temAlcadaSobre(DANI, ANA, rede)).toBe(true);

  // Para quem não é do RH, a fila é a alçada — o TI segue com a rede inteira
  const TI = pessoa('ti', 5, { setor: 'TI' });
  for (const quem of [LIDER, GERENTE, TI]) {
    for (const alvo of rede) {
      expect(ehDaMinhaFila(quem, alvo, [...rede, TI])).toBe(temAlcadaSobre(quem, alvo, [...rede, TI]));
    }
  }
  expect(ehDaMinhaFila(TI, ANA, [...rede, TI])).toBe(true);
});
