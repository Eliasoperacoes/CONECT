-- =====================================================================
--  CÓPIA, PARA OS TESTES, DO QUE O SISTEMA DAS NOTAS TEM HOJE e a
--  integração usa — tirada da cópia do Lovable (compras-estoque, 23/12/2026):
--  as tabelas `encomendas` e `encomenda_historico` com as colunas e as regras
--  de lá (src/integrations/supabase/types.ts e as migrations), e de `notas`
--  só as colunas que a integração lê. Não vai para lá: é só o chão do teste.
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create type public.filial as enum ('pirassununga', 'porto_ferreira', 'palmeiras', 'descalvado', 'santa_rita');
create type public.nota_status as enum ('pendente', 'em_conferencia', 'concluida', 'excluida');

create table public.profiles (id uuid primary key, nome text, email text);

create table public.notas (
  id uuid primary key default gen_random_uuid(),
  numero_nf text not null,
  controle text not null,
  filial public.filial not null default 'pirassununga',
  fornecedor_codigo text,
  fornecedor_nome text,
  observacoes text,
  divergencia_observacao text,
  lancado_por uuid,
  lancado_em timestamptz not null default now(),
  conferencia_iniciada_em timestamptz,
  conferencia_concluida_em timestamptz,
  status public.nota_status not null default 'pendente'
);

create table public.encomendas (
  id uuid not null default gen_random_uuid() primary key,
  data date not null default current_date,
  codigo_peca text not null,
  descricao text not null,
  fornecedor text,
  quantidade numeric not null default 1,
  valor_custo numeric,
  vendedor_nome text not null,
  vendedor_loja text not null,
  observacao text,
  status text not null default 'pendente' check (status in ('pendente', 'concluida')),
  nota_id uuid references public.notas (id) on delete set null,
  nota_numero text,
  confirmada_em timestamptz,
  confirmada_por uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pedido_enviado text not null default 'aguardando' check (pedido_enviado in ('aguardando', 'enviado')),
  cadastro text not null default 'cadastrar' check (cadastro in ('sim', 'cadastrar', 'verificar')),
  filial public.filial not null default 'pirassununga',
  quantidade_recebida numeric not null default 0,
  chegada_em timestamptz,
  venda_status text not null default 'na',
  pedido_venda text,
  venda_observacao text,
  venda_confirmada_em timestamptz,
  venda_confirmada_por uuid,
  venda_atualizado_em timestamptz,
  venda_atualizado_por uuid
);
alter table public.encomendas enable row level security;
grant select, insert, update, delete on public.encomendas to authenticated;

create table public.encomenda_historico (
  id uuid primary key default gen_random_uuid(),
  encomenda_id uuid not null references public.encomendas (id) on delete cascade,
  usuario_id uuid,
  usuario_nome text,
  status_anterior text,
  status_novo text,
  pedido_venda text,
  observacao text,
  created_at timestamptz not null default now()
);
grant select, insert on public.encomenda_historico to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
