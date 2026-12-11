-- ============================================================
-- CONSULTA: AS PARCELAS DE CARTÃO DO RSYS CHEGARAM? (11/12/2026)
--
-- Depois da primeira carga do Painel de compras: quantas parcelas há em
-- cada loja, de quantas vendas, de que vencimento a que vencimento, com
-- quantos avisos do RSYS, e quando chegou a última. O total da linha
-- "TOTAL" tem que bater com o "gravadas" que o Painel contou.
--
-- Só contagens: nenhuma parcela aparece aqui. Não muda nada.
-- ============================================================

select
  coalesce(loja, 'TOTAL')                                                   as onde,
  count(*)                                                                  as parcelas,
  -- uma venda = um lançamento de caixa da empresa (as parcelas dela repetem o número)
  count(distinct empresa::text || '-' || coalesce(lancamento_caixa::text, id))   as vendas,
  min(vencimento)                                                           as primeiro_vencimento,
  max(vencimento) filter (where vencimento < date '2100-01-01')             as ultimo_vencimento,
  count(*) filter (where autorizacao is null)                               as sem_autorizacao,
  count(*) filter (where aviso_rsys is not null)                            as com_aviso_rsys,
  max(recebida_em) at time zone 'America/Sao_Paulo'                         as ultima_chegada
from public.cartoes_parcelas
group by rollup (loja)
order by grouping(loja), loja;
