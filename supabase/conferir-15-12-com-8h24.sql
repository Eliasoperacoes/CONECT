-- ============================================================
-- CONECTA — O DIA 15/12/2026 SAIU COM 8h24?
--
-- ESTE ARQUIVO NÃO ALTERA NADA. São duas consultas.
--
-- Desde 15/12 o almoço de A, B, C e D é de 1h36 e a saída é meia hora
-- mais tarde: o dia fecha em 8h24 = 504 minutos previstos (14/12 fechou
-- em 510). O horário próprio (P) e o estágio têm conta própria — aparecem
-- na lista, mas sem veredito.
--
-- Só tem linha aqui quem a apuração lançou algo (fora da tolerância, ou
-- dentro dela, aprovado sozinho). Quem bateu certinho não aparece.
-- ============================================================

-- 1. RESUMO — quantos dias de 15/12 por turno e por previsto.
--    O esperado: A, B, C e D só com 504.
select c.turno,
       a.minutos_previstos,
       count(*) as dias,
       string_agg(c.nome, ', ' order by c.nome) as quem
from public.ajustes_jornada a
join public.colaboradores c on c.id = a.colaborador_id
where a.data = '2026-12-15'
group by c.turno, a.minutos_previstos
order by c.turno, a.minutos_previstos;

-- 2. UMA LINHA POR PESSOA, com o veredito.
--    "CONFERIR" = turno A–D, fora do estágio, com previsto diferente
--    de 504 (pode ser folga ou meio expediente lançado — vale olhar).
select * from (
select c.nome,
       c.turno,
       c.loja,
       a.tipo,
       a.minutos,
       a.minutos_trabalhados,
       a.minutos_previstos,
       a.estado,
       a.origem,
       case
         when c.turno not in ('A', 'B', 'C', 'D')
           or lower(c.setor) like '%está%'
           or lower(c.setor) like '%esta%'
           or lower(c.cargo) like '%estagi%'
           then '— (conta própria)'
         when a.minutos_previstos = 504 then 'OK'
         else 'CONFERIR'
       end as veredito
from public.ajustes_jornada a
join public.colaboradores c on c.id = a.colaborador_id
where a.data = '2026-12-15'
) linhas
order by veredito = 'CONFERIR' desc, veredito = 'OK', turno, nome;
