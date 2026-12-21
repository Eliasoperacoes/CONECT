-- ============================================================
-- REABRIR AS DECISÕES DESDE 14/12/2026 PELA ESCALA NOVA — ALTERA
--
-- A escala nova (5x2 e rodízio de sábado) vale desde 14/12 (Elias,
-- 21/12/2026), mas até a publicação de 21/12 o sistema mediu esses dias
-- pelo turno da ficha: a folga do rodízio virou falta, o dia de 9h da
-- semana com sábado virou hora extra, o horário da escala virou débito.
-- As pendentes a apuração refaz sozinha; as já DECIDIDAS não reabrem
-- (dia decidido não muda) e ficariam com a conta velha.
--
-- O que faz: devolve a pendente as decisões APROVADAS (hora extra,
-- débito e falta) de 14/12 até ontem de quem está na escala importada,
-- anotando quem tinha decidido e quanto. A apuração refaz a conta pela
-- escala: na tolerância ou na folga da escala, zera e sai da fila; fora
-- dela, volta ao líder com o valor certo e esta anotação. As RECUSADAS
-- ficam como estão: a recusa é decisão de quem decide, e não soma nada.
--
-- RODE NESTA ORDEM: 1) escala-importada.sql e o SQL da importação;
-- 2) as funções apurar-ponto e lembrar-pendencias republicadas; 3) o
-- aplicativo publicado; 4) este; 5) apuracao-rodar-agora.sql.
--
-- JÁ RODADO em 21/12/2026 (82 reabertos; apuração às 12:56). Rodar de
-- novo DEPOIS da apuração reabria também o que a própria apuração acabara
-- de zerar (aconteceu: 151 voltaram à fila). Por isso só reabre o que foi
-- decidido ANTES dessa apuração e ainda não leva a anotação; rodado de
-- novo agora, não toca nada.
-- ============================================================

update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 21/12/2026: a escala nova (5x2 e rodízio de sábado) vale desde 14/12. Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min, aprovado por '
                       || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
from public.escala_pessoas e
where e.colaborador_id = a.colaborador_id
  and a.data >= '2026-12-14'
  and a.data < (now() at time zone 'America/Sao_Paulo')::date
  and a.estado = 'aprovado'
  and a.tipo in ('hora_extra', 'debito', 'dia_incompleto')
  and a.decidido_em < '2026-12-21 15:56:00+00'
  and coalesce(a.observacao, '') not like '%Reaberto em 21/12/2026: a escala nova%';

-- ------------------------------------------------------------
-- CONFERÊNCIA: o que foi reaberto, por loja e dia.
-- Depois do apuracao-rodar-agora.sql (espere ~30 s), rode de novo: as
-- colunas mostram a conta nova — "zerados" saíram da fila (tolerância ou
-- folga da escala); "na_fila" voltaram ao líder com o valor certo.
-- ------------------------------------------------------------
select c.loja,
       a.data,
       count(*)                                                    as reabertos,
       count(*) filter (where a.estado = 'pendente')               as na_fila,
       count(*) filter (where a.estado = 'aprovado' and a.minutos = 0) as zerados,
       count(*) filter (where a.estado = 'aprovado' and a.minutos > 0) as aprovados_com_valor
from public.ajustes_jornada a
join public.colaboradores c on c.id = a.colaborador_id
where a.observacao like '%Reaberto em 21/12/2026: a escala nova%'
group by c.loja, a.data
order by c.loja, a.data;

-- ------------------------------------------------------------
-- O DETALHE, pessoa a pessoa (selecione só isto e rode):
-- ------------------------------------------------------------
-- select a.data, c.nome, c.loja, a.tipo, a.minutos, a.minutos_trabalhados,
--        a.minutos_previstos, a.estado, a.origem
--   from public.ajustes_jornada a
--   join public.colaboradores c on c.id = a.colaborador_id
--  where a.observacao like '%Reaberto em 21/12/2026: a escala nova%'
--  order by c.loja, c.nome, a.data;
