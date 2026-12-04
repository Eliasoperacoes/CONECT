-- ============================================================
-- DIAGNÓSTICO: OS SÁBADOS DO ISAAC QUE NÃO DESCONTARAM (04/12/2026)
--
-- No espelho, os sábados 14/11 e 21/11 dizem "FALTA" e fecham com o
-- saldo 0h00. Pela regra (`apuracaoDoDia.ts`), a falta desconta o
-- previsto inteiro ATÉ alguém decidir. Saldo zero na falta só acontece
-- quando o dia foi ABONADO na fila ("Abonar dia" grava tipo hora_extra,
-- 0 minutos, aprovado, com o nome de quem abonou).
--
-- Esta consulta mostra, para cada sábado do Isaac desde 01/10, o que o
-- banco tem: quem decidiu, quando e com que observação. E o registro da
-- auditoria de cada decisão. Toda linha diz de quem é.
--
-- Só leitura. Não mexe em nada.
-- ============================================================
select
  'decisão do dia' as parte,
  c.nome as colaborador,
  to_char(j.data, 'YYYY-MM-DD Dy') as dia,
  j.tipo || ' · ' || j.minutos || ' min · ' || j.estado || ' · origem ' || j.origem as o_que_ficou,
  coalesce(j.aprovador_nome, '(ninguém)') as quem_decidiu,
  coalesce(to_char(j.decidido_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), '—') as quando,
  coalesce(j.observacao, '') as observacao
from public.ajustes_jornada j
join public.colaboradores c on c.id = j.colaborador_id
where c.nome ilike 'isaac%'
  and j.data >= date '2026-10-01'
  and extract(isodow from j.data) = 6

union all

select
  'auditoria' as parte,
  'Isaac (no texto)' as colaborador,
  to_char(a.data_hora at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI') as dia,
  a.acao as o_que_ficou,
  a.usuario_nome as quem_decidiu,
  to_char(a.data_hora at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as quando,
  a.detalhes as observacao
from public.auditoria a
where a.detalhes ilike '%isaac%'
  and a.acao = 'Dia sem fechar'
  and a.data_hora >= timestamptz '2026-10-01'

order by 1 desc, 3;
