/**
 * OS CADASTROS SÓ QUANDO ALGUMA FICHA MUDOU (nuvem.sincronizarColaboradores, 30/10/2026).
 *
 * A carga dos cadastros roda a cada abertura do aplicativo e a cada volta
 * depois de o celular derrubar a conexão — 34 vezes por pessoa por dia,
 * medido em 30/10 — e trazia a rede inteira com as fichas reservadas. O
 * banco já conta as mudanças nas fichas (`colaboradores_versao`): contador
 * igual, nada desce.
 */
import { test, expect, mock, beforeEach, setSystemTime, afterEach } from 'bun:test';

class ArmazenamentoFalso {
  dados = new Map<string, string>();
  getItem(k: string) { return this.dados.has(k) ? this.dados.get(k)! : null; }
  setItem(k: string, v: string) { this.dados.set(k, String(v)); }
  removeItem(k: string) { this.dados.delete(k); }
  clear() { this.dados.clear(); }
  get length() { return this.dados.size; }
  key(i: number) { return [...this.dados.keys()][i] ?? null; }
}
const armazenamento = new ArmazenamentoFalso();
(globalThis as any).localStorage = armazenamento;

let versao: number | null = 7;
let fichas: any[] = [];
/** O que foi pedido ao banco, na ordem */
let pedidos: string[] = [];

const ficha = (id: string, nome: string) => ({
  id, nome, cargo: 'Vendedor', setor: 'Vendas', loja: 'Pirassununga', nivel: 1, foto: null,
  presenca: 'disponivel', visto_por_ultimo: 'Agora', ramal: null, responsavel_id: null, ativo: true,
  criado_em: '2026-10-01T00:00:00.000Z', ponto_desde: null,
});

const resposta = (data: any) => ({ data, error: null });
/** O que `contratos_anteriores()` devolve nesta carga */
let respostaDosContratos: any = resposta([]);
/** A publicação desta aba (`versaoDesteAplicativo`) */
let minhaVersao = 'desenvolvimento';
const versaoDeVerdade = await import('./versao');
mock.module('./versao', () => ({ ...versaoDeVerdade, versaoDesteAplicativo: () => minhaVersao }));

mock.module('./supabase', () => ({
  supabase: {
    from: (tabela: string) => {
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => {
          pedidos.push(tabela);
          return Promise.resolve(
            versao === null ? { data: null, error: { message: 'sem a tabela' } } : resposta([{ versao }])
          );
        },
        then: (f: any) => {
          pedidos.push(tabela);
          return Promise.resolve(resposta(fichas)).then(f);
        },
      };
      return q;
    },
    rpc: async (nome: string) => {
      pedidos.push(nome);
      if (nome === 'contratos_anteriores') return respostaDosContratos;
      return resposta(fichas.map((f) => ({ id: f.id, login: f.nome.toLowerCase() })));
    },
  },
  usandoNuvem: () => true,
  temSessaoViva: () => true,
  loginParaEmailInterno: (login: string) => `${login}@conecta.local`,
  normalizarLogin: (login: string) => login.trim().toLowerCase(),
}));
mock.module('./nuvemComunicacao', () => ({
  nuvemComunicacao: {
    sincronizarConversas: async () => true,
    sincronizarAvisos: async () => true,
    sincronizarConfiguracoes: async () => true,
    sincronizarAuditoria: async () => true,
    assinarAtualizacoes: () => () => {},
  },
}));

const { nuvem, abaMaisVelhaQueAGravacao, copiaDeFormatoVelho, FORMATO_DAS_FICHAS } = await import('./nuvem');

const AGORA = Date.parse('2026-10-30T13:00:00.000Z');
const cadastros = () => JSON.parse(armazenamento.getItem('conecta_v4_colaboradores') || '[]').map((c: any) => c.nome);
/** A lista inteira desceu: o diretório e as fichas reservadas */
// O histórico de contratos (contrato-com-data.sql, 22/12/2026) desce junto das fichas reservadas
const BAIXOU_TUDO = ['colaboradores_versao', 'colaboradores', 'fichas_reservadas', 'contratos_anteriores'];

beforeEach(() => {
  armazenamento.clear();
  armazenamento.setItem('conecta_v4_colaborador_atual', 'ana');
  versao = 7;
  fichas = [ficha('ana', 'Ana'), ficha('bia', 'Bia')];
  pedidos = [];
  respostaDosContratos = resposta([]);
  minhaVersao = 'desenvolvimento';
  setSystemTime(new Date(AGORA));
});
afterEach(() => setSystemTime());

