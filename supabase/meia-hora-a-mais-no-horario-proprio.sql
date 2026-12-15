-- ============================================================
-- A MEIA HORA A MAIS NO HORÁRIO PRÓPRIO (Elias, 15/12/2026) — ALTERA
--
-- Desde 14/12/2026 a carga diária ganhou 30 minutos, no fim do dia. Para
-- A, B, C e D isso está no código (MEIA_HORA_A_MAIS, tipos.ts). O horário
-- próprio (turno P) é dado de cada ficha, e muda aqui.
--
-- Quem: turno P, ativo, com horário próprio, e que NÃO é estágio (o
-- mesmo critério do gatilho que protege a ficha). O estágio não ganhou a
-- meia hora.
--
-- Como: a saída vai 30 minutos depois, valendo desde 14/12; o horário de
-- antes fica guardado até 13/12 — o mesmo que a ficha faz ao trocar o
-- horário com data (`trocarHorarioProprio`). Os dias até 13/12 continuam
-- contados com a saída antiga.
--
-- Pode rodar de novo: quem já tem horário valendo desde 14/12 ou depois
-- não muda.
-- ============================================================

update public.colaboradores c
set horario_proprio = c.horario_proprio || jsonb_build_object(
      'saida', to_char((c.horario_proprio ->> 'saida')::time + interval '30 minutes', 'HH24:MI'),
      'desde', '2026-12-14',
      'anteriores',
        coalesce(
          (select jsonb_agg(a)
             from jsonb_array_elements(coalesce(c.horario_proprio -> 'anteriores', '[]'::jsonb)) a
            where a ->> 'ate' < '2026-12-14'),
          '[]'::jsonb
        ) || jsonb_build_array(jsonb_build_object(
          'entrada',           c.horario_proprio ->> 'entrada',
          'saida',             c.horario_proprio ->> 'saida',
          'intervalo_saida',   c.horario_proprio -> 'intervalo_saida',
          'intervalo_retorno', c.horario_proprio -> 'intervalo_retorno',
          'ate',               '2026-12-13'
        ))
    )
where c.turno = 'P'
  and c.ativo
  and c.horario_proprio is not null
  and coalesce(c.horario_proprio ->> 'desde', '') < '2026-12-14'
  and not (lower(c.setor) like '%está%'
        or lower(c.setor) like '%esta%'
        or lower(c.cargo) like '%estagi%');

-- Conferência: cada pessoa do turno P, com a saída de antes e a de agora.
-- "carga_propria" preenchida vence o horário: o previsto dela não muda.
select c.nome,
       c.loja,
       c.setor,
       c.cargo,
       (select a ->> 'saida'
          from jsonb_array_elements(coalesce(c.horario_proprio -> 'anteriores', '[]'::jsonb)) a
         where a ->> 'ate' = '2026-12-13') as saida_ate_13_12,
       c.horario_proprio ->> 'saida'          as saida_desde_14_12,
       c.horario_proprio ->> 'desde'          as vale_desde,
       c.carga_horaria_diaria_minutos         as carga_propria,
       case
         when lower(c.setor) like '%está%' or lower(c.setor) like '%esta%' or lower(c.cargo) like '%estagi%'
           then 'não muda: estágio'
         when c.horario_proprio ->> 'desde' = '2026-12-14'
           then 'ganhou a meia hora'
         else 'não mudou: conferir'
       end as situacao
from public.colaboradores c
where c.turno = 'P'
  and c.ativo
order by situacao, c.nome;
