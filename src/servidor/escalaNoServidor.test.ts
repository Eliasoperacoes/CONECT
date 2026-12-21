/**
 * A ESCALA NAS FUNÇÕES DE SERVIDOR: o que se lê (semanas inteiras, tabelas
 * opcionais) e o que fica registrado para `turnoDe` e a apuração. Dados
 * INVENTADOS.
 */
import { test, expect } from 'bun:test';
import { carregarEscala, domingoDaSemana } from './escalaNoServidor';
import { estaNaEscala, abonoDaSemanaDe } from '../servicos/escalaVigente';
import { turnoDe } from '../tipos';

const pedidos: string[] = [];
const lerDe =
  (tabelas: Record<string, unknown[]>) =>
  async <T,>(caminho: string, opcional?: boolean): Promise<T[]> => {
    pedidos.push(`${caminho}${opcional ? ' (opcional)' : ''}`);
    return (tabelas[caminho.split('?')[0]] ?? []) as T[];
  };

test('lê as semanas inteiras do período (o sábado decide o dia de 9h), com as tabelas opcionais', async () => {
  pedidos.length = 0;
  await carregarEscala(lerDe({}), '2027-01-06', '2027-01-06');
  expect(pedidos).toEqual([
    'escala_pessoas?select=colaborador_id,faz_rodizio,entrada,saida,intervalo_saida,intervalo_retorno,desde,fora&order=colaborador_id,desde (opcional)',
    'escala_dias?select=colaborador_id,dia,codigo&dia=gte.2027-01-04&dia=lte.2027-01-10&order=colaborador_id,dia (opcional)',
  ]);
  expect(['2027-01-04', '2027-01-09', '2027-01-10', '2027-01-11'].map(domingoDaSemana)).toEqual([
    '2027-01-10', '2027-01-10', '2027-01-10', '2027-01-17',
  ]);
});

test('o que veio do banco vira a escala vigente; sem as tabelas, ninguém está nela', async () => {
  const r = await carregarEscala(
    lerDe({
      escala_pessoas: [{ colaborador_id: 'ana', faz_rodizio: true, entrada: '07:30', saida: '17:30', intervalo_saida: '12:36', intervalo_retorno: '14:12' }],
      escala_dias: [
        { colaborador_id: 'ana', dia: '2027-01-04', codigo: 'folga' },
        ...['05', '06', '07', '08', '09'].map((d) => ({ colaborador_id: 'ana', dia: `2027-01-${d}`, codigo: 'trabalha' })),
      ],
    }),
    '2027-01-05',
    '2027-01-05'
  );
  expect(r).toEqual({ pessoas: 1, dias: 6 });
  expect(estaNaEscala('ana', '2027-01-05')).toBe(true);
  expect(turnoDe({ id: 'ana', turno: 'A' }, '2027-01-05')).toMatchObject({ chave: 'ESCALA', intervalo: { retorno: '13:36' } });
  expect(abonoDaSemanaDe('ana', '2027-01-04')).toBe(120);

  await carregarEscala(lerDe({}), '2027-01-05', '2027-01-05');
  expect(estaNaEscala('ana', '2027-01-05')).toBe(false);
  expect(turnoDe({ id: 'ana', turno: 'A' }, '2027-01-05').chave).toBe('A');
});
