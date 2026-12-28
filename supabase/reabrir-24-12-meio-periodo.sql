-- ============================================================
-- REABRIR O 24/12/2026 APROVADO COM O DIA INTEIRO PREVISTO — ALTERA
--
-- Em 24/12 a rede abriu de 8h às 12h. A apuração previu o dia inteiro
-- (8h24) para quem não faz rodízio, e a folga desses dias descontou 8h24.
-- O Elias corrigiu (28/12/2026): o meio período prevê 4h para todos, a
-- folga desconta só as 4h do dia e o estagiário também tem 4h. A hora
-- extra da véspera conta simples (véspera não é feriado).
--
-- O que faz: devolve a pendente as decisões APROVADAS de 24/12 que foram
-- contadas com mais de 4h previstas, anotando quem tinha decidido e
-- quanto. A apuração refaz a conta com 4h: quem veio de 8h às 12h fica
-- zerado e sai da fila; a folga volta ao líder com 4h; fora da tolerância,
-- volta com o valor certo e esta anotação. As PENDENTES de 24/12 a
-- apuração refaz sozinha. As RECUSADAS ficam como estão.
--
-- RODE NESTA ORDEM: 1) as funções apurar-ponto e lembrar-pendencias
-- coladas de novo (já com o meio período de 4h); 2) este;
-- 3) apuracao-rodar-agora.sql. Com a função antiga, a apuração gravaria
-- de novo o dia inteiro.
--
-- Rodar de novo não reabre nada: só reabre o que ainda não leva a anotação.
-- ============================================================

update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 28/12/2026: o 24/12 foi de 8h às 12h e prevê 4h. Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min sobre ' || a.minutos_previstos
                       || ' previstos, aprovado por ' || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
where a.data = date '2026-12-24'
  and a.estado = 'aprovado'
  and a.minutos_previstos > 240
  and coalesce(a.observacao, '') not like '%Reaberto em 28/12/2026: o 24/12%';

-- ------------------------------------------------------------
-- CONFERÊNCIA: o 24/12 de todos com lançamento, pessoa a pessoa.
-- Logo depois deste script: os reabertos aparecem "pendente" com o
-- previsto antigo. Depois do apuracao-rodar-agora.sql (espere ~30 s),
-- rode SÓ este select de novo: ninguém mais com previsto acima de 240;
-- "aprovado" com 0 = zerado pela tolerância.
-- ------------------------------------------------------------
select c.loja,
       c.nome,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       coalesce(a.observacao, '') like '%Reaberto em 28/12/2026: o 24/12%' as reaberto_agora
  from public.ajustes_jornada a
  join public.colaboradores c on c.id = a.colaborador_id
 where a.data = date '2026-12-24'
 order by a.minutos_previstos > 240 desc, c.loja, c.nome;
