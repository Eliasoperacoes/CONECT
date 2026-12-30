/**
 * O SERVIÇO DO REP-P: QUEDA E VOLTA (servico-do-rep.sql). Anexo IX, item
 * 6.4, e o registro tipo "6" do AFD: "08" indisponibilidade e "07"
 * disponibilidade de serviço, gravados pelo vigia em cada estabelecimento,
 * na sequência de NSR do próprio estabelecimento.
 */
import { test, expect, beforeAll } from 'bun:test';
import { readFileSync } from 'node:fs';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;

const ANA = '00000000-0000-0000-0000-0000000000f1';
const RITA = '00000000-0000-0000-0000-0000000000f2';
const MATRIZ = '05041606000199';
const PAVAN = '59527572000176';

const pos = (l: string, de: number, ate: number) => l.slice(de - 1, ate);

const q = async <T>(sql: string) => (await banco.db.query<T>(sql)).rows;

/** Põe o último sinal de vida N minutos atrás e chama o vigia. */
const vigiarDepoisDe = async (minutos: number) => {
  await banco.db.exec(`update public.vigia_servico_rep set ultimo_sinal = now() - interval '${minutos} minutes' where id`);
  return (await q<{ n: number }>(`select public.vigiar_servico_rep() as n`))[0].n;
};

const eventosDoServico = () =>
  q<{ cnpj: string; nsr: number; evento: string; gravado_em: string; anotado_em: string }>(
    `select cnpj, nsr::int as nsr, evento, gravado_em::text, anotado_em::text
       from public.eventos_rep where tipo = 6 order by cnpj, nsr`
  );

