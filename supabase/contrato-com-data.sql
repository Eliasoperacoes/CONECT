-- ============================================================
-- O CONTRATO TEM DATA (Elias, 22/12/2026) — ALTERA A ESTRUTURA
--
-- O Isaac André da Silva Rossoni saiu do estágio (E3, 5h) para auxiliar de
-- estoque em 16/12. O RH mudou a ficha, e o espelho INTEIRO dele passou a
-- ser contado como de efetivo: os dias de estágio viraram débito. A ficha
-- valia para todos os dias — só o horário próprio tinha data.
--
-- O que este script faz:
--   1. a coluna `contratos_anteriores` (jsonb): os contratos que valeram
--      antes do atual, cada um até o dia `ate`. O app guarda o de antes ao
--      mudar cargo, setor, turno ou jornada com "vale a partir de"
--      (`trocarContrato`), e toda conta de um dia usa a ficha daquele dia
--      (`fichaNaData`);
--   2. só o RH e o TI mudam o histórico: a pessoa editando a própria ficha
--      tem o valor de antes devolvido, como já acontece com o turno;
--   3. a leitura pela função `contratos_anteriores()`, para quem vê a
--      jornada da pessoa — a própria, a alçada (`posso_decidir_jornada`) e
--      o RH, os mesmos de `fichas_reservadas()`. A coluna NÃO entra na
--      leitura direta da tabela (`travar_colunas_da_ficha`).
--
-- O mesmo bloco está no esquema.sql; há teste conferindo o texto.
-- Rode ANTES de colar as funções e de publicar o aplicativo desta versão.
-- Pode rodar de novo.
-- ============================================================

alter table public.colaboradores
  add column if not exists contratos_anteriores jsonb;

alter table public.colaboradores drop constraint if exists colaboradores_contratos_anteriores_lista;
alter table public.colaboradores
  add constraint colaboradores_contratos_anteriores_lista
  check (contratos_anteriores is null or jsonb_typeof(contratos_anteriores) = 'array');

create or replace function public.contrato_anterior_so_do_rh()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Sem usuário (`auth.uid()` nulo) é o SQL Editor do TI
  if auth.uid() is null or public.cuido_de_pessoas() then
    return new;
  end if;
  new.contratos_anteriores := old.contratos_anteriores;
  return new;
end;
$$;

revoke all on function public.contrato_anterior_so_do_rh() from public, anon, authenticated;

drop trigger if exists colaboradores_contrato_anterior_so_do_rh on public.colaboradores;
create trigger colaboradores_contrato_anterior_so_do_rh
  before update of contratos_anteriores on public.colaboradores
  for each row execute function public.contrato_anterior_so_do_rh();

create or replace function public.contratos_anteriores()
returns table (id text, contratos_anteriores jsonb)
language sql
stable
security definer
set search_path = public
as $$
  with eu as (select public.meu_colaborador_id() as id, public.cuido_de_pessoas() as rh)
  select c.id, c.contratos_anteriores
    from public.colaboradores c, eu
   where eu.id is not null
     and c.contratos_anteriores is not null
     and (c.id = eu.id or eu.rh or public.posso_decidir_jornada(c.id));
$$;

revoke all on function public.contratos_anteriores() from public, anon;
grant execute on function public.contratos_anteriores() to authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- CONFERÊNCIA: tudo true.
-- ------------------------------------------------------------
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'colaboradores'
             and column_name = 'contratos_anteriores')                                   as coluna,
  not has_column_privilege('authenticated', 'public.colaboradores', 'contratos_anteriores', 'select')
                                                                                         as fora_da_leitura_direta,
  exists (select 1 from pg_trigger
           where tgname = 'colaboradores_contrato_anterior_so_do_rh' and not tgisinternal) as so_o_rh_muda,
  has_function_privilege('authenticated', 'public.contratos_anteriores()', 'execute')
    and not has_function_privilege('anon', 'public.contratos_anteriores()', 'execute')  as leitura_pela_funcao;
