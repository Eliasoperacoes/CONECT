-- ============================================================
-- CONECTA — A HORA DO FERIADO ENTROU NO SALDO? (só leitura)
--
-- O saldo total (tela e "Saldos de todos em Excel") soma só o que foi
-- APROVADO. Esta consulta mostra, para cada pessoa que bateu ponto num
-- feriado da loja dela (ou da rede) desde 08/12/2026, o que aconteceu com
-- aquele dia: se virou pedido, se o pedido está aprovado ou pendente, se
-- está em dobro, e o saldo total aprovado dela hoje.
--
-- situacao:
--   'no saldo, em dobro'   → entrou certo
--   'no saldo, simples'    → aprovado sem o dobro
--   'pendente'             → ainda na fila: só entra no saldo ao aprovar
--   'recusado'             → alguém recusou
--   'sem pedido'           → bateu, mas o dia não gerou pedido
-- Não altera nada.
-- ============================================================

with feriados_do_periodo as (
  select f.data, f.nome as feriado, f.loja, f.minutos_previstos
    from public.feriados f
   where f.data >= date '2026-12-08' and f.data <= current_date
),
quem_bateu as (
  select distinct r.colaborador_id, fp.data, fp.feriado
    from public.registros_ponto r
    join public.colaboradores c on c.id = r.colaborador_id
    join feriados_do_periodo fp on fp.data = r.data and (fp.loja is null or fp.loja = c.loja)
),
saldo_aprovado as (
  select a.colaborador_id,
         sum(case a.tipo when 'hora_extra' then a.minutos
                         when 'debito' then -a.minutos else 0 end) as minutos
    from public.ajustes_jornada a
   where a.estado = 'aprovado'
   group by a.colaborador_id
)
select
  c.nome,
  c.loja,
  to_char(q.data, 'DD/MM/YYYY') || ' ' || q.feriado as feriado,
  j.tipo,
  j.minutos_trabalhados as trabalhou_min,
  j.minutos_previstos as previsto_min,
  j.minutos as no_pedido_min,
  case
    when j.id is null then 'sem pedido'
    when j.estado = 'pendente' then 'pendente'
    when j.estado = 'recusado' then 'recusado'
    when j.tipo = 'hora_extra'
     and j.minutos = 2 * (j.minutos_trabalhados - j.minutos_previstos) then 'no saldo, em dobro'
    else 'no saldo, simples'
  end as situacao,
  coalesce(s.minutos, 0) as saldo_total_aprovado_min
from quem_bateu q
join public.colaboradores c on c.id = q.colaborador_id
left join public.ajustes_jornada j on j.colaborador_id = q.colaborador_id and j.data = q.data
left join saldo_aprovado s on s.colaborador_id = q.colaborador_id
order by situacao, c.loja, c.nome;
