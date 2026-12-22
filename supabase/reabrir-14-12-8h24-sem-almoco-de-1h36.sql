-- ============================================================
-- REABRIR O 14/12/2026 DE QUEM TEM 8H24 NA ESCALA SEM O ALMOÇO DE 1H36 — ALTERA
--
-- Segunda parte de reabrir-14-12-almoco-de-1h30-na-escala.sql. Em 14/12 a
-- rede inteira fez 8h30, "normal como o resto da rede" (Elias, 22/12/2026,
-- sobre Descalvado e Palmeiras; Almir de Oliveira Machado e Leigislaine
-- Alves Barbosa também). Quem tem 8h24 na escala com almoço de outro
-- tamanho — entrada 08:36, saída 17:54, volta do almoço 13:06 — ficou
-- com 504 de previsto em 14/12, e a primeira correção não o pegou.
--
-- O que faz: devolve a pendente as decisões APROVADAS de 14/12 (hora
-- extra, débito e falta) de quem tinha, nesse dia, 8h24 na escala sem o
-- almoço de 1h36, anotando quem tinha decidido e quanto. Só dias com
-- previsto. A apuração refaz com 510. As PENDENTES a apuração refaz
-- sozinha; as RECUSADAS ficam.
--
-- RODE NESTA ORDEM: 1) as funções apurar-ponto e lembrar-pendencias
-- coladas de novo; 2) este; 3) apuracao-rodar-agora.sql, logo em seguida.
--
-- Rodar de novo não reabre nada: só reabre o que ainda não leva a anotação.
-- ============================================================

update public.ajustes_jornada a
set estado         = 'pendente',
    observacao     = concat_ws(' | ', nullif(a.observacao, ''),
                       'Reaberto em 22/12/2026: em 14/12 a rede fez 8h30, e a escala contou 8h24. Antes: '
                       || a.tipo || ' de ' || a.minutos || ' min sobre ' || a.minutos_previstos
                       || ' previstos, aprovado por ' || coalesce(a.aprovador_nome, 'ninguém') || '.'),
    aprovador_id   = null,
    aprovador_nome = null,
    decidido_em    = null
where a.data = date '2026-12-14'
  and a.estado = 'aprovado'
  and a.tipo in ('hora_extra', 'debito', 'dia_incompleto')
  and a.minutos_previstos > 0
  and coalesce(a.observacao, '') not like '%Reaberto em 22/12/2026: em 14/12 a rede fez 8h30%'
  and exists (
    -- O período da escala que valia em 14/12: 8h24, sem o almoço de 1h36
    select 1
      from public.escala_pessoas e
     where e.colaborador_id = a.colaborador_id
       and e.desde = (select max(e2.desde) from public.escala_pessoas e2
                       where e2.colaborador_id = a.colaborador_id and e2.desde <= date '2026-12-14')
       and not e.fora
       and coalesce(e.intervalo_retorno::time - e.intervalo_saida::time, interval '0') <> interval '96 minutes'
       and (e.saida::time - e.entrada::time)
           - coalesce(e.intervalo_retorno::time - e.intervalo_saida::time, interval '0') = interval '504 minutes'
  );

-- ------------------------------------------------------------
-- CONFERÊNCIA: o 14/12 de quem está na escala, pessoa a pessoa.
-- Logo depois deste script, os reabertos aparecem "pendente" com 504.
-- Depois do apuracao-rodar-agora.sql (espere ~30 s), rode SÓ este select
-- de novo: ninguém da escala deve ficar com 504 em 14/12 (Evelyn Thamiris
-- Somera Correa fica com 474, o horário próprio dela).
-- ------------------------------------------------------------
select c.loja,
       c.nome,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       a.observacao like '%Reaberto em 22/12/2026: em 14/12 a rede fez 8h30%' as reaberto_agora
  from public.ajustes_jornada a
  join public.colaboradores c on c.id = a.colaborador_id
 where a.data = date '2026-12-14'
   and exists (select 1 from public.escala_pessoas e where e.colaborador_id = a.colaborador_id)
 order by c.loja, c.nome;
