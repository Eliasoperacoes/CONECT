-- ============================================================
-- CONFERÊNCIA DE CARTÕES — O PAGAMENTO CASA PELO VENCIMENTO (12/12/2026)
--
-- Duas correções no cruzamento, achadas no extrato da PagSeguro de
-- Palmeiras (venda 30564, lançada em 6x em 01/08/2026):
--
--   1. Regra 2 (seção 5 da especificação): quando o extrato traz a data
--      do pagamento, ela tem que ficar a até 5 dias do vencimento, e a
--      data da venda não conta. Antes valia "a venda a até 3 dias OU o
--      pagamento a até 5": a parcela 3/6, paga em 01/11, virou "Confirmar
--      par" com as parcelas 4/6, 5/6 e 6/6 da MESMA venda — que vencem
--      30, 60 e 90 dias depois.
--   2. "Só no extrato" só dentro do que o RSYS mandou: o Painel manda as
--      parcelas que vencem a partir de 01/11/2026, e a 3/6 vencia antes.
--      O pagamento anterior ao começo dos dados do RSYS da loja (com 5 dias
--      de folga) não é divergência: a parcela dele não veio.
--
-- Rodado na produção em 12/12/2026. No fim, cruza as cinco lojas de novo:
-- o "Confirmar par" errado fecha sozinho.
--
-- Depende de cartoes-cruzamento.sql. Pode rodar de novo.
-- ============================================================

-- A função do cruzamento com as duas correções ia aqui; saiu em
-- 17/12/2026, depois de rodado, para que rodar este arquivo de novo não
-- tire o cancelamento do cruzamento. A versão atual está em
-- cartoes-cruzamento.sql e no delta mais novo
-- (cartoes-cancelamentos-pronto-sipag.sql).

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas com a regra nova
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA: as duas primeiras true; por loja, as divergências abertas ou o erro
select
  position('else abs(p.data_venda - l.data_venda) <= 3 end' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as pagamento_pelo_vencimento,
  position('v_rsys_desde + 5' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as so_extrato_no_que_o_rsys_mandou,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
