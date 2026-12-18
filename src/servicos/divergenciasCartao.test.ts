/**
 * O que a tela das divergências calcula (divergenciasCartao.ts), e as
 * regras que moram nos dois lados — tela e cartoes-cruzamento.sql — e não
 * podem divergir: os tipos e o tamanho mínimo do motivo. Dados INVENTADOS.
 */
import { describe, expect, test } from 'bun:test';
import { lerSql } from '../../scripts/bancoLocal';
import {
  combinaComBusca,
  comoFechou,
  conferirMaquininhasDoExtrato,
  nomeDeComparar,
  contarPorTipo,
  maquininhasDaLista,
  resumoDaDivergencia,
  nomesDoTexto,
  ordemDaDivergencia,
  paraDivergencia,
  registroDaParcela,
  vendasDasParcelas,
  NOME_DO_TIPO,
  O_QUE_FAZER,
  TIPOS_DE_DIVERGENCIA,
  ACOES_DA_LOJA,
  acaoDoTipo,
  type Divergencia,
  type LinhaNaDivergencia,
  type ParcelaNaDivergencia,
} from './divergenciasCartao';

const parcela = (mudar: Partial<ParcelaNaDivergencia> = {}): ParcelaNaDivergencia => ({
  id: '1-9001',
  maquininha: 'PRONTO',
  forma_pagamento: 'PRONTO VISA CREDITO',
  autorizacao: '123456',
  data_venda: '2026-07-30',
  valor_venda: 600,
  parcelas: 6,
  parcela: 5,
  valor_parcela: 100,
  vencimento: '2026-12-28',
  lancamento_caixa: 111111,
  duplicata: '022222/1',
  nf: 22222,
  serie: '3',
  pedido: 3333333,
  usuario_rsys: 44,
  aviso_rsys: null,
  ...mudar,
});

const linha = (mudar: Partial<LinhaNaDivergencia> = {}): LinhaNaDivergencia => ({
  arquivo: 'extrato.xlsx',
  estabelecimento: 'PAGSEGURO 1',
  data_venda: '2026-07-30',
  data_pagamento: '2026-12-28',
  autorizacao: 'AB12C',
  nsu: '998877',
  parcela: 5,
  parcelas: 8,
  valor_bruto: 75,
  valor_liquido: null,
  ...mudar,
});

const divergencia = (mudar: Partial<Divergencia> = {}): Divergencia => ({
  id: 1,
  loja: 'Pirassununga',
  tipo: 'parcelas_diferentes',
  maquininha: 'Pronto 8',
  dia: '2026-07-30',
  rsys: [],
  extrato: [],
  candidatos: [],
  abertaEm: '2026-12-12T12:00:00Z',
  fechadaEm: null,
  fechadaComo: null,
  fechadaPorNome: null,
  justificativa: null,
  ...mudar,
});

