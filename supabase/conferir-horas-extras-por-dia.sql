-- ============================================================
-- CONECTA — AS HORAS EXTRAS DE CADA DIA, PELO PREVISTO GRAVADO (22/12/2026)
--
-- ESTE ARQUIVO NÃO ALTERA NADA.
--
-- O Elias viu horas extras contadas com o horário errado para a data:
-- até 30/11 o dia útil era de 8h10 (490), de 01 a 13/12 de 8h00 (480), em
-- 14/12 de 8h30 (510) e desde 15/12 de 8h24 (504) ou o da escala.
--
-- Uma linha por dia × previsto × estado. "previsto_do_turno" é o número que
-- o turno A–D tinha naquele dia útil: um dia antes de 14/12 com outro
-- previsto (504, por exemplo) teve a hora extra contada pelo horário novo.
-- Sábado (4h) e horário próprio têm números próprios — comparar com cuidado.
-- ============================================================

select a.data,
       to_char(a.data, 'Dy')                       as dia_semana,
       case when extract(dow from a.data) = 6 then null
            when a.data <= date '2026-11-30' then 490
            when a.data <= date '2026-12-13' then 480
            when a.data =  date '2026-12-14' then 510
            else 504 end                           as previsto_do_turno,
       a.minutos_previstos                         as previsto_gravado,
       a.estado,
       count(*)                                    as pessoas,
       sum(a.minutos)                              as minutos_de_extra,
       to_char(min(a.criado_em) at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as primeiro_criado,
       to_char(max(a.decidido_em) at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as ultima_decisao
  from public.ajustes_jornada a
 where a.tipo = 'hora_extra'
   and a.data >= date '2026-11-24'
 group by a.data, a.minutos_previstos, a.estado
 order by a.data, a.minutos_previstos, a.estado;
