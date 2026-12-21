-- ============================================================
-- A ESCALA IMPORTADA (21/12/2026) — a estrutura
--
-- Delta. Pode ser executado mais de uma vez. O mesmo bloco está no
-- esquema.sql (um teste confere).
--
-- Desde 14/12/2026 a escala da rede sai das planilhas da Dani (Elias,
-- 21/12/2026): 5x2 em Descalvado, Palmeiras e Santa Rita; rodízio de sábado
-- em Pirassununga e Porto Ferreira. A apuração e o horário do dia passam a
-- ler daqui (src/servicos/escala.ts e escalaVigente.ts).
--
--   escala_pessoas: quem está na escala, o horário do dia útil dela e se
--                   faz rodízio de sábado (o que faltar para a semana é
--                   abonado).
--   escala_dias:    o código de cada dia (trabalha, folga, 8h às 12h,
--                   férias, falta, não se aplica, feriado). O dia de 9h não
--                   é gravado: sai de a semana ter sábado trabalhado.
--
-- LEITURA: a mesma regra das batidas (ponto_leitura) — a própria pessoa, o
-- RH e quem tem alçada sobre ela. ESCRITA: ninguém pela API. A escala só
-- entra pelo SQL de importação, rodado no editor do Supabase.
-- ============================================================

create table if not exists public.escala_pessoas (
  colaborador_id    text primary key references public.colaboradores(id) on delete cascade,
  faz_rodizio       boolean not null,
  entrada           text not null check (entrada ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  saida             text not null check (saida ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  intervalo_saida   text check (intervalo_saida ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  intervalo_retorno text check (intervalo_retorno ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  importado_em      timestamptz not null default now(),
  check (entrada < saida),
  check ((intervalo_saida is null) = (intervalo_retorno is null)),
  check (intervalo_saida is null or (entrada < intervalo_saida and intervalo_saida < intervalo_retorno and intervalo_retorno < saida))
);

create table if not exists public.escala_dias (
  colaborador_id text not null references public.escala_pessoas(colaborador_id) on delete cascade,
  dia            date not null,
  codigo         text not null check (codigo in ('trabalha', 'folga', 'meio_periodo', 'ferias', 'falta', 'nao_se_aplica', 'feriado')),
  primary key (colaborador_id, dia)
);
create index if not exists escala_dias_por_dia on public.escala_dias (dia);

alter table public.escala_pessoas enable row level security;
alter table public.escala_dias enable row level security;

drop policy if exists escala_pessoas_leitura on public.escala_pessoas;
create policy escala_pessoas_leitura on public.escala_pessoas
  for select to authenticated
  using (
    colaborador_id = (select public.meu_colaborador_id())
    or (select public.cuido_de_pessoas())
    or colaborador_id in (select public.minha_alcada_de_jornada())
  );

drop policy if exists escala_dias_leitura on public.escala_dias;
create policy escala_dias_leitura on public.escala_dias
  for select to authenticated
  using (
    colaborador_id = (select public.meu_colaborador_id())
    or (select public.cuido_de_pessoas())
    or colaborador_id in (select public.minha_alcada_de_jornada())
  );

-- Sem política de escrita: só o SQL de importação (no editor) grava. E o
-- Supabase dá TUDO às tabelas novas, inclusive TRUNCATE, que passa por cima
-- do RLS: tira-se tudo de todos e devolve-se só a leitura a quem entrou
-- (revisão de segurança, 21/12/2026).
revoke all on table public.escala_pessoas, public.escala_dias from anon, authenticated;
grant select on table public.escala_pessoas, public.escala_dias to authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- CONFERÊNCIA: tudo true
-- ------------------------------------------------------------
select
  (to_regclass('public.escala_pessoas') is not null and to_regclass('public.escala_dias') is not null) as tabelas,
  (select bool_and(relrowsecurity) from pg_class where oid in ('public.escala_pessoas'::regclass, 'public.escala_dias'::regclass)) as rls_ligada,
  (select count(*) = 2 from pg_policies where schemaname = 'public' and policyname in ('escala_pessoas_leitura', 'escala_dias_leitura')) as leitura_como_o_ponto,
  not (has_table_privilege('authenticated', 'public.escala_dias', 'insert, update, delete, truncate')
       or has_table_privilege('authenticated', 'public.escala_pessoas', 'insert, update, delete, truncate')) as ninguem_grava_pela_api,
  not (has_table_privilege('anon', 'public.escala_dias', 'select')
       or has_table_privilege('anon', 'public.escala_pessoas', 'select')) as anonimo_nao_le;
