-- ============================================================
-- CONECTA — SALDO DE HORAS DE TODOS (só leitura)
--
-- Nome completo, filial e o saldo TOTAL do banco de horas: a mesma conta
-- da tela (obterSaldoAcumulado) — só o APROVADO; hora extra soma, débito
-- subtrai, dia incompleto vale zero. Colaboradores ativos.
--
-- A tela tem o mesmo relatório pronto: Ponto → Espelhos de ponto →
-- "Saldos de todos em Excel". Esta consulta é para quando a tela não
-- estiver à mão. Resultado longo: Export → Download CSV. Não altera nada.
-- ============================================================

select
  c.nome as "Nome completo",
  c.loja as "Filial",
  case
    when coalesce(s.minutos, 0) = 0 then '0h00'
    else (case when s.minutos > 0 then '+' else '-' end)
         || (abs(s.minutos) / 60)::text || 'h'
         || lpad((abs(s.minutos) % 60)::text, 2, '0')
  end as "Saldo de horas (total)"
from public.colaboradores c
left join (
  select a.colaborador_id,
         sum(case a.tipo when 'hora_extra' then a.minutos
                         when 'debito' then -a.minutos
                         else 0 end) as minutos
    from public.ajustes_jornada a
   where a.estado = 'aprovado'
   group by a.colaborador_id
) s on s.colaborador_id = c.id
where c.ativo
order by c.loja, c.nome;
