-- ============================================================
-- CONECTA — AS FALTAS PENDENTES E O PREVISTO DE CADA UMA (22/12/2026)
--
-- ESTE ARQUIVO NÃO ALTERA NADA.
--
-- A falta (dia_incompleto sem batida) guarda o previsto do dia: é o débito
-- que ela vira se o líder confirmar. Até 22/12 ela guardava o de quando foi
-- levantada e não mudava mais — Almir de Oliveira Machado ficou com 530 e
-- Ismael Garcia de Jesus com 480 no 14/12, onde a escala prevê 510. Desde
-- então a apuração põe em dia a falta PENDENTE.
--
-- Uma linha por falta pendente dos últimos 35 dias (a janela da apuração),
-- com loja, nome completo, dia e o horário da escala da pessoa, se ela
-- estiver na escala. Depois do apuracao-rodar-agora.sql, quem está na
-- escala deve ter 510 em 14/12 e 504 depois (0 na folga do rodízio).
-- ============================================================

select c.loja,
       c.nome,
       a.data,
       to_char(a.data, 'Dy')                      as dia_semana,
       a.minutos,
       a.minutos_previstos,
       case when e.colaborador_id is null then 'fora da escala (turno ' || coalesce(c.turno, '?') || ')'
            else 'escala ' || e.entrada || '–' || e.saida
                 || coalesce(' · almoço ' || e.intervalo_saida || '–' || e.intervalo_retorno, '')
       end                                        as horario,
       to_char(a.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as levantada_em
  from public.ajustes_jornada a
  join public.colaboradores c on c.id = a.colaborador_id
  left join lateral (
    select ep.*
      from public.escala_pessoas ep
     where ep.colaborador_id = a.colaborador_id
       and ep.desde <= a.data
       and not ep.fora
     order by ep.desde desc
     limit 1
  ) e on true
 where a.tipo = 'dia_incompleto'
   and a.estado = 'pendente'
   and a.minutos_trabalhados = 0
   and a.data >= (now() at time zone 'America/Sao_Paulo')::date - 35
 order by c.loja, c.nome, a.data;
