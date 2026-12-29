-- ============================================================
-- REABRIR O 24/12/2026 DE QUEM NÃO FAZ RODÍZIO — DE VOLTA AO DIA INTEIRO — ALTERA
--
-- Em 28/12 o 24/12 passou a prever 4h para todos (reabrir-24-12-meio-
-- periodo.sql). Estava errado: a planilha da escala diz que o dia vale
-- 8h24 para quem não faz rodízio, mesmo com a loja abrindo de 8h às 12h —
-- quem trabalha fica devendo 4h24 e quem folga fica devendo 8h24 ("trabalha
-- 24 ou 31 e folga no outro: -12h48 no banco"). Quem faz rodízio é
-- abonado por acordo interno. O Elias confirmou (29/12/2026).
--
-- O que faz: devolve a pendente as decisões APROVADAS de 24/12 de quem NÃO
-- fazia rodízio naquele dia (inclui quem está fora da escala) e que foram
-- contadas com 4h ou menos previstas, anotando quem tinha decidido e
-- quanto. A apuração refaz com o dia inteiro. As PENDENTES ela refaz
-- sozinha. Quem faz rodízio não é tocado: o 24/12 dele já era de 4h, com
-- o resto da semana abonado.
--
-- RODE NESTA ORDEM: 1) as funções apurar-ponto e lembrar-pendencias
-- coladas de novo (sem a véspera de 4h); 2) este; 3) apuracao-rodar-
-- agora.sql. Com a função de 28/12, a apuração gravaria 4h de novo.
--
-- Rodar de novo não reabre nada: só reabre o que ainda não leva a anotação.
-- ============================================================

with periodo as (
  -- O período da escala que valia em 24/12, de cada pessoa
  select distinct on (p.colaborador_id)
         p.colaborador_id, p.faz_rodizio, p.fora
  from public.escala_pessoas p
  where p.desde <= '2026-12-24'
  order by p.colaborador_id, p.desde desc
)
update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 29/12/2026: sem rodízio, o 24/12 vale o dia inteiro. Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min sobre ' || a.minutos_previstos
                       || ' previstos, aprovado por ' || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
where a.data = date '2026-12-24'
  and a.estado = 'aprovado'
  and a.minutos_previstos <= 240
  and not exists (
    select 1 from periodo pe
    where pe.colaborador_id = a.colaborador_id and pe.faz_rodizio and not pe.fora
  )
  and coalesce(a.observacao, '') not like '%Reaberto em 29/12/2026: sem rodízio%';

-- ------------------------------------------------------------
-- CONFERÊNCIA: o 24/12 de todos com lançamento, pessoa a pessoa.
-- Logo depois deste script: os reabertos aparecem "pendente" com 240
-- previstos. Depois do apuracao-rodar-agora.sql (espere ~1 min), rode SÓ
-- este select de novo: quem não faz rodízio volta ao dia inteiro (504 na
-- maioria; estagiário, o dia dele); quem faz rodízio segue com 240.
-- ------------------------------------------------------------
with periodo as (
  select distinct on (p.colaborador_id)
         p.colaborador_id, p.faz_rodizio, p.fora
  from public.escala_pessoas p
  where p.desde <= '2026-12-24'
  order by p.colaborador_id, p.desde desc
)
select c.nome,
       c.loja,
       case when pe.colaborador_id is null or pe.fora then 'fora da escala'
            when pe.faz_rodizio then 'rodízio'
            else 'sem rodízio' end as escala,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       coalesce(a.observacao, '') like '%Reaberto em 29/12/2026: sem rodízio%' as reaberto_agora
  from public.ajustes_jornada a
  join public.colaboradores c on c.id = a.colaborador_id
  left join periodo pe on pe.colaborador_id = a.colaborador_id
 where a.data = date '2026-12-24'
 order by 3, c.loja, c.nome;
