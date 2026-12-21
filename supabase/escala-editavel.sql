-- ============================================================
-- A ESCALA EDITADA NA TELA (21/12/2026) — a estrutura
--
-- Delta. Pode ser executado mais de uma vez. O mesmo bloco está no
-- esquema.sql (um teste confere). Depende de escala-importada.sql.
--
-- Decisões do Elias (21/12/2026): a escala de Pirassununga e Porto Ferreira
-- passa a ser montada na aba "Escala de folgas", e não mais só na planilha.
--   - Quem altera: o RH e quem tem alçada sobre a pessoa (a mesma da
--     aprovação de horas). Ninguém altera a própria escala, a não ser o RH.
--   - O que se altera: os dias e o cadastro na escala (horário, rodízio,
--     entrar e sair).
--   - Só de HOJE EM DIANTE: o que passou fica como a apuração mediu.
--   - Toda alteração fica registrada: quem, quando, antes e depois.
--
-- PERÍODOS: trocar o horário cria um período novo a partir do dia da troca,
-- e sair da escala é um período `fora`. Os dias de antes seguem lidos pelo
-- período em que caíram (src/servicos/escalaVigente.ts). Por isso a chave de
-- escala_pessoas passa a ser (colaborador_id, desde).
--
-- A ESCRITA CONTINUA FECHADA À API. As tabelas seguem só com leitura; quem
-- grava são três funções (security definer) que conferem, no banco, a
-- alçada, o dia e o código antes de gravar — e anotam a alteração.
-- ============================================================

-- ------------------------------------------------------------
-- 1. OS PERÍODOS
-- ------------------------------------------------------------
alter table public.escala_pessoas add column if not exists desde date not null default '2026-12-14';
alter table public.escala_pessoas add column if not exists fora boolean not null default false;

-- O dia passa a apontar para o colaborador: a chave de escala_pessoas deixa
-- de ser só o colaborador, e a referência antiga não teria mais onde se apoiar
alter table public.escala_dias drop constraint if exists escala_dias_colaborador_id_fkey;
alter table public.escala_pessoas drop constraint if exists escala_pessoas_pkey;
alter table public.escala_pessoas add constraint escala_pessoas_pkey primary key (colaborador_id, desde);
alter table public.escala_dias add constraint escala_dias_colaborador_id_fkey
  foreign key (colaborador_id) references public.colaboradores(id) on delete cascade;

-- ------------------------------------------------------------
-- 2. O REGISTRO DE CADA ALTERAÇÃO
-- ------------------------------------------------------------
create table if not exists public.escala_alteracoes (
  id             bigint generated always as identity primary key,
  feito_em       timestamptz not null default now(),
  autor_id       text not null,
  autor_nome     text not null,
  colaborador_id text not null references public.colaboradores(id) on delete cascade,
  o_que          text not null check (o_que in ('dia', 'horario', 'entrada', 'saida')),
  dia            date,
  antes          text,
  depois         text
);
create index if not exists escala_alteracoes_por_pessoa on public.escala_alteracoes (colaborador_id, feito_em desc);

alter table public.escala_alteracoes enable row level security;

drop policy if exists escala_alteracoes_leitura on public.escala_alteracoes;
create policy escala_alteracoes_leitura on public.escala_alteracoes
  for select to authenticated
  using (
    colaborador_id = (select public.meu_colaborador_id())
    or (select public.cuido_de_pessoas())
    or colaborador_id in (select public.minha_alcada_de_jornada())
  );

revoke all on table public.escala_alteracoes from anon, authenticated;
grant select on table public.escala_alteracoes to authenticated;

