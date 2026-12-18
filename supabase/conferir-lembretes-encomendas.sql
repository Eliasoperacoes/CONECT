-- ============================================================
-- OS LEMBRETES DAS ENCOMENDAS ESTÃO CHEGANDO AO CELULAR? (18/12/2026)
--
-- Só leitura. A suspeita, lida no código: os lembretes de hora em hora
-- das encomendas (lembretesEncomendas.ts) vão à enviar-aviso como aviso
-- de CONVERSA, e a entrega agendada da enviar-aviso só aceita SEÇÃO ou
-- PUBLICAÇÃO. Se for isso, cada rodada responde com "lembretes" maior
-- que zero e "entregues" zero.
--
-- As respostas das chamadas agendadas ficam algumas horas em
-- net._http_response; só contagens, nenhum nome.
-- ============================================================

select created                                   as quando,
       status_code                               as status,
       (content::jsonb ->> 'encomendas')::int    as encomendas_abertas,
       (content::jsonb ->> 'lembretes')::int     as lembretes_planejados,
       (content::jsonb ->> 'entregues')::int     as avisos_entregues,
       -- Só nas rodadas depois da correção de 18/12 (antes, a resposta não dizia)
       (content::jsonb ->> 'recusados')::int     as avisos_recusados
  from net._http_response
 where content like '{%"encomendas":%'
   and content not like '%"simulacao"%'
 order by created desc
 limit 30;