test('a primeira carga baixa a rede inteira', async () => {
  expect(await nuvem.sincronizarColaboradores()).toBe(true);
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
  expect(cadastros()).toEqual(['Ana', 'Bia']);
});

test('CONTADOR IGUAL, NADA DESCE: a segunda carga só pergunta o número', async () => {
  await nuvem.sincronizarColaboradores();
  pedidos = [];
  expect(await nuvem.sincronizarColaboradores()).toBe(true);
  expect(pedidos).toEqual(['colaboradores_versao']);
  expect(cadastros()).toEqual(['Ana', 'Bia']);
});

test('alguma ficha mudou (contador subiu): baixa de novo', async () => {
  await nuvem.sincronizarColaboradores();
  versao = 8;
  fichas.push(ficha('cris', 'Cris'));
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
  expect(cadastros()).toEqual(['Ana', 'Bia', 'Cris']);
});

test('OUTRA PESSOA NO MESMO CELULAR baixa tudo — as fichas reservadas são por quem vê', async () => {
  await nuvem.sincronizarColaboradores();
  armazenamento.setItem('conecta_v4_colaborador_atual', 'bia');
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
});

test('passadas seis horas baixa tudo: a assinatura das fotos vence em oito', async () => {
  await nuvem.sincronizarColaboradores();
  setSystemTime(new Date(AGORA + 5 * 3600_000));
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos).toEqual(['colaboradores_versao']);
  setSystemTime(new Date(AGORA + 6 * 3600_000 + 1));
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
});

test('sem conseguir ler o contador, baixa tudo — sempre', async () => {
  versao = null;
  await nuvem.sincronizarColaboradores();
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
});

test('a lista sumiu do aparelho: baixa tudo, mesmo com o contador igual', async () => {
  await nuvem.sincronizarColaboradores();
  armazenamento.removeItem('conecta_v4_colaboradores');
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(cadastros()).toEqual(['Ana', 'Bia']);
});

// ------------------------------------------------------------
// OS CONTRATOS DE ANTES NA CÓPIA DO APARELHO (23/12/2026)
//
// O navegador do Elias tinha a cópia das fichas sem os contratos de antes,
// baixada às 08:25 de 23/12, depois da publicação: Pontos incompletos pedia
// para "Completar dia" com 4 batidas os dias em que Isaac e Vitor eram
// estagiários. Baixar a cópia de novo resolveu.
// ------------------------------------------------------------

const ESTAGIO = [{ ate: '2026-12-15', cargo: 'Estagiário(a)', setor: 'Estágio', turno: 'E3' }];
const contratosNaCopia = () =>
  Object.fromEntries(
    JSON.parse(armazenamento.getItem('conecta_v4_colaboradores') || '[]').map((c: any) => [c.nome, c.contratosAnteriores ?? null])
  );

test('os contratos de antes chegam à cópia, de quem os tem', async () => {
  respostaDosContratos = resposta([{ id: 'ana', contratos_anteriores: ESTAGIO }]);
  await nuvem.sincronizarColaboradores();
  expect(contratosNaCopia()).toEqual({ Ana: ESTAGIO, Bia: null });
});

test('A CÓPIA DE ANTES DOS CONTRATOS (sem formato) BAIXA DE NOVO, mesmo com o contador igual', async () => {
  await nuvem.sincronizarColaboradores();
  // O que uma publicação anterior a 23/12 deixou gravado: sem o formato
  const gravada = JSON.parse(armazenamento.getItem('conecta_v4_sinc_colaboradores')!);
  delete gravada.formato;
  armazenamento.setItem('conecta_v4_sinc_colaboradores', JSON.stringify(gravada));
  respostaDosContratos = resposta([{ id: 'ana', contratos_anteriores: ESTAGIO }]);
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
  expect(contratosNaCopia().Ana).toEqual(ESTAGIO);
  // E a cópia nova sai marcada: a carga seguinte não baixa de novo
  pedidos = [];
  await nuvem.sincronizarColaboradores();
  expect(pedidos).toEqual(['colaboradores_versao']);
});

