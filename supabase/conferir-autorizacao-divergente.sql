-- ============================================================
-- CONFERÊNCIA DE CARTÕES — AS "AUTORIZAÇÃO DIVERGENTE" E "É A MESMA VENDA?" ABERTAS (17/12/2026)
--
-- Só lê. O delta cartoes-autorizacao-divergente.sql abriu 92 em
-- Pirassununga, e o diagnóstico de antes esperava perto de 43 (só as
-- "só no extrato" da PagSeguro). Esta consulta mostra cada uma para
-- separar a autorização digitada errada (1 ou 2 caracteres diferentes)
-- da venda casada só porque o valor e o vencimento coincidiram (as
-- autorizações nada parecidas).
--
-- Depois de cartoes-mesma-venda.sql, traz também as "É a mesma venda?"
-- (a venda sugerida no lugar da parcela do RSYS), primeiro, e a distância
-- que o cruzamento usa (cartoes_distancia: até 3 é "parecida").
--
-- Uma linha por divergência, com a loja, a maquininha e o tipo em toda linha.
-- "diferem": quantos caracteres das duas autorizações (sem espaços nem
-- zeros à esquerda) são diferentes, posição a posição; "tamanho
-- diferente" quando uma é mais comprida. As mais diferentes vêm primeiro.
-- A coluna "do_tipo_na_maquininha" repete em cada linha quantas há daquele
-- tipo na maquininha.
-- ============================================================

with d as (
  select d.id, d.loja, d.maquininha, d.tipo,
         public.cartoes_autorizacao(d.extrato->0->>'autorizacao') as aut_extrato,
         public.cartoes_autorizacao(coalesce(d.rsys->0, d.candidatos->0)->>'autorizacao') as aut_rsys,
         d.extrato->0 as l, coalesce(d.rsys->0, d.candidatos->0) as p,
         jsonb_array_length(d.extrato) as linhas, jsonb_array_length(d.rsys) as parcelas_rsys
    from public.cartoes_divergencias d
   where d.tipo in ('autorizacao_divergente', 'mesma_venda') and d.fechada_em is null
), c as (
  select d.*,
         case when length(d.aut_extrato) = length(d.aut_rsys)
              then (select count(*) from generate_series(1, length(d.aut_extrato)) i
                     where substr(d.aut_extrato, i, 1) <> substr(d.aut_rsys, i, 1))
         end as n_diferem
    from d
)
select c.loja, c.maquininha, c.tipo,
       c.aut_extrato, c.aut_rsys,
       public.cartoes_distancia(c.aut_extrato, c.aut_rsys) as distancia,
       coalesce(c.n_diferem::text, 'tamanho diferente') as diferem,
       coalesce(c.l->>'parcela', '-') || '/' || coalesce(c.l->>'parcelas', '-') || ' R$ '
         || coalesce(c.l->>'valor_bruto', (c.l->>'valor_liquido') || ' líq.', '-')
         || ' · venda ' || coalesce(c.l->>'data_venda', '-') || ' · pago ' || coalesce(c.l->>'data_pagamento', '-') as no_extrato,
       coalesce(c.p->>'parcela', '-') || '/' || coalesce(c.p->>'parcelas', '-') || ' R$ ' || coalesce(c.p->>'valor_parcela', '-')
         || ' · venda ' || coalesce(c.p->>'data_venda', '-') || ' · vence ' || coalesce(c.p->>'vencimento', '-') as no_rsys,
       c.p->>'lancamento_caixa' as lancamento,
       c.linhas, c.parcelas_rsys,
       count(*) over (partition by c.loja, c.maquininha, c.tipo) as do_tipo_na_maquininha
  from c
 order by c.loja, c.maquininha, c.tipo desc, public.cartoes_distancia(c.aut_extrato, c.aut_rsys) desc, c.aut_extrato;
