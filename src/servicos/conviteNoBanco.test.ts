/**
 * O CONVITE NO BANCO (supabase/central-convite.sql).
 *
 * O banco montado de verdade (PGlite), cada pergunta no papel de uma
 * pessoa: quem o convite alcança responde com uma das opções até o prazo,
 * e troca a resposta até lá; quem publicou entrega o recado no chat
 * individual de cada um, sem duplicar; a lista de respostas fica com a
 * pessoa, com quem publicou e com quem publica na Central.
 */
import { test, expect, beforeAll } from 'bun:test';
import { montarBancoLocal, lerSql, type BancoLocal } from '../../scripts/bancoLocal';

let banco: BancoLocal;
const RH = '00000000-0000-0000-0000-0000000000c1'; // Dani, RH, nível 2: publica
const ANA = '00000000-0000-0000-0000-0000000000c2'; // Balcão, Pirassununga, nível 1
const BIA = '00000000-0000-0000-0000-0000000000c3'; // Balcão, Descalvado, nível 1
const LIA = '00000000-0000-0000-0000-0000000000c4'; // Líder de Descalvado, nível 2

const PRAZO_FUTURO = "now() + interval '2 days'";

beforeAll(async () => {
  banco = await montarBancoLocal();
  await banco.db.exec(lerSql('central-da-direcao.sql'));
  await banco.db.exec(lerSql('aviso-no-chat.sql'));
  await banco.db.exec(lerSql('central-convite.sql'));
  // Duas vezes, como o Elias pode rodar
  await banco.db.exec(lerSql('central-convite.sql'));
  await banco.db.exec(`
    alter table auth.users disable trigger all;
    insert into auth.users (id) values ('${RH}'), ('${ANA}'), ('${BIA}'), ('${LIA}');
    insert into public.colaboradores (id, auth_user_id, nome, login, setor, loja, nivel, ativo) values
      ('dani', '${RH}', 'Dani RH', 'dani', 'RH', 'Pirassununga', 2, true),
      ('ana', '${ANA}', 'Ana', 'ana', 'Balcão', 'Pirassununga', 1, true),
      ('bia', '${BIA}', 'Bia', 'bia', 'Balcão', 'Descalvado', 1, true),
      ('lia', '${LIA}', 'Lia', 'lia', 'Gerência', 'Descalvado', 2, true),
      ('ex', null, 'Ex-colaborador', 'ex', 'Balcão', 'Pirassununga', 1, false);

    -- A confraternização: para a rede toda, SIM / NÃO até depois de amanhã
    insert into public.avisos_rede (id, titulo, conteudo, autor_id, autor_nome, autor_cargo, destinos, opcoes_resposta, prazo_resposta)
    values ('festa', 'Confraternização 2026', 'Sexta, 19h', 'dani', 'Dani RH', 'RH',
            '[{"alcance":"rede","valor":""}]', '["SIM","NÃO"]', ${PRAZO_FUTURO});
    -- Só para Descalvado, QUERO / NÃO QUERO
    insert into public.avisos_rede (id, titulo, conteudo, autor_id, autor_nome, autor_cargo, destinos, opcoes_resposta, prazo_resposta)
    values ('camisa', 'Camiseta', 'Tamanho?', 'dani', 'Dani RH', 'RH',
            '[{"alcance":"loja","valor":"Descalvado"}]', '["QUERO","NÃO QUERO"]', ${PRAZO_FUTURO});
    -- Um convite que já fechou, e uma publicação comum
    insert into public.avisos_rede (id, titulo, conteudo, autor_id, autor_nome, autor_cargo, destinos, opcoes_resposta, prazo_resposta)
    values ('fechado', 'Amigo secreto', '...', 'dani', 'Dani RH', 'RH',
            '[{"alcance":"rede","valor":""}]', '["SIM","NÃO"]', now() - interval '1 hour');
    insert into public.avisos_rede (id, titulo, conteudo, autor_id, autor_nome, autor_cargo, destinos)
    values ('comum', 'Horário de fim de ano', '...', 'dani', 'Dani RH', 'RH', '[{"alcance":"rede","valor":""}]');
  `);
}, 120_000);

