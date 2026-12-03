-- ============================================================
-- DIAGNÓSTICO: O AVISO DO PONTO DE OUTRA PESSOA (03/12/2026)
--
-- A conta "Elias Camila Ferreira" recebeu aviso sobre o ponto da
-- Fernanda. O aviso de pedido vai a quem está ACIMA da pessoa no
-- organograma — ou, se ela não tem ninguém acima, a quem cuida de
-- pessoas (Diretoria/TI, nível 4+, ou RH). E chega ao APARELHO cujo
-- token está no nome do destinatário.
--
-- Esta consulta responde as três perguntas:
--   1. Quem está acima da Fernanda (a cadeia inteira)?
--   2. As contas do Elias têm nível/setor de quem cuida de pessoas?
--   3. Em nome de quem está cada aparelho (o mesmo celular com duas
--      contas passa o token para a última que entrou)?
--
-- Só leitura. Não mexe em nada.
-- ============================================================
-- CADA LINHA DIZ DE QUEM É A CADEIA (03/12/2026): com duas Fernandas,
-- "degrau 1 · Rian" sem dizer de qual delas levou a uma conclusão errada.
with recursive cadeia as (
  select c.id, c.nome, c.responsavel_id, 0 as degrau, c.nome as de_quem
    from public.colaboradores c
   where c.nome ilike 'fernanda%'
  union all
  select r.id, r.nome, r.responsavel_id, k.degrau + 1, k.de_quem
    from cadeia k
    join public.colaboradores r on r.id = k.responsavel_id
   where k.degrau < 10
)
select
  'cadeia acima' as parte,
  k.de_quem || ' · degrau ' || k.degrau as detalhe,
  k.nome,
  null::text as nivel_setor,
  null::text as aparelhos
from cadeia k

union all

select
  'conta' as parte,
  case when c.nivel >= 4 or c.setor = 'RH' then 'cuida de pessoas' else 'não cuida de pessoas' end,
  c.nome,
  'nível ' || c.nivel || ' · ' || c.setor || ' · ' || c.cargo,
  (select string_agg(
            left(a.token, 12) || '… visto ' ||
            to_char(a.visto_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'),
            ' | ' order by a.visto_em desc)
     from public.aparelhos a
    where a.colaborador_id = c.id)
from public.colaboradores c
where c.nome ilike 'elias%' or c.nome ilike 'fernanda%'

union all

select
  'pedido da Fernanda' as parte,
  to_char(j.criado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ' · ' || j.tipo || ' · ' || j.estado,
  f.nome,
  'dia ' || to_char(j.data, 'DD/MM'),
  null
from public.ajustes_jornada j
join public.colaboradores f on f.id = j.colaborador_id
where f.nome ilike 'fernanda%'
  and j.criado_em > now() - interval '3 days'

order by 1, 2;
