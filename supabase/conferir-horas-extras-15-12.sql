-- ============================================================
-- CONECTA — DE ONDE VIERAM AS HORAS EXTRAS DE 15/12/2026?
--
-- ESTE ARQUIVO NÃO ALTERA NADA. Uma linha por pessoa.
--
-- O 15/12 saiu com 504 previstos para A, B, C e D (conferido pelo
-- conferir-15-12-com-8h24.sql), mas 26 deles ficaram com hora extra
-- pendente, de +8 a +87. A diferença para 14/12 é de só 6 minutos (510
-- para 504), então o almoço novo não explica isso sozinho.
--
-- Esta consulta põe as batidas de cada um ao lado do horário do turno em
-- 15/12 (entrada igual; saída meia hora depois; almoço de 1h36 = 96 min)
-- e separa os minutos a mais em três partes:
--   chegou_antes  — minutos antes da entrada do turno
--   almoco_menor  — minutos a menos que os 96 do almoço
--   saiu_depois   — minutos depois da saída do turno
-- Negativo = o contrário (chegou depois, almoçou mais, saiu antes).
-- ============================================================

with turno (turno, entrada, saida) as (
  values ('A', time '07:30', time '17:30'),
         ('B', time '08:30', time '18:30'),
         ('C', time '08:00', time '18:00'),
         ('D', time '08:30', time '18:30')
),
batidas as (
  select p.colaborador_id,
         max((p.horario at time zone 'America/Sao_Paulo')::time) filter (where p.tipo = 'entrada')        as entrada,
         max((p.horario at time zone 'America/Sao_Paulo')::time) filter (where p.tipo = 'saida_almoco')   as saiu_almoco,
         max((p.horario at time zone 'America/Sao_Paulo')::time) filter (where p.tipo = 'retorno_almoco') as voltou_almoco,
         max((p.horario at time zone 'America/Sao_Paulo')::time) filter (where p.tipo = 'saida')          as saida,
         string_agg(distinct p.metodo, ', ') as metodos
  from public.registros_ponto p
  where p.data = '2026-12-15'
  group by p.colaborador_id
)
select c.nome,
       c.turno,
       c.loja,
       a.minutos                                   as hora_extra,
       to_char(b.entrada, 'HH24:MI')               as entrada,
       to_char(b.saiu_almoco, 'HH24:MI')           as saiu_almoco,
       to_char(b.voltou_almoco, 'HH24:MI')         as voltou_almoco,
       to_char(b.saida, 'HH24:MI')                 as saida,
       (extract(epoch from (t.entrada - b.entrada)) / 60)::int                     as chegou_antes,
       (96 - extract(epoch from (b.voltou_almoco - b.saiu_almoco)) / 60)::int      as almoco_menor,
       (extract(epoch from (b.saida - t.saida)) / 60)::int                         as saiu_depois,
       b.metodos
from public.ajustes_jornada a
join public.colaboradores c on c.id = a.colaborador_id
join turno t on t.turno = c.turno
left join batidas b on b.colaborador_id = c.id
where a.data = '2026-12-15'
  and a.tipo = 'hora_extra'
  and a.estado = 'pendente'
order by c.turno, a.minutos desc, c.nome;