const como = async <T,>(uid: string, sql: string): Promise<T[] | string> => {
  await banco.como(uid);
  try {
    return (await banco.db.query<T>(sql)).rows;
  } catch (e) {
    return (e as Error).message;
  } finally {
    await banco.como(null);
  }
};

const responder = (uid: string, publicacao: string, resposta: string) =>
  como(uid, `select public.responder_publicacao('${publicacao}', '${resposta}')`);

const respostas = async () =>
  (
    await banco.db.query<{ p: string; quem: string; r: string }>(
      'select publicacao_id as p, colaborador_id as quem, resposta as r from public.respostas_publicacao order by 1, 2'
    )
  ).rows;

test('responde com uma das opções, e troca até o prazo', async () => {
  expect(await responder(ANA, 'festa', 'SIM')).not.toBeTypeOf('string');
  expect(await responder(ANA, 'festa', 'NÃO')).not.toBeTypeOf('string');
  expect(await respostas()).toEqual([{ p: 'festa', quem: 'ana', r: 'NÃO' }]);
  // Quem respondeu leu
  const lida = await banco.db.query<{ n: number }>("select count(*)::int as n from public.avisos_leitura where aviso_id = 'festa' and colaborador_id = 'ana'");
  expect(lida.rows[0].n).toBe(1);
});

test('fora das opções, fora do prazo, fora do alcance ou sem pergunta: recusa', async () => {
  expect(await responder(ANA, 'festa', 'TALVEZ')).toContain('uma das opções');
  expect(await responder(ANA, 'festa', 'sim')).toContain('uma das opções'); // a opção é o texto exato do botão
  expect(await responder(ANA, 'fechado', 'SIM')).toContain('O prazo para responder terminou');
  expect(await responder(ANA, 'camisa', 'QUERO')).toContain('não é para você'); // Ana é de Pirassununga
  expect(await responder(BIA, 'camisa', 'QUERO')).not.toBeTypeOf('string');
  expect(await responder(ANA, 'comum', 'SIM')).toContain('não pede resposta');
  expect(await respostas()).toEqual([
    { p: 'camisa', quem: 'bia', r: 'QUERO' },
    { p: 'festa', quem: 'ana', r: 'NÃO' },
  ]);
});

test('ninguém grava resposta direto, nem em nome de outro', async () => {
  // Aqui para na permissão da tabela; no Supabase, que dá permissão a toda
  // tabela nova, para na RLS (sem política de escrita). Qualquer uma serve
  const barrada = /permission denied|row-level security/;
  expect(
    await como(ANA, "insert into public.respostas_publicacao (publicacao_id, colaborador_id, resposta) values ('festa', 'bia', 'SIM')")
  ).toMatch(barrada);
  const troca = await como(ANA, "update public.respostas_publicacao set resposta = 'SIM' where colaborador_id = 'ana' returning 1");
  expect(typeof troca === 'string' ? troca : 'sem efeito').toMatch(/permission denied|sem efeito/);
  if (typeof troca !== 'string') expect(troca).toEqual([]);
  expect(await respostas()).toEqual([
    { p: 'camisa', quem: 'bia', r: 'QUERO' },
    { p: 'festa', quem: 'ana', r: 'NÃO' },
  ]);
});

test('a lista: cada um vê a sua; quem publicou e quem publica na Central veem todas', async () => {
  const quem = (uid: string) => como<{ c: string }>(uid, 'select colaborador_id as c from public.respostas_publicacao order by 1');
  expect(await quem(ANA)).toEqual([{ c: 'ana' }]);
  expect(await quem(BIA)).toEqual([{ c: 'bia' }]);
  expect(await quem(RH)).toEqual([{ c: 'ana' }, { c: 'bia' }]);
  expect(await quem(LIA)).toEqual([{ c: 'ana' }, { c: 'bia' }]);
});

