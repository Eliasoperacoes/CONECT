/**
 * A CONFERÊNCIA DO LOTE que chega do RSYS (parcelasDoRsys.ts). Dados
 * INVENTADOS no formato do envio: os exemplos reais de cartão não entram
 * no repositório.
 */
import { describe, expect, test } from 'bun:test';
import { conferirLote, LIMITE_DO_LOTE, type LinhaParcelaRsys } from './parcelasDoRsys';

const parcela = (mudar: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: '1-900001',
  loja: 'Pirassununga',
  empresa: 1,
  departamento: '01',
  maquininha_rsys: '000000001 MAQUININHA TESTE',
  forma_pagamento: 'TESTE MASTER CREDITO',
  bandeira: 'Master',
  tipo: 'credito',
  autorizacao: '123456',
  data_venda: '2026-11-20',
  lancado_em: '2026-11-20T10:15:00',
  valor_venda: 300.0,
  parcelas: 3,
  parcela: 1,
  valor_parcela: 100.0,
  vencimento: '2026-12-21',
  taxa: 2.5,
  lancamento_caixa: 111111,
  duplicata: '222222/1',
  nf: 222222,
  serie: '3',
  pedido: 333333,
  usuario_rsys: 7,
  aviso_rsys: null,
  ...mudar,
});

const aceitas = (corpo: unknown): LinhaParcelaRsys[] => {
  const r = conferirLote(corpo);
  if (!r.ok) throw new Error(r.erro);
  return r.lote.parcelas;
};
const recusadas = (corpo: unknown) => {
  const r = conferirLote(corpo);
  if (!r.ok) throw new Error(r.erro);
  return r.lote.recusadas;
};

describe('o envelope do lote', () => {
  test('o formato do envio passa inteiro', () => {
    const r = conferirLote({ parcelas: [parcela()], removidas: ['1-800001'] });
    expect(r).toEqual({ ok: true, lote: { parcelas: [parcela() as unknown as LinhaParcelaRsys], removidas: ['1-800001'], recusadas: [] } });
  });

  test('só "removidas", ou só "parcelas", também vale', () => {
    expect(aceitas({ removidas: ['1-800001'] })).toEqual([]);
    expect(aceitas({ parcelas: [parcela()] })).toHaveLength(1);
  });

  test('o que não é lote volta 400, e nada passa', () => {
    for (const corpo of [null, 'x', [parcela()], { parcelas: 'x' }, { removidas: {} }]) {
      expect(conferirLote(corpo)).toMatchObject({ ok: false, status: 400 });
    }
  });

  test(`mais de ${LIMITE_DO_LOTE} parcelas volta 413, e nada passa`, () => {
    const muitas = Array.from({ length: LIMITE_DO_LOTE + 1 }, (_, i) => parcela({ id: `1-${900000 + i}` }));
    expect(conferirLote({ parcelas: muitas })).toMatchObject({ ok: false, status: 413 });
    expect(aceitas({ parcelas: muitas.slice(0, LIMITE_DO_LOTE) })).toHaveLength(LIMITE_DO_LOTE);
  });
});

describe('cada parcela', () => {
  test('o que vier a mais no envio não passa (nome de cliente, número de cartão)', () => {
    const [p] = aceitas({ parcelas: [parcela({ cliente: 'Fulano de Tal', cartao: '520048*****0000', cnpj: '00.000.000/0001-00' })] });
    expect(Object.keys(p)).not.toContain('cliente');
    expect(Object.keys(p)).not.toContain('cartao');
    expect(Object.keys(p)).not.toContain('cnpj');
    expect(Object.keys(p)).toHaveLength(24);
  });

  test('os casos de verdade do RSYS passam: sem autorização, sem departamento, parcelas = 0 e venda zerada', () => {
    const r = conferirLote({
      parcelas: [
        parcela({ id: '15-700001', loja: 'Palmeiras', empresa: 15, autorizacao: null }),
        parcela({ id: '15-700002', loja: 'Palmeiras', empresa: 15, departamento: null, aviso_rsys: 'Sem departamento' }),
        parcela({ id: '1-700003', parcelas: 0, valor_venda: 0, aviso_rsys: 'Parcelas não somam o total da venda' }),
        // O vencimento absurdo do RSYS (ano 5202) é guardado, com o aviso
        parcela({ id: '1-700004', vencimento: '5202-01-10', aviso_rsys: 'Vencimento inválido' }),
      ],
    });
    expect(r.ok && r.lote.recusadas).toEqual([]);
    expect(r.ok && r.lote.parcelas.map((p) => p.id)).toEqual(['15-700001', '15-700002', '1-700003', '1-700004']);
  });

  test('a parcela torta volta recusada, com o motivo; as outras seguem', () => {
    const casos: [Record<string, unknown>, string][] = [
      [{ id: 'abc' }, 'id fora do formato'],
      [{ id: '7-900001' }, 'empresa 1 não é a do id'],
      [{ loja: 'Rede' }, 'Loja desconhecida: Rede'],
      [{ loja: 'Leme' }, 'Loja desconhecida: Leme'],
      [{ maquininha_rsys: '' }, 'Sem maquininha_rsys'],
      [{ data_venda: '2026-02-30' }, 'data_venda não é uma data'],
      [{ vencimento: '10/12/2026' }, 'vencimento não é uma data'],
      [{ lancado_em: '2026-11-20 10:15' }, 'lancado_em não é data e hora'],
      [{ valor_parcela: '100,00' }, 'valor_parcela não é um valor'],
      [{ valor_parcela: 1e12 }, 'valor_parcela não é um valor'],
      [{ parcela: 0 }, 'parcela começa em 1'],
      [{ parcela: 1.5 }, 'parcela não é um número inteiro'],
      [{ nf: -3 }, 'nf não é um número inteiro'],
      [{ autorizacao: 123456 }, 'autorizacao não é texto'],
    ];
    for (const [mudar, motivo] of casos) {
      const r = recusadas({ parcelas: [parcela({ id: '1-500001' }), parcela(mudar)] });
      expect(r).toHaveLength(1);
      expect(r[0].motivo).toContain(motivo);
      expect(aceitas({ parcelas: [parcela({ id: '1-500001' }), parcela(mudar)] }).map((p) => p.id)).toEqual(['1-500001']);
    }
  });

  test('id repetido no mesmo lote: vale a última (o banco recusaria o lote)', () => {
    const r = aceitas({ parcelas: [parcela({ valor_parcela: 90 }), parcela({ id: '1-900002' }), parcela({ valor_parcela: 100 })] });
    expect(r.map((p) => [p.id, p.valor_parcela])).toEqual([
      ['1-900002', 100],
      ['1-900001', 100],
    ]);
  });

  test('em "parcelas" e em "removidas" ao mesmo tempo: a remoção vence, e a parcela aparece como recusada', () => {
    const r = conferirLote({ parcelas: [parcela()], removidas: ['1-900001'] });
    expect(r.ok && r.lote.parcelas).toEqual([]);
    expect(r.ok && r.lote.removidas).toEqual(['1-900001']);
    expect(r.ok && r.lote.recusadas).toEqual([{ id: '1-900001', motivo: 'Também está em "removidas": a remoção vale' }]);
  });

  test('removida com id torto volta recusada', () => {
    const r = conferirLote({ removidas: ['1-800001', 'x', 5] });
    expect(r.ok && r.lote.removidas).toEqual(['1-800001']);
    expect(r.ok && r.lote.recusadas.map((x) => x.id)).toEqual(['x', null]);
  });
});
