-- ============================================================
-- CONFERÊNCIA DE CARTÕES — ETAPA 1: QUEM CONFERE CADA LOJA (11/12/2026)
--
-- A ferramenta cruza as parcelas de cartão do RSYS com o extrato do banco
-- ou da maquininha (especificação do Painel de compras, 11/12/2026). O
-- acesso NÃO vem do setor nem do nível: vem de uma lista de responsáveis
-- ("selecionar os colaboradores responsáveis por cada loja pra não ter
-- erro" — a dupla, 11/12):
--
--   · por loja: quem confere aquela loja vê só ela;
--   · "Todas as lojas" (financeiro, diretoria, ADM): vê todas;
--   · quem não está na lista não vê nada.
--
-- Quem edita a lista: Diretoria, TI e RH, pelo SETOR. Toda mudança fica
-- registrada (quem, quando, o quê). Ninguém grava na lista direto: só pelas
-- duas funções abaixo, que escrevem o registro junto.
--
-- `cartoes_lojas_que_confiro()` é A regra de acesso: as próximas etapas
-- (parcelas, extratos, divergências, maquininhas) filtram cada linha pela
-- loja com ela. O par na tela é `conferenciaCartoes.ts`.
--
-- Arquivo-fonte desta parte; pode ser executado mais de uma vez.
-- ============================================================

-- As cinco lojas conferidas: os nomes do tipo `Loja` do CONECTA, sem a
-- "Rede" (central, não tem caixa). A tela confere que é a mesma lista.
create or replace function public.cartoes_todas_as_lojas()
returns text[] language sql immutable set search_path = public as $$
  select array['Pirassununga', 'Porto Ferreira', 'Palmeiras', 'Descalvado', 'Santa Rita'];
$$;

create table if not exists public.cartoes_responsaveis (
  colaborador_id text not null references public.colaboradores(id) on delete cascade,
  -- Uma das cinco lojas, ou 'Todas as lojas'
  loja           text not null
                   check (loja = 'Todas as lojas' or loja = any (public.cartoes_todas_as_lojas())),
  incluido_por   text references public.colaboradores(id) on delete set null,
  incluido_em    timestamptz not null default now(),
  primary key (colaborador_id, loja)
);
alter table public.cartoes_responsaveis enable row level security;

-- O registro das mudanças. Guarda os nomes por extenso: continua legível
-- mesmo se a ficha de alguém for apagada.
create table if not exists public.cartoes_responsaveis_historico (
  id               bigint generated always as identity primary key,
  quando           timestamptz not null default now(),
  por              text,
  por_nome         text,
  acao             text not null check (acao in ('incluiu', 'retirou')),
  colaborador_id   text not null,
  colaborador_nome text not null,
  loja             text not null
);
alter table public.cartoes_responsaveis_historico enable row level security;

-- Quem edita a lista: Diretoria, TI e RH (a dupla, 11/12/2026). Par de
-- `editaResponsaveisDosCartoes` (conferenciaCartoes.ts).
create or replace function public.cartoes_edito_responsaveis()
returns boolean language sql stable security definer set search_path = public as $$
  select public.meu_setor() in ('Diretoria', 'TI', 'RH');
$$;
revoke all on function public.cartoes_edito_responsaveis() from public, anon;
grant execute on function public.cartoes_edito_responsaveis() to authenticated;

-- AS LOJAS QUE EU CONFIRO — a regra de acesso da ferramenta inteira.
-- "Todas as lojas" vale as cinco. Ficha inativa não confere nada.
create or replace function public.cartoes_lojas_que_confiro()
returns text[] language sql stable security definer set search_path = public as $$
  select case
           when bool_or(r.loja = 'Todas as lojas') then public.cartoes_todas_as_lojas()
           else coalesce(array_agg(r.loja order by r.loja), '{}')
         end
    from public.cartoes_responsaveis r
    join public.colaboradores c on c.id = r.colaborador_id and c.ativo
   where r.colaborador_id = public.meu_colaborador_id();
$$;
revoke all on function public.cartoes_lojas_que_confiro() from public, anon;
grant execute on function public.cartoes_lojas_que_confiro() to authenticated;

-- O que a tela precisa saber de mim, numa ida só
create or replace function public.cartoes_meu_acesso()
returns table (lojas text[], todas boolean, edita boolean)
language sql stable security definer set search_path = public as $$
  select public.cartoes_lojas_que_confiro(),
         exists (select 1 from public.cartoes_responsaveis r
                   join public.colaboradores c on c.id = r.colaborador_id and c.ativo
                  where r.colaborador_id = public.meu_colaborador_id() and r.loja = 'Todas as lojas'),
         public.cartoes_edito_responsaveis();
$$;
revoke all on function public.cartoes_meu_acesso() from public, anon;
grant execute on function public.cartoes_meu_acesso() to authenticated;

-- A lista inteira, só para quem edita; os outros leem só as próprias linhas
drop policy if exists cartoes_responsaveis_leitura on public.cartoes_responsaveis;
create policy cartoes_responsaveis_leitura on public.cartoes_responsaveis
  for select to authenticated
  using (public.cartoes_edito_responsaveis() or colaborador_id = public.meu_colaborador_id());

drop policy if exists cartoes_responsaveis_historico_leitura on public.cartoes_responsaveis_historico;
create policy cartoes_responsaveis_historico_leitura on public.cartoes_responsaveis_historico
  for select to authenticated
  using (public.cartoes_edito_responsaveis());

-- Incluir alguém numa loja (ou em "Todas as lojas"), com o registro junto.
-- Incluir quem já está não muda nada nem registra.
create or replace function public.cartoes_incluir_responsavel(p_colaborador text, p_loja text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_nome   text;
  v_linhas integer;
begin
  if not public.cartoes_edito_responsaveis() then
    raise exception 'Só Diretoria, TI e RH editam os responsáveis da conferência de cartões' using errcode = '42501';
  end if;
  if not (p_loja = 'Todas as lojas' or p_loja = any (public.cartoes_todas_as_lojas())) then
    raise exception 'Loja desconhecida: %', p_loja;
  end if;
  select c.nome into v_nome from public.colaboradores c where c.id = p_colaborador and c.ativo;
  if v_nome is null then
    raise exception 'Colaborador não encontrado ou inativo';
  end if;

  insert into public.cartoes_responsaveis (colaborador_id, loja, incluido_por)
  values (p_colaborador, p_loja, public.meu_colaborador_id())
  on conflict do nothing;
  get diagnostics v_linhas = row_count;

  if v_linhas > 0 then
    insert into public.cartoes_responsaveis_historico (por, por_nome, acao, colaborador_id, colaborador_nome, loja)
    values (public.meu_colaborador_id(),
            (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
            'incluiu', p_colaborador, v_nome, p_loja);
  end if;
end;
$$;
revoke all on function public.cartoes_incluir_responsavel(text, text) from public, anon;
grant execute on function public.cartoes_incluir_responsavel(text, text) to authenticated;

-- Retirar alguém de uma loja, com o registro junto
create or replace function public.cartoes_retirar_responsavel(p_colaborador text, p_loja text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_linhas integer;
begin
  if not public.cartoes_edito_responsaveis() then
    raise exception 'Só Diretoria, TI e RH editam os responsáveis da conferência de cartões' using errcode = '42501';
  end if;

  delete from public.cartoes_responsaveis
   where colaborador_id = p_colaborador and loja = p_loja;
  get diagnostics v_linhas = row_count;

  if v_linhas > 0 then
    insert into public.cartoes_responsaveis_historico (por, por_nome, acao, colaborador_id, colaborador_nome, loja)
    values (public.meu_colaborador_id(),
            (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
            'retirou', p_colaborador,
            coalesce((select c.nome from public.colaboradores c where c.id = p_colaborador), p_colaborador),
            p_loja);
  end if;
end;
$$;
revoke all on function public.cartoes_retirar_responsavel(text, text) from public, anon;
grant execute on function public.cartoes_retirar_responsavel(text, text) to authenticated;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: as peças criadas (tudo true) e quantos responsáveis há
-- (0 até alguém incluir pela tela)
select
  exists (select 1 from information_schema.tables where table_name = 'cartoes_responsaveis') as lista,
  exists (select 1 from information_schema.tables where table_name = 'cartoes_responsaveis_historico') as historico,
  exists (select 1 from pg_proc where proname = 'cartoes_lojas_que_confiro') as regra_de_acesso,
  exists (select 1 from pg_proc where proname = 'cartoes_incluir_responsavel')
    and exists (select 1 from pg_proc where proname = 'cartoes_retirar_responsavel') as funcoes_da_tela,
  (select count(*) from public.cartoes_responsaveis) as responsaveis;