beforeAll(async () => {
  banco = await montarBancoLocal();
  expect(banco.errosDoEsquema).toEqual([]);
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${ANA}'), ('${RITA}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, cnpj, ativo) values
      ('ana', '${ANA}', 'Ana', 'ana', 'Balcão', 'Pirassununga', 1, '${MATRIZ}', true),
      ('rita', '${RITA}', 'Rita', 'rita', 'RH', 'Pirassununga', 2, '${MATRIZ}', true);
    insert into public.codigos_ponto_loja (loja, codigo) values ('Pirassununga', 'ABC123')
      on conflict (loja) do update set codigo = excluded.codigo;
    insert into public.identificacao_rep (desenvolvedor_tipo, desenvolvedor_documento, desenvolvedor_nome)
      values ('2', '12345678909', 'Dev Teste');
    insert into public.estabelecimentos (cnpj, razao_social, local) values
      ('${MATRIZ}', 'MALACHIAS AUTO PECAS LTDA', 'Av. Teste, 1'),
      ('${PAVAN}', 'MALACHIAS & PAVAN AUTOPECAS LTDA', 'Rua Teste, 2');
    insert into public.cpf_colaborador (colaborador_id, cpf) values ('ana', '12345678909');
  `);
}, 120_000);

test('o PRIMEIRO sinal só se anota: não há queda a gravar', async () => {
  expect((await q<{ n: number }>(`select public.vigiar_servico_rep() as n`))[0].n).toBe(0);
  expect(await q(`select 1 from public.vigia_servico_rep`)).toHaveLength(1);
  expect(await eventosDoServico()).toEqual([]);
});

test('intervalo de até 5 minutos é o agendamento atrasado, não queda', async () => {
  expect(await vigiarDepoisDe(4)).toBe(0);
  expect(await eventosDoServico()).toEqual([]);
});

test('QUEDA: em cada estabelecimento, "08" na hora do último sinal e "07" na volta, com o NSR do estabelecimento', async () => {
  const antes = await q<{ cnpj: string; ultimo: number }>(
    `select cnpj, ultimo::int as ultimo from public.contador_nsr_estabelecimento where cnpj in ('${MATRIZ}', '${PAVAN}') order by cnpj`
  );
  const sinal = (await q<{ s: string }>(`select (now() - interval '20 minutes')::text as s`))[0].s;
  await banco.db.exec(`update public.vigia_servico_rep set ultimo_sinal = '${sinal}' where id`);
  expect((await q<{ n: number }>(`select public.vigiar_servico_rep() as n`))[0].n).toBe(2);

  const ev = await eventosDoServico();
  expect(ev.map((e) => [e.cnpj, e.evento])).toEqual([
    [MATRIZ, '08'], [MATRIZ, '07'],
    [PAVAN, '08'], [PAVAN, '07'],
  ]);
  for (const cnpj of [MATRIZ, PAVAN]) {
    const doCnpj = ev.filter((e) => e.cnpj === cnpj);
    const ultimo = antes.find((a) => a.cnpj === cnpj)?.ultimo ?? 0;
    expect(doCnpj.map((e) => e.nsr)).toEqual([ultimo + 1, ultimo + 2]);
    // A queda é datada pelo último sinal; a volta, pela hora em que o vigia anotou
    expect(doCnpj[0].gravado_em).toBe(sinal);
    expect(doCnpj[1].gravado_em).toBe(doCnpj[1].anotado_em);
    expect(doCnpj[0].anotado_em).toBe(doCnpj[1].anotado_em);
  }
  // O sinal foi renovado: chamar de novo não grava outra queda
  expect((await q<{ n: number }>(`select public.vigiar_servico_rep() as n`))[0].n).toBe(0);
});

test('houve MARCAÇÃO on-line no intervalo: o banco estava de pé, quem parou foi o agendamento', async () => {
  const antes = (await eventosDoServico()).length;
  await banco.db.exec(`update public.vigia_servico_rep set ultimo_sinal = now() - interval '30 minutes' where id`);
  await banco.como(ANA);
  await banco.db.query(`select public.registrar_marcacao('ABC123', 'Pirassununga', null, '01')`);
  await banco.como(null);
  expect((await q<{ n: number }>(`select public.vigiar_servico_rep() as n`))[0].n).toBe(0);
  expect(await eventosDoServico()).toHaveLength(antes);
});

test('o evento do serviço é imutável como os outros, e o check só aceita 07 e 08 no tipo 6', async () => {
  const erro = async (sql: string) => {
    try {
      await banco.db.query(sql);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  expect(await erro(`delete from public.eventos_rep where tipo = 6`)).toContain('não se altera nem se apaga');
  expect(await erro(`insert into public.eventos_rep (cnpj, nsr, tipo, evento) values ('${MATRIZ}', 999001, 6, '02')`)).toContain('eventos_rep_evento_do_servico');
  expect(await erro(`insert into public.eventos_rep (cnpj, nsr, tipo) values ('${MATRIZ}', 999002, 6)`)).toContain('eventos_rep_evento_do_servico');
  expect(await erro(`insert into public.eventos_rep (cnpj, nsr, tipo, evento) values ('${MATRIZ}', 999003, 7, null)`)).toContain('eventos_rep_tipo_check');
});

test('quem loga não lê nem mexe no sinal de vida (sem policy), e a função não fica aberta a ele', async () => {
  await banco.como(RITA);
  const lidos = await q(`select * from public.vigia_servico_rep`);
  const r = await banco.db.query(`update public.vigia_servico_rep set ultimo_sinal = now() - interval '1 day'`);
  await banco.como(null);
  expect(lidos).toEqual([]);
  expect(r.affectedRows ?? 0).toBe(0);
  const d = readFileSync('supabase/servico-do-rep.sql', 'utf8');
  expect(d).toContain('revoke all on function public.vigiar_servico_rep() from public, anon, authenticated;');
});

test('o AFD traz o tipo "6": 36 posições, sem CRC, na ordem do NSR, e o trailer conta', async () => {
  await banco.como(RITA);
  const hoje = (await q<{ d: string }>(`select to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') as d`))[0].d;
  const r = await q<{ ordem: number; linha: string }>(`select * from public.gerar_afd('${MATRIZ}', '2026-01-01', '${hoje}')`);
  await banco.como(null);
  const linhas = r.sort((a, b) => a.ordem - b.ordem).map((l) => l.linha);
  const corpo = linhas.slice(1, -2);
  const seis = corpo.filter((l) => l[9] === '6');
  expect(seis).toHaveLength(2);
  const ev = (await eventosDoServico()).filter((e) => e.cnpj === MATRIZ);
  const dh = await q<{ d: string }>(
    `select public.afd_data_hora(gravado_em) as d from public.eventos_rep where tipo = 6 and cnpj = '${MATRIZ}' order by nsr`
  );
  seis.forEach((l, i) => {
    expect(l.length).toBe(36);
    expect(Number(pos(l, 1, 9))).toBe(ev[i].nsr);
    expect(pos(l, 11, 34)).toBe(dh[i].d);
    expect(pos(l, 35, 36)).toBe(ev[i].evento);
  });
  const nsrs = corpo.map((l) => Number(l.slice(0, 9)));
  expect(nsrs).toEqual([...nsrs].sort((a, b) => a - b));
  const trailer = linhas[linhas.length - 2];
  expect(pos(trailer, 46, 54)).toBe('000000002');
  expect(Number(pos(trailer, 55, 63))).toBe(corpo.filter((l) => l[9] === '7').length);
});

test('o esquema.sql traz o MESMO texto do delta, sem o agendamento; e o delta do AFD é o que roda depois', () => {
  const d = readFileSync('supabase/servico-do-rep.sql', 'utf8');
  const e = readFileSync('supabase/esquema.sql', 'utf8');
  const trecho = d.slice(d.indexOf('-- 1. O tipo "6" em eventos_rep'), d.indexOf('-- O AGENDAMENTO')).replace(/-- -+\n$/, '').trimEnd();
  expect(trecho.length).toBeGreaterThan(500);
  expect(e.includes(trecho)).toBe(true);
  expect(e.split('create or replace function public.vigiar_servico_rep(').length - 1).toBe(1);
  expect(e).not.toContain("cron.schedule('vigiar-servico-rep'");
  // O gerar_afd do delta do AFD (com o tipo 6) é o mesmo do esquema — conferido em arquivoFonteDeDados.test
  expect(lerSql('arquivo-fonte-de-dados.sql')).toContain("v.tipo = 6");
});
