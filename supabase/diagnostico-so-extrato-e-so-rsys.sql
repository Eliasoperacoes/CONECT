-- POR QUE A LINHA DO EXTRATO E A PARCELA DO RSYS NÃO CASARAM. Só lê.
--
-- Junta cada "só no extrato" aberta com a "só no RSYS" aberta mais parecida
-- da mesma loja e maquininha (valor a até R$ 1, venda a até 10 dias) e diz
-- o que as separa. "sem parecida no RSYS": nenhuma parcela perto disso —
-- a venda pode não estar no RSYS de fato. No fim, as "só no RSYS" que
-- nenhuma linha do extrato procurou.
--
-- Uma linha por motivo: quantas, e até 6 exemplos (extrato → RSYS).
with e as (
  select d.id, d.loja, d.maquininha,
         x->>'autorizacao' as aut, public.cartoes_autorizacao(x->>'autorizacao') as aut_n,
         (x->>'data_venda')::date as dv, (x->>'data_pagamento')::date as dp,
         (x->>'parcela')::int as pa, (x->>'parcelas')::int as pq,
         coalesce((x->>'valor_bruto')::numeric, (x->>'valor_liquido')::numeric) as v
    from public.cartoes_divergencias d, jsonb_array_elements(d.extrato) x
   where d.tipo = 'so_extrato' and d.fechada_em is null
), r as (
  select d.id, d.loja, d.maquininha,
         x->>'autorizacao' as aut, public.cartoes_autorizacao(x->>'autorizacao') as aut_n,
         (x->>'data_venda')::date as dv, (x->>'vencimento')::date as venc,
         (x->>'parcela')::int as pa, (x->>'parcelas')::int as pq,
         (x->>'valor_parcela')::numeric as v, x->>'lancamento_caixa' as lanc
    from public.cartoes_divergencias d, jsonb_array_elements(d.rsys) x
   where d.tipo = 'so_rsys' and d.fechada_em is null
), perto as (
  select e.*, r.id as r_id, r.aut as r_aut, r.aut_n as r_aut_n, r.dv as r_dv, r.venc, r.pa as r_pa, r.pq as r_pq,
         r.v as r_v, r.lanc,
         row_number() over (partition by e.id, e.pa, e.v
                            order by (e.aut_n is not distinct from r.aut_n) desc, abs(r.v - e.v), abs(r.dv - e.dv), r.id) as n
    from e join r on r.loja = e.loja and r.maquininha is not distinct from e.maquininha
                 and abs(r.v - e.v) <= 1 and abs(r.dv - e.dv) <= 10
), motivo as (
  select e.loja, e.maquininha,
         case
           when p.r_id is null then 'sem parecida no RSYS'
           when e.aut_n is not null and p.r_aut_n is not null and e.aut_n <> p.r_aut_n then 'autorização diferente nos dois lados'
           when e.aut_n is null or p.r_aut_n is null then 'um lado sem autorização: ' ||
                case when e.pq <> p.r_pq then 'quantidade de parcelas diferente'
                     when abs(e.v - p.r_v) > 0.02 then 'valor diferente'
                     when e.dp is not null and abs(e.dp - p.venc) > 5 then 'pagamento a mais de 5 dias do vencimento'
                     else 'outro' end
           when e.pq <> p.r_pq then 'mesma autorização, parcelas diferentes'
           when e.pa <> p.r_pa then 'mesma autorização, número da parcela diferente'
           else 'mesma autorização, outro motivo'
         end as motivo,
         to_char(e.dv, 'DD/MM/YY') || ' ' || e.pa || '/' || e.pq || ' R$ ' || e.v || ' aut ' || coalesce(e.aut, '-')
           || coalesce(' pago ' || to_char(e.dp, 'DD/MM/YY'), '')
           || coalesce(' → RSYS lanç ' || p.lanc || ' ' || to_char(p.r_dv, 'DD/MM/YY') || ' ' || p.r_pa || '/' || p.r_pq || ' R$ ' || p.r_v
                       || ' aut ' || coalesce(p.r_aut, '-') || ' vence ' || to_char(p.venc, 'DD/MM/YY'), '') as exemplo
    from e left join perto p on p.id = e.id and p.pa is not distinct from e.pa and p.v = e.v and p.n = 1
)
select 'só no extrato' as lado, loja, maquininha, motivo, count(*) as quantas,
       string_agg(exemplo, '  |  ' order by exemplo) filter (where k <= 6) as exemplos_ate_6
  from (select m.*, row_number() over (partition by loja, maquininha, motivo order by exemplo) as k from motivo m) z
 group by loja, maquininha, motivo
union all
select 'só no RSYS', x.loja, x.maquininha, x.motivo, count(*), null
  from (select r.loja, r.maquininha,
               case when exists (select 1 from perto p where p.r_id = r.id) then 'tem parecida no extrato (contada acima)'
                    else 'nenhuma linha do extrato parecida' end as motivo
          from r) x
 group by x.loja, x.maquininha, x.motivo
order by 1 desc, 2, 3, 5 desc;
