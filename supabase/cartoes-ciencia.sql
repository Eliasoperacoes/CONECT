-- ============================================================
-- CONFERÊNCIA DE CARTÕES — A CIÊNCIA (17/12/2026)
--
-- Pedido do Elias: a conferência vai uma a uma, e "Ciente" fecha a
-- divergência na hora, sem a obrigação de escrever nada (antes, o "Fechar à
-- mão" exigia um motivo de 5 letras). E, filtrando, dá para dar ciência a
-- todas as da lista de uma vez: há divergência que não precisa de conserto,
-- e uma a uma seria moroso.
--
--   · cartoes_dar_ciencia(ids, observação opcional) — nova: fecha as
--     abertas da lista, só das lojas que a pessoa confere; devolve quantas;
--   · cartoes_fechar_divergencia — a mesma de antes, agora sem o motivo
--     obrigatório (chama a de cima).
--
-- Fecha "à mão" como antes: dada a ciência, o cruzamento não reabre.
-- As duas funções moram também em cartoes-cruzamento.sql, com o mesmo
-- texto (um teste confere). Não mexe em dado. Pode rodar de novo.
-- ============================================================

-- Ciência em lote: as selecionadas na tela (o filtro inteiro, por exemplo),
-- de uma vez. Só as abertas das lojas que a pessoa confere; devolve quantas.
create or replace function public.cartoes_dar_ciencia(p_ids bigint[], p_justificativa text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_quantas integer;
begin
  update public.cartoes_divergencias d
     set fechada_em = now(), fechada_como = 'a_mao', fechada_por = public.meu_colaborador_id(),
         fechada_por_nome = (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
         justificativa = nullif(left(btrim(coalesce(p_justificativa, '')), 500), '')
   where d.id = any (coalesce(p_ids, '{}'))
     and d.fechada_em is null
     and d.loja = any (public.cartoes_lojas_que_confiro());
  get diagnostics v_quantas = row_count;
  return v_quantas;
end;
$$;

-- A CIÊNCIA (Elias, 17/12/2026): a conferência vai uma a uma, e "Ciente"
-- fecha na hora, sem ter de escrever nada. A observação é opcional. Fecha
-- "à mão" (a_mao): é essa linha que impede o cruzamento de abrir de novo.
create or replace function public.cartoes_fechar_divergencia(p_divergencia bigint, p_justificativa text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.cartoes_dar_ciencia(array[p_divergencia], p_justificativa) = 0 then
    raise exception 'Divergência não encontrada, já fechada, ou de uma loja que você não confere' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.cartoes_dar_ciencia(bigint[], text) from public, anon;
grant execute on function public.cartoes_dar_ciencia(bigint[], text) to authenticated;
revoke all on function public.cartoes_fechar_divergencia(bigint, text) from public, anon;
grant execute on function public.cartoes_fechar_divergencia(bigint, text) to authenticated;

notify pgrst, 'reload schema';

-- Conferência: as duas funções existem (true, true) e o motivo deixou de
-- ser obrigatório (true); depois, por loja, as abertas e as fechadas à mão
select 'funções' as bloco, null::text as loja,
       (to_regprocedure('public.cartoes_dar_ciencia(bigint[], text)') is not null)::text as a,
       (to_regprocedure('public.cartoes_fechar_divergencia(bigint, text)') is not null)::text as b,
       (pg_get_functiondef('public.cartoes_fechar_divergencia(bigint, text)'::regprocedure) not like '%Escreva o motivo%')::text as c
union all
select 'por loja', d.loja,
       count(*) filter (where d.fechada_em is null)::text || ' abertas',
       count(*) filter (where d.fechada_como = 'a_mao')::text || ' à mão',
       null
  from public.cartoes_divergencias d
 group by d.loja
order by 1, 2;
