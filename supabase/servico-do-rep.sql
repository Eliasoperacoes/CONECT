-- ============================================================
-- O SERVIÇO DO REP-P: QUEDA E VOLTA (30/12/2026)
--
-- Anexo IX, item 6.4: a ARP grava os eventos sensíveis do REP. Para o
-- REP-P, o leiaute do AFD (registro tipo "6") tem dois: "08",
-- indisponibilidade de serviço, e "07", disponibilidade de serviço.
--
-- O VIGIA: a cada minuto o banco anota um sinal de vida. Se o sinal
-- anterior tem mais de 5 minutos, o banco esteve fora do ar — e, ao
-- voltar, o vigia grava em CADA estabelecimento o par:
--
--   "08" com a hora do último sinal (o serviço caiu depois dele)
--   "07" com a hora da volta
--
-- cada um com o seu NSR, na sequência do estabelecimento (Anexo IX,
-- OBS do item 6). Quando a gravação foi feita fica em `anotado_em`.
--
-- Se houve marcação on-line no intervalo, o banco estava de pé: quem
-- parou foi só o agendamento, e não se grava queda nenhuma.
--
-- Desligar o vigia (cron.unschedule) e religar depois de mais de 5
-- minutos grava esse intervalo como queda. Não desligue sem motivo.
--
-- Depois deste, rode arquivo-fonte-de-dados.sql: é ele que põe o tipo
-- "6" no AFD. Pode rodar de novo. Termina com a conferência.
-- ============================================================

-- 1. O tipo "6" em eventos_rep: tira o check antigo (só 2 e 5), qualquer
-- que seja o nome que ele tenha no banco, e põe o novo
do $$
declare
  c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.eventos_rep'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%tipo%'
       and pg_get_constraintdef(oid) not ilike '%evento%'
  loop
    execute format('alter table public.eventos_rep drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.eventos_rep add constraint eventos_rep_tipo_check check (tipo in (2, 5, 6));

-- Tipo "6": o código do evento. `gravado_em` é a hora que vai para o AFD
-- (a do evento); `anotado_em`, quando o vigia escreveu a linha
alter table public.eventos_rep add column if not exists evento text;
alter table public.eventos_rep add column if not exists anotado_em timestamptz;

alter table public.eventos_rep drop constraint if exists eventos_rep_evento_do_servico;
alter table public.eventos_rep add constraint eventos_rep_evento_do_servico
  check ((tipo = 6) = (evento is not null) and (evento is null or evento in ('07', '08')));

-- 2. O último sinal de vida. Sem policy: só o vigia lê e grava
create table if not exists public.vigia_servico_rep (
  id            boolean primary key default true check (id),
  ultimo_sinal  timestamptz not null
);
alter table public.vigia_servico_rep enable row level security;

-- 3. O vigia. Devolve em quantos estabelecimentos gravou o par 08/07
create or replace function public.vigiar_servico_rep()
returns int language plpgsql security definer set search_path = public as $$
declare
  v_agora   timestamptz := now();
  v_ultimo  timestamptz;
  v_n       int := 0;
  e         record;
begin
  select ultimo_sinal into v_ultimo from public.vigia_servico_rep where id for update;
  if not found then
    insert into public.vigia_servico_rep (id, ultimo_sinal) values (true, v_agora)
    on conflict (id) do nothing;
    return 0;
  end if;

  if v_agora - v_ultimo > interval '5 minutes'
     and not exists (
       select 1 from public.marcacoes_originais o
        where o.registrado_em > v_ultimo and o.registrado_em < v_agora and not o.offline
     )
  then
    for e in select cnpj from public.estabelecimentos order by cnpj loop
      insert into public.eventos_rep (cnpj, nsr, tipo, evento, gravado_em, anotado_em)
      values (e.cnpj, public.proximo_nsr(e.cnpj), 6, '08', v_ultimo, v_agora);
      insert into public.eventos_rep (cnpj, nsr, tipo, evento, gravado_em, anotado_em)
      values (e.cnpj, public.proximo_nsr(e.cnpj), 6, '07', v_agora, v_agora);
      v_n := v_n + 1;
    end loop;
  end if;

  update public.vigia_servico_rep set ultimo_sinal = v_agora where id;
  return v_n;
end;
$$;

revoke all on function public.vigiar_servico_rep() from public, anon, authenticated;

-- ------------------------------------------------------------
-- O AGENDAMENTO — fica fora do esquema.sql, como os outros do cron.
-- A cada minuto, o vigia; uma vez por dia, apaga o histórico de execução
-- do próprio vigia com mais de 2 dias (1.440 linhas por dia em
-- cron.job_run_details, que o Supabase não limpa sozinho).
-- ------------------------------------------------------------
select cron.unschedule('vigiar-servico-rep')
 where exists (select 1 from cron.job where jobname = 'vigiar-servico-rep');
select cron.unschedule('limpar-historico-do-vigia')
 where exists (select 1 from cron.job where jobname = 'limpar-historico-do-vigia');

select cron.schedule('vigiar-servico-rep', '* * * * *', $$select public.vigiar_servico_rep()$$);

select cron.schedule(
  'limpar-historico-do-vigia',
  '20 6 * * *',
  $$
  delete from cron.job_run_details
   where jobid = (select jobid from cron.job where jobname = 'vigiar-servico-rep')
     and end_time < now() - interval '2 days'
  $$
);

notify pgrst, 'reload schema';

-- Conferência: o check aceita o tipo 6, a função existe e não está
-- aberta a quem loga, e os dois agendamentos estão ativos
select
  (select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.eventos_rep'::regclass and conname = 'eventos_rep_tipo_check') as check_do_tipo,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'eventos_rep' and column_name = 'evento') as coluna_evento,
  not has_function_privilege('authenticated', 'public.vigiar_servico_rep()', 'execute') as fechada_a_quem_loga,
  (select count(*) from cron.job
    where jobname in ('vigiar-servico-rep', 'limpar-historico-do-vigia') and active) as agendamentos_ativos;