describe('a linha da tabela', () => {
  test('o extrato ao lado da parcela do RSYS de mesmo número, não da primeira', () => {
    const r = resumoDaDivergencia(
      divergencia({
        extrato: [linha(), linha({ parcela: 6, autorizacao: null })],
        rsys: [parcela({ id: 'a', parcela: 4, valor_parcela: 99 }), parcela({ id: 'b', parcela: 5 }), parcela({ id: 'c', parcela: 6 })],
      })
    );
    expect(r.extrato).toEqual({ valor: 75, liquido: false, parcela: '5/8', mais: 1, maquininha: null });
    expect(r.rsys).toEqual({ valor: 100, liquido: false, parcela: '5/6', mais: 0, maquininha: 'PRONTO' });
    expect(r.referencia).toBe('Aut. AB12C');
  });

  test('a venda inteira (Credmoura) compara o total; a Pronto mostra o líquido', () => {
    const credmoura = resumoDaDivergencia(divergencia({ extrato: [linha({ parcela: null, parcelas: 6, valor_bruto: 610 })], rsys: [parcela()] }));
    expect(credmoura.extrato).toMatchObject({ valor: 610, parcela: '6x' });
    expect(credmoura.rsys).toMatchObject({ valor: 600, parcela: '6x' });
    expect(resumoDaDivergencia(divergencia({ extrato: [linha({ valor_bruto: null, valor_liquido: 97.5 })] })).extrato).toMatchObject({
      valor: 97.5,
      liquido: true,
    });
  });

  test('a autorização divergente mostra as duas, a do extrato primeiro; nos outros tipos, só uma', () => {
    const lados = { extrato: [linha({ autorizacao: '731906' })], rsys: [parcela({ parcela: 5, autorizacao: '731905' })] };
    expect(resumoDaDivergencia(divergencia({ tipo: 'autorizacao_divergente', ...lados })).referencia).toBe('Aut. 731906 × 731905');
    expect(resumoDaDivergencia(divergencia({ tipo: 'valor_diferente', ...lados })).referencia).toBe('Aut. 731906');
    expect(NOME_DO_TIPO.autorizacao_divergente).toBe('Autorização divergente');
    expect(NOME_DO_TIPO.parcelas_diferentes).toBe('Parcelas divergentes');
  });

  test('a pergunta "É a mesma venda?" mostra a autorização da linha e a da venda sugerida', () => {
    const d = divergencia({ tipo: 'mesma_venda', extrato: [linha({ autorizacao: 'Q7XK2M' })], candidatos: [parcela({ autorizacao: '640118' })] });
    expect(resumoDaDivergencia(d).referencia).toBe('Aut. Q7XK2M × 640118');
    // A coluna do RSYS mostra a venda sugerida, e não "não tem"
    expect(resumoDaDivergencia(d).rsys).toMatchObject({ valor: 100, parcela: '5/6' });
  });

  test('"só no RSYS" não tem extrato; "confirmar par" conta as vendas candidatas; sem autorização, o NSU ou o lançamento', () => {
    const soRsys = resumoDaDivergencia(divergencia({ rsys: [parcela({ autorizacao: null })] }));
    expect(soRsys.extrato).toBeNull();
    expect(soRsys.referencia).toBe('Lanç. 111111');
    const par = resumoDaDivergencia(
      divergencia({
        extrato: [linha({ autorizacao: null })],
        candidatos: [parcela({ id: 'x' }), parcela({ id: 'y', parcela: 6 }), parcela({ id: 'z', lancamento_caixa: 2 })],
      })
    );
    expect(par.candidatas).toBe(2);
    expect(par.rsys).toBeNull();
    expect(par.referencia).toBe('NSU 998877');
  });

  test('a busca acha pela autorização, NSU, lançamento, NF, valor com vírgula ou ponto — e não acha o que não está', () => {
    const d = divergencia({ extrato: [linha({ valor_bruto: 44.83 })], candidatos: [parcela({ lancamento_caixa: 30564, nf: 6710 })] });
    for (const termo of ['ab12c', '998877', '30564', '6710', '44,83', '44.83', 'pirassun', '  ']) expect(combinaComBusca(d, termo)).toBe(true);
    for (const termo of ['30565', '44,84', 'palmeiras']) expect(combinaComBusca(d, termo)).toBe(false);
  });

  test('as maquininhas do filtro: uma vez cada, em ordem, sem vazio', () => {
    expect(maquininhasDaLista([{ maquininha: 'Pronto 8' }, { maquininha: null }, { maquininha: 'Credmoura' }, { maquininha: 'Pronto 8' }])).toEqual([
      'Credmoura',
      'Pronto 8',
    ]);
  });
});

describe('a maquininha do extrato, antes de gravar', () => {
  const cadastro = [
    { loja: 'Palmeiras', nome: 'PagSeguro 796358055', noExtrato: ['PAGSEGURO 796358055'] },
    { loja: 'Pirassununga', nome: 'PagSeguro 793499785', noExtrato: ['PAGSEGURO  793499785'] },
  ];

  test('o extrato de Palmeiras subido em Pirassununga: avisa de quem ela é', () => {
    expect(conferirMaquininhasDoExtrato('Pirassununga', ['PAGSEGURO 796358055'], cadastro)).toEqual([
      { estabelecimento: 'PAGSEGURO 796358055', situacao: 'outra_loja', maquininha: 'PagSeguro 796358055', lojas: ['Palmeiras'] },
    ]);
  });

  test('a da loja entra, mesmo com espaço e maiúscula diferentes; a sem cadastro é dita', () => {
    expect(conferirMaquininhasDoExtrato('Pirassununga', ['pagseguro 793499785 ', 'STONE 1'], cadastro)).toEqual([
      { estabelecimento: 'pagseguro 793499785 ', situacao: 'desta_loja', maquininha: 'PagSeguro 793499785', lojas: [] },
      { estabelecimento: 'STONE 1', situacao: 'sem_cadastro', maquininha: null, lojas: [] },
    ]);
  });

  test('o nome de comparar é o mesmo de cartoes_nome() no banco', () => {
    expect(nomeDeComparar('  Pronto  8 -\tMalachias ')).toBe('PRONTO 8 - MALACHIAS');
    expect(lerSql('cartoes-cruzamento.sql')).toContain(`upper(btrim(regexp_replace(coalesce(p, ''), '\\s+', ' ', 'g')))`);
  });
});