-- ------------------------------------------------------------
-- 3. QUEM PODE ALTERAR
--
-- A alçada da aprovação de horas (posso_decidir_jornada), menos a própria
-- pessoa: o líder decide as próprias horas, mas montar a própria folga é
-- outra coisa. O RH (cuido_de_pessoas) altera qualquer um. Par na tela:
-- `podeEditarEscalaDe` (src/servicos/edicaoDaEscala.ts); a do banco é a que
-- vale.
-- ------------------------------------------------------------
create or replace function public.posso_editar_escala(alvo text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.cuido_de_pessoas()
      or (alvo is distinct from public.meu_colaborador_id() and public.posso_decidir_jornada(alvo));
$$;
revoke all on function public.posso_editar_escala(text) from public, anon;
grant execute on function public.posso_editar_escala(text) to authenticated;

-- O período em que um dia cai, se a pessoa estiver NA escala nele
create or replace function public.periodo_da_escala(alvo text, quando date)
returns public.escala_pessoas language sql stable security definer set search_path = public as $$
  select p.* from public.escala_pessoas p
   where p.colaborador_id = alvo and p.desde <= quando
   order by p.desde desc
   limit 1;
$$;
-- Só as funções de gravação a usam. Como security definer, ela passaria por
-- cima da leitura da escala: ninguém logado a chama (revisão de segurança,
-- 21/12/2026 — o Supabase dá EXECUTE a `authenticated` em toda função nova)
revoke all on function public.periodo_da_escala(text, date) from public, anon, authenticated;

-- ------------------------------------------------------------
-- 4. OS DIAS
--
-- Recebe [{colaborador_id, dia, codigo}]; codigo nulo devolve o dia ao
-- padrão (apaga a linha). Grava o que passa e devolve o que recusou, com o
-- motivo: a escala de doze pessoas não pode parar inteira por um dia errado,
-- e quem montou precisa saber exatamente qual ficou de fora.
-- ------------------------------------------------------------
create or replace function public.salvar_dias_da_escala(p_dias jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_eu        text := public.meu_colaborador_id();
  v_nome      text;
  v_hoje      date := (now() at time zone 'America/Sao_Paulo')::date;
  v_item      jsonb;
  v_colab     text;
  v_dia       date;
  v_codigo    text;
  v_antes     text;
  v_periodo   public.escala_pessoas;
  v_motivo    text;
  v_gravados  integer := 0;
  v_recusados jsonb := '[]'::jsonb;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_dias) is distinct from 'array' or jsonb_array_length(p_dias) > 3000 then
    raise exception 'Lista de dias inválida.' using errcode = '22023';
  end if;
  select nome into v_nome from public.colaboradores where id = v_eu;

  for v_item in select value from jsonb_array_elements(p_dias) loop
    v_colab  := v_item ->> 'colaborador_id';
    v_codigo := v_item ->> 'codigo';
    v_dia    := null;
    begin
      v_dia := (v_item ->> 'dia')::date;
    exception when others then
      v_dia := null;
    end;
    v_periodo := case when v_colab is not null and v_dia is not null then public.periodo_da_escala(v_colab, v_dia) end;

    v_motivo := case
      when v_colab is null or v_dia is null then 'Dia inválido.'
      when not public.posso_editar_escala(v_colab) then 'Sem alçada sobre esta pessoa.'
      when v_dia < v_hoje then 'Dia que já passou não se altera.'
      when extract(isodow from v_dia) = 7 then 'Domingo não é dia de escala.'
      when v_codigo is not null and v_codigo not in ('trabalha', 'folga', 'meio_periodo', 'ferias') then 'Código não permitido.'
      when v_periodo.colaborador_id is null or v_periodo.fora then 'A pessoa não está na escala neste dia.'
    end;
    if v_motivo is not null then
      v_recusados := v_recusados || jsonb_build_object('colaborador_id', v_colab, 'dia', v_item ->> 'dia', 'motivo', v_motivo);
      continue;
    end if;

    select codigo into v_antes from public.escala_dias where colaborador_id = v_colab and dia = v_dia;
    if v_antes is not distinct from v_codigo then
      continue;
    end if;
    if v_codigo is null then
      delete from public.escala_dias where colaborador_id = v_colab and dia = v_dia;
    else
      insert into public.escala_dias (colaborador_id, dia, codigo) values (v_colab, v_dia, v_codigo)
      on conflict (colaborador_id, dia) do update set codigo = excluded.codigo;
    end if;
    insert into public.escala_alteracoes (autor_id, autor_nome, colaborador_id, o_que, dia, antes, depois)
    values (v_eu, coalesce(v_nome, ''), v_colab, 'dia', v_dia, v_antes, v_codigo);
    v_gravados := v_gravados + 1;
  end loop;

  return jsonb_build_object('gravados', v_gravados, 'recusados', v_recusados);
end $$;
revoke all on function public.salvar_dias_da_escala(jsonb) from public, anon;
grant execute on function public.salvar_dias_da_escala(jsonb) to authenticated;

-- ------------------------------------------------------------
-- 5. ENTRAR NA ESCALA OU TROCAR O HORÁRIO, a partir de um dia
-- ------------------------------------------------------------
create or replace function public.salvar_pessoa_na_escala(
  p_colaborador text,
  p_desde date,
  p_faz_rodizio boolean,
  p_entrada text,
  p_saida text,
  p_intervalo_saida text,
  p_intervalo_retorno text
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_eu      text := public.meu_colaborador_id();
  v_nome    text;
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_antes   public.escala_pessoas;
  v_texto   text;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = '42501';
  end if;
  if p_colaborador is null or not public.posso_editar_escala(p_colaborador) then
    raise exception 'Sem alçada sobre esta pessoa.' using errcode = '42501';
  end if;
  if p_desde is null or p_desde < v_hoje then
    raise exception 'A escala só muda de hoje em diante.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.colaboradores where id = p_colaborador and ativo) then
    raise exception 'Colaborador inativo ou inexistente.' using errcode = '22023';
  end if;
  if p_faz_rodizio is null then
    raise exception 'Diga se a pessoa faz rodízio de sábado.' using errcode = '22023';
  end if;

  select nome into v_nome from public.colaboradores where id = v_eu;
  v_antes := public.periodo_da_escala(p_colaborador, p_desde);

  -- Os checks da tabela recusam horário torto (formato, ordem, almoço pela metade)
  insert into public.escala_pessoas (colaborador_id, desde, fora, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno)
  values (p_colaborador, p_desde, false, p_faz_rodizio, p_entrada, p_saida, p_intervalo_saida, p_intervalo_retorno)
  on conflict (colaborador_id, desde) do update
     set fora = false, faz_rodizio = excluded.faz_rodizio, entrada = excluded.entrada, saida = excluded.saida,
         intervalo_saida = excluded.intervalo_saida, intervalo_retorno = excluded.intervalo_retorno;

  v_texto := concat_ws(' · ', p_entrada || '–' || p_saida,
                       case when p_intervalo_saida is not null then 'almoço ' || p_intervalo_saida || '–' || p_intervalo_retorno end,
                       case when p_faz_rodizio then 'rodízio de sábado' else 'segunda a sexta' end);
  insert into public.escala_alteracoes (autor_id, autor_nome, colaborador_id, o_que, dia, antes, depois)
  values (
    v_eu, coalesce(v_nome, ''), p_colaborador,
    case when v_antes.colaborador_id is null or v_antes.fora then 'entrada' else 'horario' end,
    p_desde,
    case when v_antes.colaborador_id is null or v_antes.fora then null
         else concat_ws(' · ', v_antes.entrada || '–' || v_antes.saida,
                        case when v_antes.intervalo_saida is not null then 'almoço ' || v_antes.intervalo_saida || '–' || v_antes.intervalo_retorno end,
                        case when v_antes.faz_rodizio then 'rodízio de sábado' else 'segunda a sexta' end) end,
    v_texto
  );
end $$;
revoke all on function public.salvar_pessoa_na_escala(text, date, boolean, text, text, text, text) from public, anon;
grant execute on function public.salvar_pessoa_na_escala(text, date, boolean, text, text, text, text) to authenticated;

-- ------------------------------------------------------------
-- 6. SAIR DA ESCALA, a partir de um dia
--
-- Um período `fora` (o horário é copiado só porque as colunas não aceitam
-- vazio), os dias e os períodos daí em diante apagados. Antes do dia, nada
-- muda.
-- ------------------------------------------------------------
create or replace function public.tirar_da_escala(p_colaborador text, p_desde date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_eu    text := public.meu_colaborador_id();
  v_nome  text;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_antes public.escala_pessoas;
begin
  if v_eu is null then
    raise exception 'Sessão sem colaborador.' using errcode = '42501';
  end if;
  if p_colaborador is null or not public.posso_editar_escala(p_colaborador) then
    raise exception 'Sem alçada sobre esta pessoa.' using errcode = '42501';
  end if;
  if p_desde is null or p_desde < v_hoje then
    raise exception 'A escala só muda de hoje em diante.' using errcode = '22023';
  end if;
  v_antes := public.periodo_da_escala(p_colaborador, p_desde);
  if v_antes.colaborador_id is null or v_antes.fora then
    raise exception 'A pessoa não está na escala neste dia.' using errcode = '22023';
  end if;

  select nome into v_nome from public.colaboradores where id = v_eu;
  delete from public.escala_pessoas where colaborador_id = p_colaborador and desde > p_desde;
  delete from public.escala_dias where colaborador_id = p_colaborador and dia >= p_desde;
  insert into public.escala_pessoas (colaborador_id, desde, fora, faz_rodizio, entrada, saida, intervalo_saida, intervalo_retorno)
  values (p_colaborador, p_desde, true, v_antes.faz_rodizio, v_antes.entrada, v_antes.saida, v_antes.intervalo_saida, v_antes.intervalo_retorno)
  on conflict (colaborador_id, desde) do update set fora = true;

  insert into public.escala_alteracoes (autor_id, autor_nome, colaborador_id, o_que, dia, antes, depois)
  values (v_eu, coalesce(v_nome, ''), p_colaborador, 'saida', p_desde, 'na escala', 'fora da escala (turno da ficha)');
end $$;
revoke all on function public.tirar_da_escala(text, date) from public, anon;
grant execute on function public.tirar_da_escala(text, date) to authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- CONFERÊNCIA: tudo true
-- ------------------------------------------------------------
select
  (select count(*) = 2 from information_schema.columns
    where table_schema = 'public' and table_name = 'escala_pessoas' and column_name in ('desde', 'fora')) as periodos,
  (select array_agg(a.attname::text order by a.attnum) = array['colaborador_id', 'desde']
     from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = 'public.escala_pessoas'::regclass and i.indisprimary) as chave_com_periodo,
  (select relrowsecurity from pg_class where oid = 'public.escala_alteracoes'::regclass) as registro_com_rls,
  not (has_table_privilege('authenticated', 'public.escala_dias', 'insert, update, delete, truncate')
       or has_table_privilege('authenticated', 'public.escala_pessoas', 'insert, update, delete, truncate')
       or has_table_privilege('authenticated', 'public.escala_alteracoes', 'insert, update, delete, truncate')) as ninguem_grava_pela_api,
  (select bool_and(prosecdef) from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('salvar_dias_da_escala', 'salvar_pessoa_na_escala', 'tirar_da_escala', 'posso_editar_escala')) as funcoes_conferem_no_banco,
  not (has_function_privilege('anon', 'public.salvar_dias_da_escala(jsonb)', 'execute')
       or has_function_privilege('anon', 'public.salvar_pessoa_na_escala(text, date, boolean, text, text, text, text)', 'execute')
       or has_function_privilege('anon', 'public.tirar_da_escala(text, date)', 'execute')) as anonimo_nao_grava,
  not has_function_privilege('authenticated', 'public.periodo_da_escala(text, date)', 'execute') as periodo_so_por_dentro;
