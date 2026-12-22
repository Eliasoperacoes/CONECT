-- ============================================================
-- CONECTA — QUANDO A ESTAÇÃO DE COTAÇÃO FICOU FORA DO AR (22/12/2026)
--
-- ESTE ARQUIVO NÃO ALTERA NADA.
--
-- A estação só guarda o ÚLTIMO sinal (estacoes_cotacao.visto_em), então o
-- histórico de quedas não existe no banco. O que existe é a fila: o pedido
-- entra mesmo com a estação fora e espera até ela voltar. Pedido que
-- esperou mais de 3 minutos para ser pego é estação fora do ar (ou parada)
-- naquela hora — a mesma régua de 3 minutos de estacao_online().
--
-- Uma linha por dia dos últimos 14: quantos pedidos, quantos foram pegos
-- na hora, quantos esperaram, a que horas, e os erros que voltaram.
-- ============================================================

with pedidos as (
  select c.situacao,
         c.erro,
         c.pegada_em,
         c.criada_em at time zone 'America/Sao_Paulo' as criada_local,
         extract(epoch from (coalesce(c.pegada_em, c.pronta_em, now()) - c.criada_em)) / 60 as espera_min
    from public.cotacoes_b2b c
   where c.criada_em >= now() - interval '14 days'
)
select criada_local::date                                              as dia,
       to_char(criada_local::date, 'Dy')                               as dia_semana,
       count(*)                                                        as pedidos,
       count(*) filter (where pegada_em is not null and espera_min <= 1) as pegos_em_1_min,
       count(*) filter (where espera_min > 3)                          as esperaram_mais_de_3_min,
       count(*) filter (where pegada_em is null)                       as nunca_pegos,
       count(*) filter (where situacao = 'erro')                       as com_erro,
       round(max(espera_min))                                          as maior_espera_min,
       string_agg(to_char(criada_local, 'HH24:MI') || ' (' || round(espera_min) || ' min)', ', '
                  order by criada_local) filter (where espera_min > 3) as quando_esperaram,
       string_agg(distinct left(erro, 80), ' | ') filter (where erro is not null) as erros
  from pedidos
 group by criada_local::date
 order by dia desc;
