-- ============================================================
-- CONFERÊNCIA DE CARTÕES — APAGAR AS "SÓ NO RSYS" DA LOJA 7 (17/12/2026)
--
-- Com cartoes-empresa-da-maquininha.sql, as vendas da empresa 7 lançadas
-- como "PAGBANK" passaram da PagSeguro 793499785 (loja 1) para a 793499823
-- (loja 7), e as "só no RSYS" delas fecharam como "corrigida". Ninguém
-- corrigiu nada: elas eram divergência por engano. O Elias autorizou
-- apagar em 17/12/2026 (o uso atual ainda é teste).
--
-- Apaga só as "só no RSYS" de Pirassununga fechadas como "corrigida" desde
-- 17/12/2026 em que TODAS as parcelas são da empresa 7 com "PAGBANK". Se
-- rodar de novo, não acha mais nenhuma.
--
-- A conferência mostra também o extrato da Sipag subido em 17/12.
-- ============================================================

create temp table if not exists cz_apagadas (id bigint);
truncate cz_apagadas;

with apagadas as (
  delete from public.cartoes_divergencias d
   where d.loja = 'Pirassununga' and d.tipo = 'so_rsys'
     and d.fechada_como = 'corrigida' and d.fechada_em >= date '2026-12-17'
     and jsonb_array_length(d.rsys) > 0
     -- toda parcela existe e é da empresa 7 com "PAGBANK"
     and not exists (select 1 from jsonb_array_elements(d.rsys) x
                      where not exists (select 1 from public.cartoes_parcelas p
                                         where p.id = x->>'id' and p.empresa = 7
                                           and public.cartoes_nome(p.maquininha_rsys) = 'PAGBANK'))
  returning d.id
)
insert into cz_apagadas select id from apagadas;

-- CONFERÊNCIA, um bloco por linha (com a loja em toda linha):
--   1 apagadas: quantas saíram (perto de 73)
--   2 sobrou: as "só no RSYS" fechadas hoje como "corrigida" que ficaram,
--     uma por linha, com a empresa e o nome no RSYS de cada uma
--   3 extrato: os extratos da Sipag de Pirassununga
--   4 sipag no rsys: por empresa e nome, quantas parcelas casaram e
--     quantas estão numa "só no RSYS" aberta
--   5 abertas: as divergências abertas de Pirassununga, por tipo e maquininha
select '1 apagadas' as bloco, 'Pirassununga' as loja, null::text as o_que, null::text as nome,
       (select count(*) from cz_apagadas)::text as quantas, null::text as detalhe
union all
select '2 sobrou', d.loja, d.maquininha,
       (select string_agg(distinct 'empresa ' || p.empresa || ' · ' || p.maquininha_rsys, ', ')
          from jsonb_array_elements(d.rsys) x join public.cartoes_parcelas p on p.id = x->>'id'),
       jsonb_array_length(d.rsys)::text,
       'lançamento ' || coalesce(d.rsys->0->>'lancamento_caixa', '?') || ' · fechou ' || to_char(d.fechada_em, 'DD/MM HH24:MI')
  from public.cartoes_divergencias d
 where d.loja = 'Pirassununga' and d.tipo = 'so_rsys'
   and d.fechada_como = 'corrigida' and d.fechada_em >= date '2026-12-17'
union all
select '3 extrato', e.loja, e.formato || ' · ' || e.cobre, e.estabelecimentos, e.linhas::text,
       to_char(e.inicio, 'DD/MM/YYYY') || ' a ' || to_char(e.fim, 'DD/MM/YYYY') || ' · ' || e.arquivo
  from public.cartoes_extratos e
 where e.loja = 'Pirassununga' and e.formato = 'sipag'
union all
select '4 sipag no rsys', p.loja, 'empresa ' || p.empresa, p.maquininha_rsys, count(*)::text,
       'casadas ' || count(*) filter (where exists (select 1 from public.cartoes_pares x where x.parcela_id = p.id))
       || ' · em só no RSYS ' || count(*) filter (where exists (
            select 1 from public.cartoes_divergencias d cross join jsonb_array_elements(d.rsys) x
             where d.loja = 'Pirassununga' and d.tipo = 'so_rsys' and d.fechada_em is null and x->>'id' = p.id))
  from public.cartoes_parcelas p
 where p.loja = 'Pirassununga' and p.maquininha_rsys ilike '%sipag%'
 group by p.loja, p.empresa, p.maquininha_rsys
union all
select '5 abertas', d.loja, d.tipo, coalesce(d.maquininha, '(sem maquininha)'), count(*)::text, null
  from public.cartoes_divergencias d
 where d.loja = 'Pirassununga' and d.fechada_em is null
 group by d.loja, d.tipo, d.maquininha
order by 1, 3, 4;
