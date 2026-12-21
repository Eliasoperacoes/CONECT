/**
 * A ESCALA NO APARELHO: a última guardada vira a vigente ao abrir; guardada
 * torta não derruba nada; o Sair a apaga. Dados INVENTADOS.
 */
import { test, expect } from 'bun:test';
import { carregarEscalaDoAparelho, CHAVE_ESCALA, esquecerEscala } from './escalaCache';
import { estaNaEscala, registrarEscala } from './escalaVigente';
import { limparAoSair } from './limpezaDoAparelho';

const guardado = (texto: string | null) => ({ getItem: (k: string) => (k === CHAVE_ESCALA ? texto : null) });
const ESCALA = {
  pessoas: [{ colaboradorId: 'ana', fazRodizio: true, horario: { entrada: '07:30', saida: '17:30' } }],
  dias: [{ colaboradorId: 'ana', dia: '2027-01-05', codigo: 'trabalha' }],
};

test('ao abrir, a última escala guardada vira a vigente', () => {
  registrarEscala([], []);
  carregarEscalaDoAparelho(guardado(JSON.stringify(ESCALA)));
  expect(estaNaEscala('ana', '2027-01-05')).toBe(true);
});

test('nada guardado, ou guardado torto: a escala fica como estava, sem erro', () => {
  registrarEscala([], []);
  carregarEscalaDoAparelho(guardado(null));
  carregarEscalaDoAparelho(guardado('{torto'));
  carregarEscalaDoAparelho(guardado('{"pessoas": 3}'));
  expect(estaNaEscala('ana', '2027-01-05')).toBe(false);
});

test('o Sair esvazia a escala da memória da aba: quem entra depois não herda a de quem saiu', async () => {
  carregarEscalaDoAparelho(guardado(JSON.stringify(ESCALA)));
  expect(estaNaEscala('ana', '2027-01-05')).toBe(true);
  esquecerEscala();
  expect(estaNaEscala('ana', '2027-01-05')).toBe(false);
  const nuvem = await Bun.file(new URL('./nuvem.ts', import.meta.url)).text();
  const sair = nuvem.slice(nuvem.indexOf('async sair(): Promise<void> {'), nuvem.indexOf('async temSessao()'));
  expect(sair).toContain('esquecerEscala();');
});

test('o Sair apaga a escala guardada (é dado das pessoas)', () => {
  const dados = new Map<string, string>([[CHAVE_ESCALA, '{}'], ['conecta_v4_tema', 'escuro']]);
  const armazenamento = {
    get length() { return dados.size; },
    key: (i: number) => [...dados.keys()][i] ?? null,
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => void dados.set(k, v),
    removeItem: (k: string) => void dados.delete(k),
    clear: () => dados.clear(),
  } as Storage;
  limparAoSair(armazenamento);
  expect([...dados.keys()]).toEqual(['conecta_v4_tema']);
});
