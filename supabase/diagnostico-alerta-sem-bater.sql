-- ============================================================
-- CONECTA — O "VOCÊ AINDA NÃO BATEU O PONTO" SAIU HOJE?
--
-- ESTE ARQUIVO NÃO ALTERA NADA. Uma consulta só, uma linha por item.
--
-- Feito em 16/12/2026: o Elias chegou 10 minutos depois do horário e o
-- aviso não chegou. O alerta só sai na chamada que cai entre +5 e +10
-- minutos da hora prevista (src/servidor/semBater.ts). Para quem entra
-- 07:30, é a chamada das 07:40 — e quem bate até lá não recebe nada.
--
-- O que cada linha responde:
--   agendamento  — o agendador existe e está ligado?
--   execucoes    — rodou hoje de 5 em 5 minutos? Alguma falhou?
--   resposta     — o que a função respondeu (só as que tiveram alerta;
--                  o banco guarda as respostas por poucas horas)
--   pessoa       — para cada Elias: turno, nível, entrada prevista,
--                  a batida de entrada de hoje e os aparelhos para aviso
--
-- Troque 'elias%' pelo começo do nome de outra pessoa para o mesmo caso.
-- ============================================================

with hoje as (
  select (now() at time zone 'America/Sao_Paulo')::date as dia
)
select 'agendamento' as item,
       j.jobname as quem,
       'agenda ' || j.schedule || ' · ' ||
       case when j.active then 'LIGADO' else 'DESLIGADO' end as detalhe
from cron.job j
where j.jobname = 'alertar-sem-bater'

union all

select 'execucoes',
       'alertar-sem-bater',
       count(*) || ' chamadas hoje · ' ||
       count(*) filter (where d.status = 'succeeded') || ' ok · ' ||
       count(*) filter (where d.status <> 'succeeded') || ' falharam · de ' ||
       coalesce(to_char(min(d.start_time) at time zone 'America/Sao_Paulo', 'HH24:MI'), '—') || ' a ' ||
       coalesce(to_char(max(d.start_time) at time zone 'America/Sao_Paulo', 'HH24:MI'), '—') ||
       coalesce(' · última falha: ' || left(max(d.return_message) filter (where d.status <> 'succeeded'), 200), '')
from cron.job_run_details d
join cron.job j on j.jobid = d.jobid
cross join hoje
where j.jobname = 'alertar-sem-bater'
  and (d.start_time at time zone 'America/Sao_Paulo')::date = hoje.dia

union all

select 'resposta',
       to_char(r.created at time zone 'America/Sao_Paulo', 'HH24:MI:SS'),
       r.status_code || ' · ' || left(r.content::text, 300)
from net._http_response r
cross join hoje
where (r.created at time zone 'America/Sao_Paulo')::date = hoje.dia
  and r.content::text like '%"alertas"%'
  and r.content::text not like '%"alertas":0%'

union all

select 'pessoa',
       c.nome,
       'turno ' || coalesce(c.turno, '—') ||
       ' · nível ' || c.nivel ||
       ' · ativo ' || c.ativo ||
       ' · entrada própria ' || coalesce(c.horario_proprio ->> 'entrada', '—') ||
       ' · ponto desde ' || coalesce(to_char(c.ponto_desde, 'DD/MM/YYYY'), '—') ||
       ' · ponto liberado aos níveis ' || coalesce((select (cf.permissoes_ferramentas -> 'ponto')::text from public.configuracoes cf limit 1), 'padrão') ||
       ' · entrada batida hoje ' || coalesce(
         (select to_char(p.horario at time zone 'America/Sao_Paulo', 'HH24:MI') || ' (' || p.metodo || ')'
            from public.registros_ponto p
           where p.colaborador_id = c.id and p.data = hoje.dia and p.tipo = 'entrada'
           limit 1), 'NENHUMA') ||
       ' · aparelhos ' || (select count(*) from public.aparelhos a where a.colaborador_id = c.id) ||
       coalesce(' · visto por último ' ||
         (select to_char(max(a.visto_em) at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
            from public.aparelhos a where a.colaborador_id = c.id), '')
from public.colaboradores c
cross join hoje
where c.nome ilike 'elias%'

order by 1, 2;