describe('o que a loja lê', () => {
  test('os números de registro do RSYS, para achar o lançamento (seção 6)', () => {
    expect(registroDaParcela(parcela())).toBe('Lançamento 111111 · Duplicata 022222/1 · NF 22222/3 · Pedido 3333333 · Usuário 44');
  });

  test('o que o RSYS não trouxe fica de fora, sem "null" no meio', () => {
    expect(registroDaParcela(parcela({ duplicata: null, nf: null, pedido: null }))).toBe('Lançamento 111111 · Usuário 44');
    expect(registroDaParcela(parcela({ serie: null }))).toContain('NF 22222 ·');
  });

  test('as parcelas viram vendas pelo lançamento — o registro aparece uma vez por venda', () => {
    const vendas = vendasDasParcelas([
      parcela({ id: '1-1' }),
      parcela({ id: '1-2', parcela: 6 }),
      parcela({ id: '1-3', lancamento_caixa: 222222 }),
      parcela({ id: '1-4', lancamento_caixa: null }),
    ]);
    expect(vendas.map((v) => v.map((p) => p.id))).toEqual([['1-1', '1-2'], ['1-3'], ['1-4']]);
  });

  test('a contagem dos filtros: todo tipo aparece, mesmo com zero', () => {
    const conta = contarPorTipo([{ tipo: 'so_rsys' }, { tipo: 'so_rsys' }, { tipo: 'confirmar_par' }]);
    expect(conta.so_rsys).toBe(2);
    expect(conta.confirmar_par).toBe(1);
    expect(conta.valor_diferente).toBe(0);
    expect(Object.keys(conta)).toEqual(TIPOS_DE_DIVERGENCIA);
  });

  test('como fechou: corrigida, a ciência (com ou sem observação), par confirmado', () => {
    const em = '2026-12-12T17:30:00Z';
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'corrigida', fechadaPorNome: null, justificativa: null })).toBe('Corrigida em 12/12/2026, 14:30');
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'cancelada', fechadaPorNome: null, justificativa: null })).toBe(
      'A maquininha cancelou a venda · fechou em 12/12/2026, 14:30'
    );
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'a_mao', fechadaPorNome: 'Ana Teste', justificativa: 'Estorno' })).toBe(
      'Ciente: Ana Teste em 12/12/2026, 14:30 · Estorno'
    );
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'a_mao', fechadaPorNome: 'Ana Teste', justificativa: null })).toBe('Ciente: Ana Teste em 12/12/2026, 14:30');
    expect(comoFechou({ fechadaEm: em, fechadaComo: 'par_confirmado', fechadaPorNome: 'Ana Teste', justificativa: null })).toBe(
      'Par confirmado por Ana Teste em 12/12/2026, 14:30'
    );
    expect(comoFechou({ fechadaEm: null, fechadaComo: null, fechadaPorNome: null, justificativa: null })).toBe('');
  });

  test('o que vem do banco: jsonb vazio ou ausente vira lista vazia', () => {
    const d = paraDivergencia({ id: '7', loja: 'Palmeiras', tipo: 'so_extrato', rsys: null, extrato: [{ nsu: '1' }], aberta_em: 'x' });
    expect(d.id).toBe(7);
    expect(d.rsys).toEqual([]);
    expect(d.candidatos).toEqual([]);
    expect(d.extrato).toHaveLength(1);
  });

  test('os nomes digitados da maquininha: um por linha, sem vazio, sem repetido, sem espaço sobrando', () => {
    expect(nomesDoTexto('  PAGSEGURO   1 \n\nPAGBANK\nPAGBANK\n')).toEqual(['PAGSEGURO 1', 'PAGBANK']);
  });

  test('todo tipo tem nome e o que fazer', () => {
    for (const t of TIPOS_DE_DIVERGENCIA) {
      expect(NOME_DO_TIPO[t]).toBeTruthy();
      expect(O_QUE_FAZER[t]).toBeTruthy();
    }
  });
});

