-- ============================================================
-- CONFERIR: CARLOS DANIEL OLIVEIRA SANTOS EM 08/12/2026 (09/12/2026)
--
-- A ficha dizia Pirassununga, mas ele é de Porto Ferreira, onde 08/12 foi
-- dia normal. O Elias trocou a loja na ficha. Se a troca veio DEPOIS da
-- apuração rodada às 09:25 de 09/12, a apuração tratou o dia como feriado
-- e gravou ~10h de hora extra — que precisa sair.
--
-- Mostra a loja da ficha, as batidas de 08/12 (com a loja onde cada uma
-- foi batida) e o que a apuração gravou para o dia. Toda linha diz de
-- quem é. Só leitura. Não mexe em nada.
-- ============================================================
select c.nome,
       c.loja as loja_da_ficha,
       coalesce((select string_agg(r.tipo || ' ' || r.hora_formatada || ' (' || r.loja || ')', ' · ' order by r.horario)
                   from public.registros_ponto r
                  where r.colaborador_id = c.id and r.data = date '2026-12-08'), '(nenhuma)') as batidas_de_08_12,
       coalesce((select j.tipo || ' · ' || j.minutos || ' min · ' || j.estado || ' · criado ' ||
                        to_char(j.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
                   from public.ajustes_jornada j
                  where j.colaborador_id = c.id and j.data = date '2026-12-08'), '(nada)') as o_que_a_apuracao_gravou
  from public.colaboradores c
 where c.nome = 'Carlos Daniel Oliveira Santos';
