-- ============================================================
-- CONFERÊNCIA DE CARTÕES — POR QUE A SIPAG NÃO CASOU (17/12/2026)
--
-- Só lê. O extrato da Sipag de Pirassununga (SIPAG CB-114903170001, 361
-- linhas, pagamentos de novembro) casou ZERO parcelas, e 364 parcelas de
-- Sipag ficaram "só no RSYS". Ou o extrato é de outra conta, ou as
-- parcelas de Sipag do RSYS guardam outra coisa no lugar da autorização.
-- Um bloco por linha, com a loja em toda linha; nenhum número de cartão
-- nem de autorização sai daqui, só contagens e formatos:
--
--   1 mesma autorização: linhas do extrato que têm parcela com a mesma
--     autorização (os 6 últimos) em QUALQUER loja, empresa e maquininha
--   2 sem autorização igual: linhas do extrato sem parcela nenhuma com a
--     mesma autorização
--   3 mesmo valor e dia: linhas com parcela de Sipag de Pirassununga de
--     mesmo valor, mesmo dia da venda e mesma parcela (3/10 = 3/10)
--   4 autorização no RSYS: o formato da autorização nas parcelas de Sipag
--   5 autorização no extrato: o formato dela nas linhas da Sipag
-- ============================================================

with linhas as (
  select l.ordem, l.data_venda, l.parcela, l.parcelas, l.valor_bruto, l.autorizacao,
         public.cartoes_autorizacao(l.autorizacao) as aut
    from public.cartoes_extrato_linhas l
    join public.cartoes_extratos e on e.id = l.extrato_id
   where e.loja = 'Pirassununga' and e.formato = 'sipag'
), parcelas as (
  select p.loja, p.empresa, p.maquininha_rsys, right(public.cartoes_autorizacao(p.autorizacao), 6) as aut6
    from public.cartoes_parcelas p
   where p.autorizacao is not null
)
select '1 mesma autorização' as bloco, p.loja, 'empresa ' || p.empresa || ' · ' || p.maquininha_rsys as onde,
       count(distinct l.ordem)::text as quantas
  from linhas l join parcelas p on p.aut6 = right(l.aut, 6)
 where l.aut is not null
 group by p.loja, p.empresa, p.maquininha_rsys
union all
select '2 sem autorização igual', 'Pirassununga', 'linhas do extrato com autorização', count(*)::text
  from linhas l
 where l.aut is not null and not exists (select 1 from parcelas p where p.aut6 = right(l.aut, 6))
union all
select '3 mesmo valor e dia', 'Pirassununga', 'empresa ' || p.empresa || ' · ' || p.maquininha_rsys,
       count(distinct l.ordem)::text
  from linhas l
  join public.cartoes_parcelas p
    on p.loja = 'Pirassununga' and p.maquininha_rsys ilike '%sipag%'
   and p.valor_parcela = l.valor_bruto and p.data_venda = l.data_venda
   and p.parcela = l.parcela and p.parcelas = l.parcelas
 group by p.empresa, p.maquininha_rsys
union all
select '4 autorização no RSYS', 'Pirassununga', 'empresa ' || p.empresa || ' · ' || p.maquininha_rsys || ' · '
       || case when p.autorizacao is null then 'vazia'
               when p.autorizacao ~ '^[0-9]+$' then length(p.autorizacao) || ' dígitos'
               else length(p.autorizacao) || ' caracteres, com letra' end,
       count(*)::text
  from public.cartoes_parcelas p
 where p.loja = 'Pirassununga' and p.maquininha_rsys ilike '%sipag%'
 group by 3
union all
select '5 autorização no extrato', 'Pirassununga',
       case when l.autorizacao is null then 'vazia'
            when l.autorizacao ~ '^[0-9]+$' then length(l.autorizacao) || ' dígitos'
            else length(l.autorizacao) || ' caracteres, com letra' end,
       count(*)::text
  from linhas l
 group by 3
order by 1, 3;
