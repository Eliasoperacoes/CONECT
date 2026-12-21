-- ============================================================
-- A ESCALA QUE ESTÁ NO AR, PESSOA A PESSOA (21/12/2026) — só leitura
--
-- Uma linha por colaborador ativo das cinco lojas: o regime que o
-- sistema usa para ele, o horário da escala e até que dia vai a
-- planilha importada. Quem aparece "FORA da escala" continua medido pelo
-- turno da ficha (estagiários, gerente que não bate ponto, quem não
-- estava na planilha). Cada linha diz de quem é: loja, nome e id.
--
-- Quem não faz rodízio não precisa de planilha: depois do último dia
-- importado vale o padrão seg–sex trabalha, sábado folga.
-- ============================================================

select c.loja,
       c.nome,
       c.id,
       c.cargo,
       case when e.colaborador_id is null then 'FORA da escala (turno da ficha)'
            when e.faz_rodizio            then 'rodízio de sábado'
            else 'seg–sex (sábado folga)'
       end                                   as regime,
       e.entrada,
       e.intervalo_saida                     as almoco_sai,
       e.intervalo_retorno                   as almoco_volta,
       e.saida,
       (select count(*) from public.escala_dias d where d.colaborador_id = c.id) as dias_importados,
       (select max(d.dia) from public.escala_dias d where d.colaborador_id = c.id) as planilha_ate
  from public.colaboradores c
  left join public.escala_pessoas e on e.colaborador_id = c.id
 where c.ativo
   and c.loja in ('Pirassununga', 'Porto Ferreira', 'Descalvado', 'Palmeiras', 'Santa Rita')
 order by c.loja, regime, c.nome;
