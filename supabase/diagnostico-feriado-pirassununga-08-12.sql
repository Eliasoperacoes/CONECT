-- ============================================================
-- DIAGNÓSTICO: O FERIADO DE 08/12/2026 EM PIRASSUNUNGA (09/12/2026)
--
-- O dia ficou com 4h previstas para a batida das 12h cair na saída, e
-- devia voltar a 0h depois das batidas, antes da apuração das 3h
-- (feriado-pirassununga-08-12-vira-hora-extra.sql). Esta consulta mostra
-- como as coisas estão agora:
--   1. o feriado — 240 ou 0 minutos previstos;
--   2. cada pessoa de Pirassununga: as batidas de 08/12 e o que a
--      apuração gravou para o dia (hora extra, falta na fila, nada).
-- Toda linha diz de quem é. Só leitura. Não mexe em nada.
-- ============================================================
select '1 feriado' as parte,
       f.loja as quem,
       f.nome || ' · ' || f.minutos_previstos || ' min previstos' as batidas,
       null::text as o_que_a_apuracao_gravou
  from public.feriados f
 where f.data = date '2026-12-08'
   and f.loja = 'Pirassununga'

union all

select '2 pessoa',
       c.nome,
       coalesce((select string_agg(r.tipo || ' ' || r.hora_formatada, ' · ' order by r.horario)
                   from public.registros_ponto r
                  where r.colaborador_id = c.id and r.data = date '2026-12-08'), '(nenhuma)'),
       coalesce((select j.tipo || ' · ' || j.minutos || ' min · ' || j.estado || ' · ' || j.origem
                   from public.ajustes_jornada j
                  where j.colaborador_id = c.id and j.data = date '2026-12-08'), '(nada)')
  from public.colaboradores c
 where c.loja = 'Pirassununga'
   and c.ativo

order by 1, 2;
