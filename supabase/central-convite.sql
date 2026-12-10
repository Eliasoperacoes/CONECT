-- ============================================================
-- CONECTA — O CONVITE DA CENTRAL: PERGUNTA, RESPOSTA E PRAZO (10/12/2026)
--
-- Pedido do Elias: um aviso para todas as lojas que chega no chat
-- individual de cada colaborador, com botões de resposta (SIM / NÃO,
-- QUERO / NÃO QUERO — quem publica escreve), um prazo final, e a lista de
-- quem respondeu o quê para exportar em Excel. O primeiro uso é a lista de
-- presença da confraternização.
--
-- O QUE ESTE ARQUIVO FAZ
--
--   · avisos_rede ganha `opcoes_resposta` (2 a 4 textos) e
--     `prazo_resposta`. Publicação com opções é um convite; sem, é como
--     sempre foi;
--   · respostas_publicacao: uma linha por pessoa e convite. Lê a própria
--     pessoa, quem publicou e quem publica na Central (a mesma regra de
--     "quem leu"); ninguém grava direto;
--   · responder_publicacao(): a resposta, conferida AQUI — o convite tem de
--     alcançar quem responde, a resposta tem de ser uma das opções, e o
--     prazo não pode ter passado. Até o prazo, responder de novo troca a
--     resposta (Elias, 10/12/2026);
--   · entregar_convite(): o recado com os botões na conversa individual
--     entre quem publicou e cada pessoa, numa chamada só. Quem recebe é a
--     lista que a tela calcula (publicoAlvo, mural.ts), como no aviso da
--     publicação dirigida; aqui se confere que quem chama é o autor.
--
-- Depende de central-da-direcao.sql (destinos, aviso_me_alcanca) e de
-- aviso-no-chat.sql (mensagens.publicacao_id). Pode rodar de novo.
-- ============================================================

-- 1. O CONVITE NA PUBLICAÇÃO
alter table public.avisos_rede
  add column if not exists opcoes_resposta jsonb,
  add column if not exists prazo_resposta  timestamptz;

-- Opções e prazo andam juntos: convite sem prazo nunca fecha a lista, e
-- prazo sem opções não pergunta nada
alter table public.avisos_rede drop constraint if exists avisos_rede_convite_check;
-- (o `case` e os `is not null` não deixam a conta dar NULL: check com NULL passa)
alter table public.avisos_rede add constraint avisos_rede_convite_check check (
  (opcoes_resposta is null and prazo_resposta is null)
  or (opcoes_resposta is not null
      and prazo_resposta is not null
      and case when jsonb_typeof(opcoes_resposta) = 'array'
               then jsonb_array_length(opcoes_resposta) between 2 and 4
               else false end)
);

-- 2. AS RESPOSTAS
create table if not exists public.respostas_publicacao (
  publicacao_id  text not null references public.avisos_rede(id) on delete cascade,
  colaborador_id text not null references public.colaboradores(id) on delete cascade,
  resposta       text not null,
  respondido_em  timestamptz not null default now(),
  primary key (publicacao_id, colaborador_id)
);
alter table public.respostas_publicacao enable row level security;
-- Só ler: gravar é pela função abaixo, que confere opção, prazo e alcance
grant select on public.respostas_publicacao to authenticated;

-- A própria resposta, e a lista inteira para quem vê "quem leu" na Central:
-- quem publicou e quem publica (PainelPublicacao, vejoQuemLeu)
drop policy if exists respostas_publicacao_leitura on public.respostas_publicacao;
create policy respostas_publicacao_leitura on public.respostas_publicacao
  for select to authenticated using (
    colaborador_id = public.meu_colaborador_id()
    or public.posso_publicar_na_central()
    or exists (select 1 from public.avisos_rede a
                where a.id = publicacao_id and a.autor_id = public.meu_colaborador_id())
  );

