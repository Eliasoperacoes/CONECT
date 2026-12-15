-- ============================================================
-- REABRIR AS DECISÕES DE 14/12/2026 COM A MEIA HORA A MAIS — ALTERA
--
-- Em 14/12 o sistema ainda media A, B, C, D e o horário próprio pela
-- saída antiga, e quem saiu no horário novo ganhou +30 de hora extra.
-- As pendentes a apuração refaz sozinha; as já APROVADAS não reabrem
-- (dia decidido não muda), e ficariam com a meia hora que agora é
-- horário normal. Pedido do Elias (15/12): corrigir também essas.
--
-- O que faz: devolve a pendente as decisões aprovadas de 14/12 — hora
-- extra ou débito — de quem está em A, B, C, D ou P (fora o estágio),
-- anotando quem tinha decidido e quanto. A apuração refaz a conta com
-- a regra de hoje: quem cabe na tolerância é zerado e sai da fila;
-- quem ainda passa volta ao líder com o valor certo.
--
-- RODE NESTA ORDEM: 1) as funções apurar-ponto e lembrar-pendencias
-- republicadas; 2) meia-hora-a-mais-no-horario-proprio.sql; 3) este;
-- 4) apuracao-rodar-agora.sql. Com a função antiga, a apuração devolveria
-- os +30 para a fila.
--
-- Pode rodar de novo: o que já está pendente não é tocado.
-- ============================================================

update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 15/12/2026: a saída passou a ser meia hora mais tarde desde 14/12. Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min, aprovado por '
                       || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
from public.colaboradores c
where c.id = a.colaborador_id
  and a.data = '2026-12-14'
  and a.estado = 'aprovado'
  and a.tipo in ('hora_extra', 'debito')
  and c.turno in ('A', 'B', 'C', 'D', 'P')
  and not (lower(c.setor) like '%está%'
        or lower(c.setor) like '%esta%'
        or lower(c.cargo) like '%estagi%');

-- Conferência: o que foi reaberto, com a pessoa em cada linha.
-- Depois do apuracao-rodar-agora.sql, rode de novo: "minutos" e "estado"
-- mostram a conta nova (aprovado com 0 = caiu na tolerância).
select a.data,
       c.nome,
       c.turno,
       c.loja,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       a.origem
from public.ajustes_jornada a
join public.colaboradores c on c.id = a.colaborador_id
where a.data = '2026-12-14'
  and a.observacao like '%Reaberto em 15/12/2026%'
order by c.nome;