test('CONTRATO QUE NÃO VEIO NÃO É "SEM CONTRATO": a cópia de antes fica e a próxima carga tenta de novo', async () => {
  respostaDosContratos = resposta([{ id: 'ana', contratos_anteriores: ESTAGIO }]);
  await nuvem.sincronizarColaboradores();
  versao = 8;
  respostaDosContratos = { data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } };
  expect(await nuvem.sincronizarColaboradores()).toBe(false);
  expect(contratosNaCopia().Ana).toEqual(ESTAGIO);
  // O contador não foi marcado como em dia: a próxima carga baixa tudo
  respostaDosContratos = resposta([{ id: 'ana', contratos_anteriores: ESTAGIO }]);
  pedidos = [];
  expect(await nuvem.sincronizarColaboradores()).toBe(true);
  expect(pedidos.sort()).toEqual([...BAIXOU_TUDO].sort());
});

test('banco ainda sem a função dos contratos (PGRST202): as fichas descem, sem histórico — como antes', async () => {
  respostaDosContratos = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
  expect(await nuvem.sincronizarColaboradores()).toBe(true);
  expect(contratosNaCopia()).toEqual({ Ana: null, Bia: null });
});

test('A ABA DE UMA PUBLICAÇÃO MAIS VELHA NÃO GRAVA POR CIMA DA MAIS NOVA', async () => {
  minhaVersao = '2026-12-23T12:00:00.000Z';
  respostaDosContratos = resposta([{ id: 'ana', contratos_anteriores: ESTAGIO }]);
  await nuvem.sincronizarColaboradores();
  // A aba aberta ontem, com a lista que ela traria (sem a Ana com contrato)
  minhaVersao = '2026-12-22T10:00:00.000Z';
  versao = 8;
  respostaDosContratos = resposta([]);
  expect(await nuvem.sincronizarColaboradores()).toBe(true);
  expect(contratosNaCopia().Ana).toEqual(ESTAGIO);
  expect(JSON.parse(armazenamento.getItem('conecta_v4_sinc_colaboradores')!).build).toBe('2026-12-23T12:00:00.000Z');
  // A aba da mesma publicação, ou de uma mais nova, grava normalmente
  minhaVersao = '2026-12-24T08:00:00.000Z';
  await nuvem.sincronizarColaboradores();
  expect(contratosNaCopia().Ana).toBeNull();
});

test('quem é mais velha: publicação em ISO; desenvolvimento e cópia sem carimbo não travam ninguém', () => {
  const gravadaPor = (build?: string) => ({ versao: 1, dono: null, em: 0, formato: FORMATO_DAS_FICHAS, build });
  expect(abaMaisVelhaQueAGravacao('2026-12-22T10:00:00.000Z', gravadaPor('2026-12-23T12:00:00.000Z'))).toBe(true);
  expect(abaMaisVelhaQueAGravacao('2026-12-23T12:00:00.000Z', gravadaPor('2026-12-23T12:00:00.000Z'))).toBe(false);
  expect(abaMaisVelhaQueAGravacao('2026-12-24T08:00:00.000Z', gravadaPor('2026-12-23T12:00:00.000Z'))).toBe(false);
  expect(abaMaisVelhaQueAGravacao('desenvolvimento', gravadaPor('2026-12-23T12:00:00.000Z'))).toBe(false);
  expect(abaMaisVelhaQueAGravacao('2026-12-22T10:00:00.000Z', gravadaPor('desenvolvimento'))).toBe(false);
  expect(abaMaisVelhaQueAGravacao('2026-12-22T10:00:00.000Z', gravadaPor(undefined))).toBe(false);
  expect(abaMaisVelhaQueAGravacao('2026-12-22T10:00:00.000Z', null)).toBe(false);
});

test('a cópia que outra aba gravou é de formato velho? (o aviso entre abas)', () => {
  expect(copiaDeFormatoVelho(JSON.stringify({ versao: 7, dono: 'ana', em: 1 }))).toBe(true);
  expect(copiaDeFormatoVelho(JSON.stringify({ versao: 7, dono: 'ana', em: 1, formato: FORMATO_DAS_FICHAS }))).toBe(false);
  // Apagada (contador ilegível) não é cópia velha: reagir aqui faria as abas se chamarem sem fim
  expect(copiaDeFormatoVelho(null)).toBe(false);
  expect(copiaDeFormatoVelho('{lixo')).toBe(false);
});

test('a aba percebe a cópia velha gravada por outra e baixa de novo', () => {
  const fonte = require('fs').readFileSync(require('path').join(import.meta.dir, 'nuvem.ts'), 'utf8');
  expect(fonte).toMatch(
    /addEventListener\('storage'[\s\S]{0,200}CHAVE_SINC_COLABORADORES && copiaDeFormatoVelho\(e\.newValue\)\) void nuvem\.sincronizarColaboradores\(\)/
  );
});
