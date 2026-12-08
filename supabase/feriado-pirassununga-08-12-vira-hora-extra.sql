-- ============================================================
-- 08/12/2026 EM PIRASSUNUNGA: AS 4H DO FERIADO VIRAM HORA EXTRA
--
-- Rodar DEPOIS que todos de Pirassununga bateram a saída do dia, e
-- antes das 3h de 09/12 (a apuração da madrugada).
--
-- É feriado: quem trabalhou faz hora extra, quem não veio não deve nada.
-- De manhã o dia ficou com 4h previstas (feriado-pirassununga-meio-
-- expediente-08-12.sql) só para a batida das 12h cair na SAÍDA — fechado,
-- o dia não tem horário de saída, a batida caía em "saída para almoço" e
-- as horas ficavam em zero. Com as batidas feitas, o dia volta a prever
-- ZERO: medido em 08/12, as 4h trabalhadas viram hora extra na fila do
-- líder, e quem não veio não tem falta.
--
-- Pode rodar mais de uma vez: na segunda, só reafirma o zero.
-- ============================================================

-- QUEM BATEU AS 12H ANTES DO CADASTRO DA MANHÃ: a batida caiu em "saída
-- para almoço". Com o dia em zero, ele não aparece em "Pontos
-- incompletos" e as horas ficariam em zero. Só quem tem exatamente a
-- entrada e essa batida: ela vira a SAÍDA, no mesmo horário. O banco
-- exige que troca de quadro de batida do QR seja correção, então ela sai
-- no espelho como corrigida, com o motivo escrito.
update public.registros_ponto r
   set tipo              = 'saida',
       metodo            = 'ajuste_rh',
       ajustado_por_nome = 'TI',
       justificativa     = 'Feriado de 08/12 em Pirassununga, loja até as 12h: a batida era a saída e caiu em "saída para almoço".'
  from public.colaboradores c
 where c.id = r.colaborador_id
   and c.loja = 'Pirassununga'
   and r.data = date '2026-12-08'
   and r.tipo = 'saida_almoco'
   and (select array_agg(o.tipo order by o.tipo)
          from public.registros_ponto o
         where o.colaborador_id = r.colaborador_id and o.data = r.data) = array['entrada', 'saida_almoco'];

update public.feriados
   set nome = 'Piracema',
       minutos_previstos = 0
 where data = date '2026-12-08'
   and loja = 'Pirassununga';

insert into public.auditoria (id, usuario_nome, acao, categoria, detalhes)
values ('aud-feriado-2026-12-08-Pirassununga-extra', 'TI', 'Feriado cadastrado', 'usuario',
        'Piracema em 2026-12-08 (Pirassununga) volta a 0h previstas depois das batidas: as horas trabalhadas no feriado viram hora extra.')
on conflict (id) do nothing;

-- ============================================================
-- CONFERÊNCIA
--   1ª linha: o feriado, com 0 minutos.
--   Depois, cada pessoa de Pirassununga que bateu hoje, com as batidas.
--   Toda linha tem de terminar em "saida". Quem ficou só com a entrada,
--   ou com batidas fora do comum, precisa de correção à mão.
-- ============================================================
select 'feriado' as parte,
       f.loja as quem,
       f.nome || ' · ' || f.minutos_previstos || ' min previstos' as detalhe
  from public.feriados f
 where f.data = date '2026-12-08'
   and f.loja = 'Pirassununga'

union all

select 'batidas de hoje',
       c.nome,
       string_agg(r.tipo || ' ' || r.hora_formatada, ' · ' order by r.horario)
  from public.registros_ponto r
  join public.colaboradores c on c.id = r.colaborador_id
 where r.data = date '2026-12-08'
   and c.loja = 'Pirassununga'
 group by c.nome

order by 1 desc, 2;
