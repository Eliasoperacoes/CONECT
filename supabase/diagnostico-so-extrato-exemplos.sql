-- "SÓ NO EXTRATO": OS EXEMPLOS, UMA LINHA POR DIVERGÊNCIA. Só lê.
--
-- Bloco A — "autorização diferente": até 15 linhas, com a parcela do RSYS
-- mais parecida ao lado (a autorização, a venda, o vencimento e o lançamento).
-- Bloco B — "não está no RSYS" na loja: até 15 linhas, procuradas agora em
-- TODAS as lojas e com qualquer número de parcelas (valor da parcela a até
-- R$ 1, ou o total da venda batendo, venda a até 15 dias).
-- Bloco C — o começo do que o RSYS mandou: o primeiro vencimento e a
-- primeira venda das parcelas da loja.
with e as (
  select d.id, d.loja, d.maquininha,
         x->>'autorizacao' as aut, public.cartoes_autorizacao(x->>'autorizacao') as aut_n,
         (x->>'data_venda')::date as dv, (x->>'data_pagamento')::date as dp,
         (x->>'parcela')::int as pa, (x->>'parcelas')::int as pq,
         coalesce((x->>'valor_bruto')::numeric, (x->>'valor_liquido')::numeric) as v
    from public.cartoes_divergencias d, jsonb_array_elements(d.extrato) x
   where d.tipo = 'so_extrato' and d.fechada_em is null
), p as materialized (
  -- As parcelas do RSYS perto das vendas do extrato, com a autorização já
  -- normalizada UMA vez (normalizar a cada comparação derrubava a consulta)
  select q.*, public.cartoes_autorizacao(q.autorizacao) as aut_n
    from public.cartoes_parcelas q
   where q.data_venda between (select min(dv) - 60 from e) and (select max(dv) + 60 from e)
), na_loja as (
  -- A mesma busca da consulta anterior: só a loja, mesmo número de parcelas
  select e.id as eid, e.pa as epa, e.v as ev, p.*,
         row_number() over (partition by e.id, e.pa, e.v
                            order by (p.aut_n is not distinct from e.aut_n) desc,
                                     (p.parcela = e.pa) desc, abs(p.valor_parcela - e.v), abs(p.data_venda - e.dv), p.id) as n
    from e join p
      on p.loja = e.loja
     and ((p.aut_n = e.aut_n and abs(p.data_venda - e.dv) <= 60)
          or (p.parcelas = e.pq and abs(p.valor_parcela - e.v) <= 1 and abs(p.data_venda - e.dv) <= 10))
), a as (
  select 'A aut diferente' as bloco, e.aut as aut_extrato, q.autorizacao as aut_rsys,
         to_char(e.dv, 'DD/MM/YY') || ' × ' || to_char(q.data_venda, 'DD/MM/YY') as venda,
         e.pa || '/' || e.pq || ' × ' || q.parcela || '/' || q.parcelas as parcela,
         e.v || ' × ' || q.valor_parcela as valor,
         to_char(e.dp, 'DD/MM/YY') || ' × ' || to_char(q.vencimento, 'DD/MM/YY') as pago_vence,
         q.loja || ' · lanç ' || q.lancamento_caixa || ' · ' || q.maquininha_rsys as rsys
    from e join na_loja q on q.eid = e.id and q.epa = e.pa and q.ev = e.v and q.n = 1
   where e.aut_n is not null and q.aut_n is not null and q.aut_n <> e.aut_n
     and not exists (select 1 from public.cartoes_pares x where x.parcela_id = q.id)
   order by e.dp, e.dv
   limit 15
), b as (
  select 'B fora da loja' as bloco, e.aut, q.autorizacao,
         to_char(e.dv, 'DD/MM/YY') || coalesce(' × ' || to_char(q.data_venda, 'DD/MM/YY'), ''),
         e.pa || '/' || e.pq || coalesce(' × ' || q.parcela || '/' || q.parcelas, ''),
         e.v || coalesce(' × ' || q.valor_parcela || ' (venda ' || q.valor_venda || ')', ''),
         to_char(e.dp, 'DD/MM/YY') || coalesce(' × ' || to_char(q.vencimento, 'DD/MM/YY'), ''),
         coalesce(q.loja || ' · lanç ' || q.lancamento_caixa || ' · ' || q.maquininha_rsys, 'nada parecido em loja nenhuma')
    from e
    left join lateral (
      select p.* from p
       where p.aut_n = e.aut_n
          or (abs(p.data_venda - e.dv) <= 15
              and (abs(p.valor_parcela - e.v) <= 1 or abs(p.valor_venda - e.v * e.pq) <= 1))
       order by (p.aut_n is not distinct from e.aut_n) desc,
                abs(p.valor_parcela - e.v), abs(p.data_venda - e.dv), p.id
       limit 1) q on true
   where not exists (select 1 from na_loja c where c.eid = e.id and c.epa = e.pa and c.ev = e.v)
   order by e.dp, e.dv
   limit 15
), c as (
  select 'C começo do RSYS', null, null, 'primeira venda ' || to_char(min(t.data_venda), 'DD/MM/YY'), null, null,
         'primeiro vencimento ' || to_char(min(t.vencimento), 'DD/MM/YY'), t.loja || ' · ' || count(*) || ' parcelas'
    from public.cartoes_parcelas t
   where t.loja in (select loja from e)
   group by t.loja
)
select * from a union all select * from b union all select * from c;
