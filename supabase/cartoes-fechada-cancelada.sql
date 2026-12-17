-- ============================================================
-- CONFERÊNCIA DE CARTÕES — FECHADA COMO "CANCELADA" (17/12/2026)
--
-- A divergência que some porque a maquininha cancelou a venda fechava
-- como "corrigida", o que diz que alguém corrigiu o RSYS. Pedido do Elias
-- em 17/12/2026, depois dos cancelados de novembro: os 10 pagamentos da
-- venda 4V5ECU (10x R$ 216) eram "só no extrato" e fecharam como
-- "corrigida" ao subir o relatório de cancelamentos.
--
--   1. O jeito de fechar "cancelada" entra na lista da tabela.
--   2. O cruzamento fecha como "cancelada" quando a linha da divergência
--      foi anulada por um cancelamento, ou quando a parcela dela virou
--      "Cancelada na maquininha".
--   3. As "só no extrato" já fechadas como "corrigida" cuja linha tem o
--      cancelamento no banco passam a "cancelada".
--
-- Rodado na produção em 17/12/2026. Depende de
-- cartoes-cancelamentos-pronto-sipag.sql. Pode rodar de novo.
-- ============================================================

alter table public.cartoes_divergencias drop constraint if exists cartoes_divergencias_fechada_como_check;
alter table public.cartoes_divergencias add constraint cartoes_divergencias_fechada_como_check
  check (fechada_como in ('corrigida', 'a_mao', 'par_confirmado', 'cancelada'));

-- A função do cruzamento com o "cancelada" ia aqui; saiu em 17/12/2026,
-- depois de rodado, para que rodar este arquivo de novo não volte a regra
-- velha. A versão atual está em cartoes-cruzamento.sql e no delta mais
-- novo (cartoes-autorizacao-divergente.sql).

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- As que já fecharam como "corrigida" e eram um pagamento que o
-- cancelamento anulou (o mesmo teste do cruzamento, nas linhas gravadas)
update public.cartoes_divergencias d
   set fechada_como = 'cancelada'
 where d.tipo = 'so_extrato' and d.fechada_como = 'corrigida'
   and exists (select 1
                 from public.cartoes_extrato_linhas c
                 join public.cartoes_extratos e on e.id = c.extrato_id
                where c.loja = d.loja
                  and (e.cobre = 'cancelamentos' or upper(btrim(c.evento)) = 'CANCELAMENTO')
                  and public.cartoes_autorizacao(c.autorizacao) = public.cartoes_autorizacao(d.extrato->0->>'autorizacao')
                  and public.cartoes_nome(c.estabelecimento) = public.cartoes_nome(d.extrato->0->>'estabelecimento')
                  and c.data_venda = (d.extrato->0->>'data_venda')::date
                  and c.parcela is not distinct from (d.extrato->0->>'parcela')::integer
                  and c.parcelas is not distinct from (d.extrato->0->>'parcelas')::integer
                  and coalesce(c.valor_bruto, c.valor_liquido)
                      = coalesce((d.extrato->0->>'valor_bruto')::numeric, (d.extrato->0->>'valor_liquido')::numeric));

-- Cruza as cinco lojas com a regra nova
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA: as duas primeiras true; por loja, quantas fechadas como
-- "cancelada" (Pirassununga: as 10 da 4V5ECU) e as abertas ou o erro
select
  (select pg_get_constraintdef(k.oid) like '%cancelada%' from pg_constraint k where k.conname = 'cartoes_divergencias_fechada_como_check') as jeito_novo,
  position('then ''cancelada'' else ''corrigida''' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as cruzamento_novo,
  (select string_agg(x.loja || ': ' || x.n || ' (' || x.vendas || ')', ' · ' order by x.loja)
     from (select d.loja, count(*) as n,
                  string_agg(distinct coalesce(d.extrato->0->>'autorizacao', d.rsys->0->>'autorizacao', '?'), ', ') as vendas
             from public.cartoes_divergencias d where d.fechada_como = 'cancelada' group by d.loja) x) as fechadas_como_cancelada,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