const mensagensDoConvite = async (publicacao: string) =>
  (
    await banco.db.query<{ conversa: string; texto: string; remetente: string }>(
      `select conversa_id as conversa, texto, remetente_id as remetente from public.mensagens where publicacao_id = '${publicacao}' order by conversa_id`
    )
  ).rows;

test('entregar: um recado no chat individual de cada um, de quem publicou, sem duplicar', async () => {
  // A Ana já conversava com a Dani numa individual de id antigo: o recado vai nela
  await banco.db.exec(`
    insert into public.conversas (id, tipo, nome) values ('conversa-antiga', 'individual', 'Ana');
    insert into public.participantes (conversa_id, colaborador_id) values ('conversa-antiga', 'dani'), ('conversa-antiga', 'ana');
  `);
  const r = await como<{ ids: string[] }>(RH, `select public.entregar_convite('festa', array['ana','bia','lia','dani','ex'], '📩 Confraternização 2026') as ids`);
  expect(r).not.toBeTypeOf('string');
  expect((r as { ids: string[] }[])[0].ids).toHaveLength(3); // Ana, Bia e Lia: não a autora, não quem saiu

  expect(await mensagensDoConvite('festa')).toEqual([
    { conversa: 'conv-ind-bia-dani', texto: '📩 Confraternização 2026', remetente: 'dani' },
    { conversa: 'conv-ind-dani-lia', texto: '📩 Confraternização 2026', remetente: 'dani' },
    { conversa: 'conversa-antiga', texto: '📩 Confraternização 2026', remetente: 'dani' },
  ]);
  const part = await banco.db.query<{ c: string }>(
    "select colaborador_id as c from public.participantes where conversa_id = 'conv-ind-bia-dani' order by 1"
  );
  expect(part.rows).toEqual([{ c: 'bia' }, { c: 'dani' }]);

  // De novo (a tela tentou outra vez): nada duplica
  const deNovo = await como<{ ids: string[] }>(RH, `select public.entregar_convite('festa', array['ana','bia','lia'], '📩 Confraternização 2026') as ids`);
  expect((deNovo as { ids: string[] }[])[0].ids).toEqual([]);
  expect(await mensagensDoConvite('festa')).toHaveLength(3);
});

test('entregar é só de quem publicou, e só de convite', async () => {
  expect(await como(LIA, "select public.entregar_convite('festa', array['ana'], 'oi')")).toContain('Só quem publicou');
  expect(await como(RH, "select public.entregar_convite('comum', array['ana'], 'oi')")).toContain('não pede resposta');
  expect(await mensagensDoConvite('comum')).toEqual([]);
});

test('convite sem prazo, ou com uma opção só, não grava', async () => {
  const inserir = (opcoes: string, prazo: string) =>
    banco.db
      .exec(
        `insert into public.avisos_rede (id, titulo, conteudo, autor_id, autor_nome, autor_cargo, opcoes_resposta, prazo_resposta)
         values ('x${Math.random().toString(36).slice(2, 6)}', 't', 'c', 'dani', 'Dani', 'RH', ${opcoes}, ${prazo})`
      )
      .then(() => 'gravou')
      .catch((e: Error) => e.message);
  expect(await inserir(`'["SIM","NÃO"]'`, 'null')).toContain('avisos_rede_convite_check');
  expect(await inserir(`'["SIM"]'`, PRAZO_FUTURO)).toContain('avisos_rede_convite_check');
  expect(await inserir('null', PRAZO_FUTURO)).toContain('avisos_rede_convite_check');
  expect(await inserir(`'["A","B","C","D"]'`, PRAZO_FUTURO)).toBe('gravou');
});
