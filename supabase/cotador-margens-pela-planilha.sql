-- ============================================================
-- COTADOR B2B — AS MARGENS PELA TABELA DE MARKUPS, NA TELA (09/12/2026)
--
-- Compras manda a Tabela de Markups toda semana. Em vez de virar SQL para o
-- Elias rodar, ela é lida na tela Margens (src/servicos/tabelaDeMarkups.ts),
-- que mostra a prévia, e gravada aqui de uma vez: ou entram todos os
-- fatores, ou nenhum.
--
--   · quem atualiza pela planilha: Compras e Gerente para cima
--     (posso_atualizar_margens, par de atualizaPelaPlanilha em margens.ts).
--     O fator de uma marca, na mão, continua de Gerente para cima;
--   · a planilha vence o ajuste feito na tela (Elias, 09/12/2026). A coluna
--     `origem` diz de onde veio cada fator, para a prévia avisar quais
--     ajustes vão ser sobrescritos;
--   · cada atualização fica registrada (atualizacoes_de_margens), para a
--     tela mostrar quando foi a última e quem fez.
--
-- Depende de cotador-banco.sql e cotador-precificacao.sql. Delta; pode ser
-- executado mais de uma vez.
-- ============================================================

-- Quem atualiza as margens pela planilha
create or replace function public.posso_atualizar_margens()
returns boolean language sql stable security definer set search_path = public as $$
  select public.meu_setor() = 'Compras' or public.meu_nivel() >= 3;
$$;
revoke all on function public.posso_atualizar_margens() from public, anon;
grant execute on function public.posso_atualizar_margens() to authenticated;

-- De onde veio o fator: 'tela' (digitado), 'planilha' (a Tabela de
-- Markups) ou nulo (carga antiga, rodada no SQL Editor)
alter table public.margens_por_marca add column if not exists origem text;
alter table public.margens_por_marca drop constraint if exists margens_por_marca_origem_check;
alter table public.margens_por_marca add constraint margens_por_marca_origem_check
  check (origem in ('tela', 'planilha'));

-- O gatilho marca a origem de toda gravação do fator, venha de onde vier:
-- a atualização pela planilha avisa por conecta.origem_do_fator; o resto
-- com gente logada é a tela; sem ninguém logado, o SQL Editor.
create or replace function public.marcar_origem_do_fator()
returns trigger language plpgsql set search_path = public as $$
begin
  new.origem := coalesce(
    nullif(current_setting('conecta.origem_do_fator', true), ''),
    case when public.meu_colaborador_id() is not null then 'tela' end
  );
  return new;
end;
$$;
drop trigger if exists origem_do_fator on public.margens_por_marca;
create trigger origem_do_fator
  before insert or update of fator on public.margens_por_marca
  for each row execute function public.marcar_origem_do_fator();

-- Uma linha por atualização pela planilha (umas 52 por ano)
create table if not exists public.atualizacoes_de_margens (
  id        bigint generated always as identity primary key,
  quando    timestamptz not null default now(),
  por       text references public.colaboradores(id) on delete set null,
  por_nome  text,
  planilha  text not null,
  gravados  integer not null,
  mudaram   integer not null,
  novos     integer not null
);
alter table public.atualizacoes_de_margens enable row level security;

-- Lê quem lê os fatores; ninguém grava direto, só a função abaixo
drop policy if exists atualizacoes_de_margens_leitura on public.atualizacoes_de_margens;
create policy atualizacoes_de_margens_leitura on public.atualizacoes_de_margens
  for select to authenticated using (public.posso_ver_custo());

-- A planilha inteira de uma vez. `fatores` é a lista que a prévia montou:
-- [{ "marca": "BOSCH", "variante": "", "fator": 1.95 }, …]. Um fator fora
-- de 1,00 a 5,00 recusa tudo (o check da tabela).
create or replace function public.atualizar_margens_pela_planilha(planilha text, fatores jsonb)
returns table (gravados integer, mudaram integer, novos integer)
language plpgsql security definer set search_path = public as $$
declare
  v_gravados integer;
  v_mudaram  integer;
  v_novos    integer;
begin
  if not public.posso_atualizar_margens() then
    raise exception 'Só Compras e Gerente para cima atualizam as margens pela planilha' using errcode = '42501';
  end if;
  if btrim(coalesce(planilha, '')) = '' then
    raise exception 'Informe o nome da planilha';
  end if;
  if jsonb_typeof(fatores) is distinct from 'array' or jsonb_array_length(fatores) = 0 then
    raise exception 'A planilha não trouxe nenhum fator';
  end if;

  select count(*) filter (where m.marca is null),
         count(*) filter (where m.marca is not null and m.fator <> round(x.fator, 2))
    into v_novos, v_mudaram
    from jsonb_to_recordset(fatores) as x(marca text, variante text, fator numeric)
    left join public.margens_por_marca m
      on m.marca = upper(btrim(x.marca)) and m.variante = upper(btrim(coalesce(x.variante, '')));

  perform set_config('conecta.origem_do_fator', 'planilha', true);
  insert into public.margens_por_marca (marca, variante, fator, atualizado_por, atualizado_em)
  select upper(btrim(x.marca)), upper(btrim(coalesce(x.variante, ''))), round(x.fator, 2),
         public.meu_colaborador_id(), now()
    from jsonb_to_recordset(fatores) as x(marca text, variante text, fator numeric)
  on conflict on constraint margens_por_marca_pkey do update
    set fator = excluded.fator, atualizado_por = excluded.atualizado_por, atualizado_em = now();
  get diagnostics v_gravados = row_count;
  perform set_config('conecta.origem_do_fator', '', true);

  insert into public.atualizacoes_de_margens (por, por_nome, planilha, gravados, mudaram, novos)
  values (public.meu_colaborador_id(),
          (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
          btrim(planilha), v_gravados, v_mudaram, v_novos);

  return query select v_gravados, v_mudaram, v_novos;
end;
$$;
revoke all on function public.atualizar_margens_pela_planilha(text, jsonb) from public, anon;
grant execute on function public.atualizar_margens_pela_planilha(text, jsonb) to authenticated;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: as quatro peças criadas (tem de dar tudo true) e quantos
-- fatores já têm origem (0 até a primeira atualização pela tela)
select
  exists (select 1 from pg_proc where proname = 'posso_atualizar_margens') as regra_de_quem_atualiza,
  exists (select 1 from pg_proc where proname = 'atualizar_margens_pela_planilha') as funcao_da_planilha,
  exists (select 1 from information_schema.columns
           where table_name = 'margens_por_marca' and column_name = 'origem') as coluna_origem,
  exists (select 1 from pg_trigger where tgname = 'origem_do_fator') as gatilho_da_origem,
  (select count(*) from public.margens_por_marca where origem is not null) as fatores_com_origem;