-- 3. RESPONDER
create or replace function public.responder_publicacao(publicacao text, resposta text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  p  public.avisos_rede%rowtype;
  eu text := public.meu_colaborador_id();
begin
  select * into p from public.avisos_rede a where a.id = publicacao;
  if not found then
    raise exception 'Publicação não encontrada';
  end if;
  if p.opcoes_resposta is null then
    raise exception 'Esta publicação não pede resposta';
  end if;
  if eu is null or not public.aviso_me_alcanca(p.destinos, p.loja_destino) then
    raise exception 'Este convite não é para você' using errcode = '42501';
  end if;
  if now() > p.prazo_resposta then
    raise exception 'O prazo para responder terminou em %',
      to_char(p.prazo_resposta at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI');
  end if;
  if not (p.opcoes_resposta ? resposta) then
    raise exception 'Responda com uma das opções do convite';
  end if;

  insert into public.respostas_publicacao (publicacao_id, colaborador_id, resposta, respondido_em)
  values (publicacao, eu, resposta, now())
  on conflict (publicacao_id, colaborador_id) do update
    set resposta = excluded.resposta, respondido_em = excluded.respondido_em;

  -- Quem respondeu leu
  insert into public.avisos_leitura (aviso_id, colaborador_id, confirmado)
  values (publicacao, eu, false)
  on conflict (aviso_id, colaborador_id) do nothing;

  return now();
end;
$$;
revoke all on function public.responder_publicacao(text, text) from public, anon;
grant execute on function public.responder_publicacao(text, text) to authenticated;

-- 4. ENTREGAR NO CHAT INDIVIDUAL
--
-- A conversa é a mesma que o aparelho abriria (iniciarConversaCom,
-- bancoDados.ts): a individual que já existe entre os dois, ou a de id
-- `conv-ind-<menor>-<maior>`. A ordem é a do JavaScript (`sort()`), por
-- código de caractere — daí o `collate "C"`.
--
-- Chamar de novo não duplica: quem já tem o recado deste convite na
-- conversa não recebe outro. Devolve os ids dos recados gravados, para a
-- tela pedir o aviso do celular.
create or replace function public.entregar_convite(publicacao text, destinatarios text[], texto text)
returns text[] language plpgsql security definer set search_path = public as $$
declare
  eu       text := public.meu_colaborador_id();
  p        public.avisos_rede%rowtype;
  d        record;
  alvo     text;
  novo     text;
  gravados text[] := '{}';
begin
  select * into p from public.avisos_rede a where a.id = publicacao;
  if not found or p.autor_id is distinct from eu then
    raise exception 'Só quem publicou entrega o convite' using errcode = '42501';
  end if;
  if p.opcoes_resposta is null then
    raise exception 'Esta publicação não pede resposta';
  end if;
  if btrim(coalesce(texto, '')) = '' then
    raise exception 'O recado do convite está vazio';
  end if;

  for d in
    select c.id, c.nome from public.colaboradores c
     where c.id = any(destinatarios) and c.id <> eu and coalesce(c.ativo, true)
  loop
    -- A individual que já existe entre os dois…
    select cv.id into alvo
      from public.conversas cv
     where cv.tipo = 'individual'
       and exists (select 1 from public.participantes x where x.conversa_id = cv.id and x.colaborador_id = eu)
       and exists (select 1 from public.participantes x where x.conversa_id = cv.id and x.colaborador_id = d.id)
       and (select count(*) from public.participantes x where x.conversa_id = cv.id) = 2
     order by cv.criado_em
     limit 1;

    -- …ou a do id determinístico
    if alvo is null then
      alvo := 'conv-ind-' || least(eu collate "C", d.id collate "C") || '-' || greatest(eu collate "C", d.id collate "C");
      insert into public.conversas (id, tipo, nome, criado_por_id)
      values (alvo, 'individual', d.nome, eu)
      on conflict (id) do nothing;
      insert into public.participantes (conversa_id, colaborador_id)
      values (alvo, eu), (alvo, d.id)
      on conflict do nothing;
    end if;

    if not exists (select 1 from public.mensagens m where m.conversa_id = alvo and m.publicacao_id = publicacao) then
      novo := 'conv-' || gen_random_uuid();
      insert into public.mensagens (id, conversa_id, remetente_id, tipo, texto, publicacao_id)
      values (novo, alvo, eu, 'texto', texto, publicacao);
      update public.conversas set atualizado_em = now() where id = alvo;
      gravados := gravados || novo;
    end if;
    alvo := null;
  end loop;

  return gravados;
end;
$$;
revoke all on function public.entregar_convite(text, text[], text) from public, anon;
grant execute on function public.entregar_convite(text, text[], text) to authenticated;

-- 5. A RESPOSTA CHEGA AO APARELHO DE QUEM PUBLICOU SEM RECARREGAR
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'respostas_publicacao'
  ) then
    alter publication supabase_realtime add table public.respostas_publicacao;
  end if;
end $$;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: as peças criadas (tudo true) e quantos convites já existem
select
  exists (select 1 from information_schema.columns
           where table_name = 'avisos_rede' and column_name = 'opcoes_resposta') as coluna_opcoes,
  exists (select 1 from information_schema.columns
           where table_name = 'avisos_rede' and column_name = 'prazo_resposta') as coluna_prazo,
  exists (select 1 from pg_proc where proname = 'responder_publicacao') as funcao_responder,
  exists (select 1 from pg_proc where proname = 'entregar_convite') as funcao_entregar,
  exists (select 1 from pg_publication_tables
           where pubname = 'supabase_realtime' and tablename = 'respostas_publicacao') as ao_vivo,
  (select count(*) from public.avisos_rede where opcoes_resposta is not null) as convites;
