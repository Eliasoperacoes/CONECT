-- ============================================================
-- CONECTA — O QUE ACONTECEU EM 24/12/2026 (MEIO PERÍODO, 8h ÀS 12h)
--
-- ESTE ARQUIVO NÃO ALTERA NADA. É uma consulta só.
--
-- A regra decidida em 21/12: quem FAZ rodízio tem 4h previstas em 24/12 e
-- o resto da semana é abonado; quem NÃO faz rodízio (a 5x2 inteira e parte
-- de Pirassununga) tem o dia inteiro previsto, e o que trabalhar a menos
-- vai para o banco. Quem não bateu nada aparece com o dia inteiro de falta.
--
-- Uma linha por pessoa que tinha 24/12 na escala, bateu ponto ou recebeu
-- lançamento no dia. Nome, loja e rodízio em toda linha. Quem não bateu
-- vem primeiro.
-- ============================================================

with periodo as (
  -- O período da escala que valia em 24/12, de cada pessoa
  select distinct on (p.colaborador_id)
         p.colaborador_id, p.faz_rodizio, p.fora
  from public.escala_pessoas p
  where p.desde <= '2026-12-24'
  order by p.colaborador_id, p.desde desc
),
batidas as (
  select m.colaborador_id,
         count(*) filter (where m.fora_da_jornada is null) as batidas_na_jornada,
         count(*) as batidas_no_relogio,
         to_char(min(m.registrado_em at time zone 'America/Sao_Paulo'), 'HH24:MI') as primeira,
         to_char(max(m.registrado_em at time zone 'America/Sao_Paulo'), 'HH24:MI') as ultima
  from public.marcacoes_originais m
  where m.data = '2026-12-24'
  group by m.colaborador_id
),
pessoas as (
  select colaborador_id from public.escala_dias where dia = '2026-12-24'
  union select colaborador_id from batidas
  union select colaborador_id from public.ajustes_jornada where data = '2026-12-24'
  union select colaborador_id from periodo where not fora
),
linhas as (
  select c.nome,
         c.loja,
         case when pe.colaborador_id is null or pe.fora then 'fora da escala'
              when pe.faz_rodizio then 'rodízio'
              else 'sem rodízio' end as escala,
         coalesce(d.codigo, case when pe.colaborador_id is not null and not pe.fora and not pe.faz_rodizio
                                 then '(padrão: trabalha)' end) as codigo_24_12,
         coalesce(b.batidas_na_jornada, 0) as batidas,
         b.primeira,
         b.ultima,
         a.tipo,
         a.minutos,
         a.minutos_trabalhados,
         a.minutos_previstos,
         a.estado
  from pessoas x
  join public.colaboradores c on c.id = x.colaborador_id
  left join periodo pe on pe.colaborador_id = x.colaborador_id
  left join public.escala_dias d on d.colaborador_id = x.colaborador_id and d.dia = '2026-12-24'
  left join batidas b on b.colaborador_id = x.colaborador_id
  left join public.ajustes_jornada a on a.colaborador_id = x.colaborador_id and a.data = '2026-12-24'
  where c.ativo
)
select nome, loja, escala, codigo_24_12, batidas, primeira, ultima,
       tipo, minutos, minutos_trabalhados, minutos_previstos, estado
from linhas
order by batidas = 0 desc, escala, loja, nome;