describe('a tela pelo que a loja faz (Elias, 17/12/2026)', () => {
  test('todo tipo está em exatamente uma ação — tipo novo sem ação sumiria da tela', () => {
    const dasAcoes = ACOES_DA_LOJA.flatMap((a) => a.tipos);
    expect([...dasAcoes].sort()).toEqual([...TIPOS_DE_DIVERGENCIA].sort());
  });

  test('o que se corrige no RSYS, o que se escolhe, e o que falta de um lado', () => {
    expect(acaoDoTipo('autorizacao_divergente')).toBe('corrigir_no_rsys');
    expect(acaoDoTipo('cancelada_na_maquininha')).toBe('corrigir_no_rsys');
    expect(acaoDoTipo('mesma_venda')).toBe('escolher_a_venda');
    expect(acaoDoTipo('confirmar_par')).toBe('escolher_a_venda');
    expect(acaoDoTipo('so_extrato')).toBe('nao_achei_no_rsys');
    expect(acaoDoTipo('so_rsys')).toBe('nao_veio_no_extrato');
  });
});

describe('a ordem com os números (Elias, 17/12/2026)', () => {
  const ordem = (tipo: Divergencia['tipo'], l: Partial<LinhaNaDivergencia>, p: Partial<ParcelaNaDivergencia>, maquininha = 'PagSeguro 1') =>
    ordemDaDivergencia(divergencia({ tipo, maquininha, extrato: [linha(l)], rsys: [parcela(p)] }));

  test('cada tipo que se corrige no RSYS diz o que trocar, de qual para qual, e onde', () => {
    expect(ordem('autorizacao_divergente', { autorizacao: '731906' }, { autorizacao: '731905' })).toBe(
      'Troque a autorização 731905 por 731906 no lançamento 111111.'
    );
    expect(ordem('parcelas_diferentes', {}, {})).toBe('Troque 6 parcelas por 8 no lançamento 111111.');
    expect(ordem('valor_diferente', { valor_bruto: 50 }, { valor_parcela: 66.67 })).toBe(
      'Troque R$\u00a066,67 por R$\u00a050,00 na parcela 5/6 no lançamento 111111 — ou dê ciência, se o erro é do extrato.'
    );
    expect(ordem('maquininha_trocada', {}, { forma_pagamento: 'CIELO VISA CREDITO' })).toBe(
      'Troque a forma de pagamento CIELO VISA CREDITO por uma da PagSeguro 1 no lançamento 111111.'
    );
    expect(ordem('cancelada_na_maquininha', {}, {})).toBe('Cancele no RSYS o lançamento 111111.');
  });

  test('a parcela do RSYS é a de mesmo número da linha, não a primeira', () => {
    const d = divergencia({
      tipo: 'autorizacao_divergente',
      extrato: [linha({ parcela: 6, autorizacao: '731906' })],
      rsys: [parcela({ parcela: 5, autorizacao: 'X', lancamento_caixa: 1 }), parcela({ parcela: 6, autorizacao: '731905', lancamento_caixa: 2 })],
    });
    expect(ordemDaDivergencia(d)).toBe('Troque a autorização 731905 por 731906 no lançamento 2.');
  });

  test('sem o número para trocar, não inventa: vale a explicação do tipo', () => {
    // Só o líquido (Pronto, Credmoura): não é o valor que o RSYS guarda
    expect(ordem('valor_diferente', { valor_bruto: null, valor_liquido: 97.5 }, {})).toBeNull();
    expect(ordem('autorizacao_divergente', { autorizacao: null }, {})).toBeNull();
    expect(ordemDaDivergencia(divergencia({ tipo: 'so_extrato', extrato: [linha()] }))).toBeNull();
    expect(ordemDaDivergencia(divergencia({ tipo: 'so_rsys', rsys: [parcela()] }))).toBeNull();
    // Sem lançamento, a data da venda
    expect(ordem('cancelada_na_maquininha', {}, { lancamento_caixa: null })).toBe('Cancele no RSYS a venda de 30/07/2026.');
  });
});

