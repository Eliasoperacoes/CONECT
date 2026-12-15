-- ============================================================
-- REABRIR DE NOVO O 14/12: O QUE FOI DECIDIDO COM A CONTA ANTIGA — ALTERA
--
-- O reabrir-14-12-com-a-meia-hora.sql devolveu a pendente as aprovações
-- de 14/12. Entre ele e a apuração (15/12, 15:41 UTC), a fila foi
-- aprovada ainda com o previsto antigo (480 em vez de 510), e o dia
-- aprovado a apuração não refaz. Também duas correções de batida
-- gravaram o previsto antigo. Ficaram 7 dias com a meia hora contada
-- como hora extra.
--
-- O que faz: devolve a pendente as horas extras e débitos de 14/12
-- decididos por alguém (não pela tolerância automática) ANTES daquela
-- apuração, de quem está em A, B, C, D ou P (fora o estágio), anotando
-- quem decidiu, quando e quanto. Depois rode apuracao-rodar-agora.sql:
-- quem cabe na tolerância é zerado; quem passa volta ao líder com o
-- valor certo.
--
-- Pode rodar de novo: o que for decidido depois da apuração das 15:41
-- já tem a conta nova e não é tocado.
-- ============================================================

with reabertos as (
  update public.ajustes_jornada a
  set estado         = 'pendente',
      origem         = 'pendencia',
      observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                         'Reaberto em 15/12/2026 (2ª vez): decidido com o previsto antigo. Antes: '
                         || a.tipo || ' de ' || a.minutos || ' min sobre ' || a.minutos_previstos
                         || ' previstos, ' || coalesce(a.origem, 'pendencia')
                         || ', por ' || coalesce(a.aprovador_nome, 'ninguém')
                         || ' em ' || to_char(a.decidido_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || '.'),
      aprovador_id   = null,
      aprovador_nome = null,
      decidido_em    = null
  from public.colaboradores c
  where c.id = a.colaborador_id
    and a.data = '2026-12-14'
    and a.estado = 'aprovado'
    and a.tipo in ('hora_extra', 'debito')
    and coalesce(a.origem, 'pendencia') <> 'tolerancia_automatica'
    and a.decidido_em < '2026-12-15 15:41:53+00'
    and c.turno in ('A', 'B', 'C', 'D', 'P')
    and not (lower(c.setor) like '%está%'
          or lower(c.setor) like '%esta%'
          or lower(c.cargo) like '%estagi%')
  returning a.colaborador_id, a.observacao
)
-- Conferência: quem foi reaberto agora, com a pessoa em cada linha.
-- Rodou de novo e veio vazio = já tinha sido reaberto.
select c.nome,
       c.turno,
       c.loja,
       r.observacao
from reabertos r
join public.colaboradores c on c.id = r.colaborador_id
order by c.nome;
