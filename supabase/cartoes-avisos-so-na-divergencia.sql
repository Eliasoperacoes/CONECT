-- ============================================================
-- CONFERÊNCIA DE CARTÕES — O AVISO DO RSYS SÓ DENTRO DA DIVERGÊNCIA
-- (12/12/2026)
--
-- A divergência sai só da comparação extrato × RSYS. O aviso que o Painel
-- marca na parcela (sem departamento, fora do departamento da loja,
-- parcelas que não somam, maquininha de outra loja, vencimento inválido)
-- deixa de ser divergência por si: aparece dentro da divergência real da
-- mesma venda, no retrato da parcela. Pedido do Elias em 12/12/2026 — as
-- abertas de então eram todas avisos, nenhuma vinda de extrato.
--
--   1. Apaga as divergências do tipo "aviso_rsys", abertas e fechadas.
--      Fechá-las como "corrigida" diria que alguém corrigiu o RSYS.
--   2. Tira o tipo da lista que a tabela aceita.
--   3. Cruza as cinco lojas de novo.
--
-- A função do cruzamento sem o aviso ia aqui; saiu em 12/12/2026, depois
-- de rodado, para que rodar este arquivo de novo não volte a regra velha.
-- A versão atual está em cartoes-cruzamento.sql e no delta mais novo
-- (cartoes-mesma-venda.sql).
--
-- Depende de cartoes-cruzamento.sql. Pode rodar de novo.
-- ============================================================

delete from public.cartoes_divergencias where tipo = 'aviso_rsys';

alter table public.cartoes_divergencias drop constraint if exists cartoes_divergencias_tipo_check;
alter table public.cartoes_divergencias add constraint cartoes_divergencias_tipo_check
  check (tipo in ('parcelas_diferentes', 'valor_diferente', 'maquininha_trocada', 'autorizacao_divergente',
                  'so_extrato', 'so_rsys', 'confirmar_par', 'mesma_venda', 'cancelada_na_maquininha'));


revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas com a regra nova
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA: as três primeiras true; por loja, as divergências abertas
-- (zero enquanto não houver extrato) ou o erro
select
  not exists (select 1 from public.cartoes_divergencias where tipo = 'aviso_rsys') as nenhum_aviso_sozinho,
  (select pg_get_constraintdef(k.oid) not like '%aviso_rsys%'
     from pg_constraint k where k.conname = 'cartoes_divergencias_tipo_check') as tipo_fora_da_lista,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
