-- ============================================================
-- CONECTA — O QUE FOI GRAVADO NOS DIAS DE UM CONTRATO ANTERIOR (23/12/2026)
--
-- ESTE ARQUIVO NÃO ALTERA NADA.
--
-- Em 23/12 o navegador do Elias tinha a cópia das fichas SEM os contratos de
-- antes (contrato-com-data.sql): Pontos incompletos pedia para "Completar
-- dia" nos dias em que Isaac e Vitor eram estagiários, contando 4 batidas.
-- O mesmo pode ter acontecido no navegador de um gerente. Aqui aparece tudo
-- o que foi gravado desde 22/12 nos dias em que valia um contrato anterior:
--   * batida lançada (o "Completar dia" grava em registros_ponto);
--   * lançamento de jornada criado ou decidido (ajustes_jornada).
-- Nome completo, loja e o contrato daquele dia em toda linha. Nenhuma linha:
-- nada a desfazer.
-- ============================================================

with contratos as (
  select c.id, c.nome, c.loja, a.ate::date as ate, a.turno, a.setor,
         coalesce(lag(a.ate::date) over (partition by c.id order by a.ate::date) + 1, date '2000-01-01') as desde
    from public.colaboradores c
    cross join lateral jsonb_to_recordset(c.contratos_anteriores) as a(ate text, turno text, setor text)
   where c.contratos_anteriores is not null
)
select k.nome,
       k.loja,
       'batida lançada'                                   as o_que,
       r.data,
       r.tipo || ' ' || r.hora_formatada                  as detalhe,
       r.metodo,
       r.ajustado_por_nome                                as quem,
       to_char(r.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as quando,
       k.setor || ' turno ' || coalesce(k.turno, '?') || ' até ' || to_char(k.ate, 'DD/MM') as contrato_do_dia
  from contratos k
  join public.registros_ponto r on r.colaborador_id = k.id and r.data between k.desde and k.ate
 where r.criado_em >= timestamptz '2026-12-22 00:00 America/Sao_Paulo'
union all
select k.nome,
       k.loja,
       'lançamento de jornada',
       a.data,
       a.tipo || ' ' || a.estado || ' ' || a.minutos || ' min (previsto ' || a.minutos_previstos || ')',
       null,
       a.aprovador_nome,
       to_char(greatest(a.criado_em, coalesce(a.decidido_em, a.criado_em)) at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'),
       k.setor || ' turno ' || coalesce(k.turno, '?') || ' até ' || to_char(k.ate, 'DD/MM')
  from contratos k
  join public.ajustes_jornada a on a.colaborador_id = k.id and a.data between k.desde and k.ate
 where a.criado_em >= timestamptz '2026-12-22 00:00 America/Sao_Paulo'
    or a.decidido_em >= timestamptz '2026-12-22 00:00 America/Sao_Paulo'
 order by 1, 4, 3;
