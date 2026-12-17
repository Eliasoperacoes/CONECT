-- ============================================================
-- CONFERÊNCIA DE CARTÕES — APAGAR AS FECHADAS (17/12/2026)
--
-- Pedido do Elias em 17/12/2026: depois de analisar, poder apagar as
-- divergências fechadas, que senão acumulam na aba Fechadas.
--
-- cartoes_apagar_fechadas(ids): só quem confere todas as lojas; só as
-- fechadas como "corrigida", "cancelada" ou "par confirmado". A fechada À
-- MÃO fica: é a linha dela que impede o cruzamento de abri-la de novo
-- (cartoes_cruzar só não abre quando há aberta ou fechada à mão com a
-- mesma chave). O par confirmado pode sair: a escolha fica em
-- cartoes_pares_confirmados.
--
-- O MESMO TEXTO da função está em cartoes-cruzamento.sql (um teste
-- confere). Não mexe em dado nenhum: só cria a função. Pode rodar de novo.
-- ============================================================

create or replace function public.cartoes_apagar_fechadas(p_ids bigint[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if not public.cartoes_confiro_todas() then
    raise exception 'Só quem confere todas as lojas apaga divergências' using errcode = '42501';
  end if;
  delete from public.cartoes_divergencias
   where id = any (coalesce(p_ids, '{}'))
     and fechada_em is not null
     and fechada_como in ('corrigida', 'cancelada', 'par_confirmado');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.cartoes_apagar_fechadas(bigint[]) from public, anon;
grant execute on function public.cartoes_apagar_fechadas(bigint[]) to authenticated;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: a função existe (true); por loja, quantas fechadas a tela
-- deixa apagar e quantas ficam (as fechadas à mão)
select
  to_regprocedure('public.cartoes_apagar_fechadas(bigint[])') is not null as funcao_nova,
  (select string_agg(x.loja || ': ' || x.apagaveis || ' podem sair, ' || x.a_mao || ' à mão ficam', ' · ' order by x.loja)
     from (select d.loja,
                  count(*) filter (where d.fechada_como in ('corrigida', 'cancelada', 'par_confirmado')) as apagaveis,
                  count(*) filter (where d.fechada_como = 'a_mao') as a_mao
             from public.cartoes_divergencias d
            where d.fechada_em is not null
            group by d.loja) x) as fechadas_por_loja;
