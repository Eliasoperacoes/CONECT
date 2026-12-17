-- "SÓ NO EXTRATO": A PARCELA ESTÁ NO RSYS? Só lê.
--
-- Para cada "só no extrato" aberta, procura em TODAS as parcelas do RSYS
-- da loja (não só nas divergências): pela autorização, ou pelo mesmo
-- número de parcelas com valor a até R$ 1 e venda a até 10 dias. Diz o
-- motivo de não ter casado. Uma linha por motivo: quantas, o primeiro e o
-- último dia de pagamento, e até 4 exemplos — a autorização dos dois lados
-- vem primeiro, para não cortar.
with e as (
  select d.id, d.loja, d.maquininha,
         x->>'autorizacao' as aut, public.cartoes_autorizacao(x->>'autorizacao') as aut_n,
         (x->>'data_venda')::date as dv, (x->>'data_pagamento')::date as dp,
         (x->>'parcela')::int as pa, (x->>'parcelas')::int as pq,
         coalesce((x->>'valor_bruto')::numeric, (x->>'valor_liquido')::numeric) as v
    from public.cartoes_divergencias d, jsonb_array_elements(d.extrato) x
   where d.tipo = 'so_extrato' and d.fechada_em is null
), cand as (
  select e.id, e.pa, e.v, p.id as pid, p.autorizacao as r_aut, public.cartoes_autorizacao(p.autorizacao) as r_aut_n,
         p.data_venda as r_dv, p.vencimento, p.parcela as r_pa, p.parcelas as r_pq, p.valor_parcela as r_v,
         p.lancamento_caixa as lanc, p.maquininha_rsys,
         exists (select 1 from public.cartoes_pares x where x.parcela_id = p.id) as ja_casou,
         row_number() over (partition by e.id, e.pa, e.v
                            order by (public.cartoes_autorizacao(p.autorizacao) is not distinct from e.aut_n) desc,
                                     (p.parcela = e.pa) desc, abs(p.valor_parcela - e.v), abs(p.data_venda - e.dv), p.id) as n
    from e
    join public.cartoes_parcelas p
      on p.loja = e.loja
     and ((e.aut_n is not null and public.cartoes_autorizacao(p.autorizacao) = e.aut_n and abs(p.data_venda - e.dv) <= 60)
          or (p.parcelas = e.pq and abs(p.valor_parcela - e.v) <= 1 and abs(p.data_venda - e.dv) <= 10))
), motivo as (
  select e.loja, e.maquininha, e.dp,
         case
           when c.pid is null then 'não está no RSYS'
           when c.ja_casou then 'a parcela do RSYS já casou com outra linha'
           when e.aut_n is not distinct from c.r_aut_n and e.aut_n is not null then
             'mesma autorização no RSYS: ' ||
             case when c.r_pa <> e.pa then 'número da parcela diferente'
                  when c.r_pq <> e.pq then 'parcelas diferentes'
                  else 'maquininha do RSYS "' || coalesce(c.maquininha_rsys, '-') || '"' end
           when e.aut_n is not null and c.r_aut_n is not null then 'autorização diferente'
           else 'um lado sem autorização: pago a ' || abs(e.dp - c.vencimento) || ' dias do vencimento'
         end as motivo,
         'aut ' || coalesce(e.aut, '-') || ' × RSYS ' || coalesce(c.r_aut, '-')
           || ' · venda ' || to_char(e.dv, 'DD/MM/YY') || coalesce(' × ' || to_char(c.r_dv, 'DD/MM/YY'), '')
           || ' · ' || e.pa || '/' || e.pq || coalesce(' × ' || c.r_pa || '/' || c.r_pq, '')
           || ' · R$ ' || e.v || coalesce(' × ' || c.r_v, '')
           || ' · pago ' || coalesce(to_char(e.dp, 'DD/MM/YY'), '-') || coalesce(' × vence ' || to_char(c.vencimento, 'DD/MM/YY'), '')
           || coalesce(' · lanç ' || c.lanc, '') || coalesce(' · maq "' || c.maquininha_rsys || '"', '') as exemplo
    from e left join cand c on c.id = e.id and c.pa is not distinct from e.pa and c.v = e.v and c.n = 1
)
select loja, maquininha, motivo, count(*) as quantas,
       to_char(min(dp), 'DD/MM/YY') || ' a ' || to_char(max(dp), 'DD/MM/YY') as pagos_de,
       string_agg(exemplo, '  |  ' order by exemplo) filter (where k <= 4) as exemplos_ate_4
  from (select m.*, row_number() over (partition by loja, maquininha, motivo order by exemplo) as k from motivo m) z
 group by loja, maquininha, motivo
 order by loja, maquininha, quantas desc;