describe('a tela e o banco dizem o mesmo (cartoes-cruzamento.sql)', () => {
  const sql = lerSql('cartoes-cruzamento.sql');

  test('os tipos de divergência são os mesmos, na mesma ordem', () => {
    const doBanco = /tipo\s+text not null check \(tipo in \(([^)]*)\)\)/.exec(sql)?.[1];
    expect(doBanco).toBeTruthy();
    expect([...doBanco!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(TIPOS_DE_DIVERGENCIA);
  });

  test('os deltas que trocam a lista de tipos trazem a mesma lista', () => {
    // Rodar um deles de novo com a lista velha recusaria os tipos novos
    for (const f of [
      'cartoes-avisos-so-na-divergencia.sql',
      'cartoes-cancelamentos-pronto-sipag.sql',
      'cartoes-autorizacao-divergente.sql',
      'cartoes-mesma-venda.sql',
    ]) {
      const doDelta = /add constraint cartoes_divergencias_tipo_check\s+check \(tipo in \(([^)]*)\)\)/.exec(lerSql(f))?.[1];
      expect(doDelta).toBeTruthy();
      expect([...doDelta!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual(TIPOS_DE_DIVERGENCIA);
    }
  });

});

describe('a ciência na tela (Elias, 17/12/2026)', () => {
  const tela = () => require('fs').readFileSync(require('path').join(import.meta.dir, '../componentes/TelaDivergenciasCartoes.tsx'), 'utf8') as string;

  test('"Ciente" fecha sem exigir texto: o botão não depende da observação', () => {
    const fonte = tela();
    expect(fonte).toContain('onClick={() => fazer(() => aoFechar(observacao))}');
    expect(fonte).not.toMatch(/disabled=\{[^}]*observacao/);
    expect(fonte).not.toContain('motivoServe');
  });

  test('a seleção só existe nas abertas, e o lote vai só com as marcadas da lista à vista', () => {
    const fonte = tela();
    expect(fonte).toContain("const marcando = situacao === 'abertas';");
    expect(fonte).toContain('aoMarcar={marcando ? () => marcar(d.id) : undefined}');
    expect(fonte).toContain('const marcadasNaLista = marcando ? visiveis.filter((d) => marcadas.has(d.id)) : [];');
    expect(fonte).toContain('servico.darCiencia(ids, observacao)');
    // Trocou o filtro, a seleção recomeça: não se fecha o que saiu da vista
    expect(fonte).toMatch(/setMarcadas\(new Set\(\)\);\n {2}\}, \[situacao, acao, tipo, loja, maquininha, busca\]\);/);
  });
});

describe('a aba Fechadas pelas conferências (Elias, 17/12/2026)', () => {
  /** Um cliente falso que anota cada passo da consulta. */
  const clienteQueAnota = () => {
    const passos: string[] = [];
    const consulta: Record<string, unknown> = {};
    for (const m of ['select', 'not', 'is', 'eq', 'order', 'limit']) {
      consulta[m] = (...args: unknown[]) => {
        passos.push(`${m}(${args.map((a) => JSON.stringify(a)).join(', ')})`);
        return consulta;
      };
    }
    consulta.then = (ok: (r: unknown) => void) => ok({ data: [], error: null });
    return { passos, cliente: { from: (t: string) => (passos.push(`from(${t})`), consulta) } };
  };

  test('a lista solta deixa de fora as divergências de conferência concluída', async () => {
    const { divergenciasPeloSupabase } = await import('./divergenciasCartao');
    const { passos, cliente } = clienteQueAnota();
    await divergenciasPeloSupabase(cliente as never).fechadas();
    expect(passos).toContain('is("conferencia_id", null)');
    expect(passos).toContain('not("fechada_em", "is", null)');
  });

  test('a aba Fechadas mostra as conferências concluídas, filtradas pela loja', () => {
    const fonte = require('fs').readFileSync(require('path').join(import.meta.dir, '../componentes/TelaDivergenciasCartoes.tsx'), 'utf8') as string;
    expect(fonte).toContain("{situacao === 'fechadas' && servicoDeConferencias && (");
    expect(fonte).toContain('conferencias={loja ? concluidas.filter((c) => c.loja === loja) : concluidas}');
  });
});
