-- ============================================================
-- REABRIR O 14/12/2026 DE QUEM ESTÁ NA ESCALA — ALMOÇO AINDA DE 1H30 — ALTERA
--
-- A escala vale desde 14/12, e o horário da planilha tem o almoço de 1h36
-- (dia de 8h24). Mas o almoço de 1h36 só começou em 15/12: em 14/12 era
-- de 1h30, e o dia tinha 8h30. A apuração de 21/12 contou o 14/12 de quem
-- está na escala com 504 de previsto (540 na semana com sábado) — 6 min a
-- menos que o certo (Elias, 22/12/2026: "não respeitou as datas").
--
-- O que faz: devolve a pendente as decisões APROVADAS de 14/12 (hora
-- extra, débito e falta) de quem tinha, nesse dia, almoço de 1h36 na
-- escala, anotando quem tinha decidido e quanto. Só dias com previsto
-- (folga do rodízio não muda). A apuração refaz a conta com o almoço de
-- 1h30: na tolerância, zera e sai da fila; fora dela, volta ao líder com o
-- valor certo e esta anotação. As PENDENTES do 14/12 a apuração refaz
-- sozinha. As RECUSADAS ficam como estão.
--
-- RODE NESTA ORDEM: 1) as funções apurar-ponto e lembrar-pendencias
-- coladas de novo (já com o almoço de 1h30 em 14/12); 2) este;
-- 3) apuracao-rodar-agora.sql. Com a função antiga, a apuração gravaria
-- de novo o 504.
--
-- Rodar de novo não reabre nada: só reabre o que ainda não leva a anotação.
-- ============================================================

update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 22/12/2026: em 14/12 o almoço ainda era de 1h30 (dia de 8h30). Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min sobre ' || a.minutos_previstos
                       || ' previstos, aprovado por ' || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
where a.data = date '2026-12-14'
  and a.estado = 'aprovado'
  and a.tipo in ('hora_extra', 'debito', 'dia_incompleto')
  and a.minutos_previstos > 0
  and coalesce(a.observacao, '') not like '%Reaberto em 22/12/2026: em 14/12 o almoço ainda era de 1h30%'
  and exists (
    -- O período da escala que valia em 14/12, com almoço de 1h36
    select 1
      from public.escala_pessoas e
     where e.colaborador_id = a.colaborador_id
       and e.desde = (select max(e2.desde) from public.escala_pessoas e2
                       where e2.colaborador_id = a.colaborador_id and e2.desde <= date '2026-12-14')
       and not e.fora
       and e.intervalo_retorno::time - e.intervalo_saida::time = interval '96 minutes'
  );

-- ------------------------------------------------------------
-- CONFERÊNCIA: o 14/12 de quem está na escala, pessoa a pessoa.
-- Logo depois deste script: os reabertos aparecem "pendente" com o
-- previsto antigo (504 ou 540). Depois do apuracao-rodar-agora.sql (espere
-- ~30 s), rode SÓ este select de novo: o previsto passa a 510 (546 na
-- semana com sábado); "aprovado" com 0 = zerado pela tolerância.
-- ------------------------------------------------------------
select c.loja,
       c.nome,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       a.observacao like '%Reaberto em 22/12/2026: em 14/12%' as reaberto_agora
  from public.ajustes_jornada a
  join public.colaboradores c on c.id = a.colaborador_id
 where a.data = date '2026-12-14'
   and exists (select 1 from public.escala_pessoas e where e.colaborador_id = a.colaborador_id)
 order by c.loja, c.nome;
