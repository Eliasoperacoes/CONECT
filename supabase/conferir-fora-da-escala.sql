-- ============================================================
-- QUEM ESTÁ FORA DA ESCALA: O SISTEMA MEDE O PONTO DESSA PESSOA?
-- (21/12/2026) — só leitura
--
-- Uma linha por colaborador ativo das cinco lojas que não está na escala
-- importada, com as batidas, os lançamentos e o que está na fila desde
-- 01/12. Quem não bate ponto (gerentes, RH, diretoria) deve dar zero nas
-- três colunas; número ali quer dizer que a apuração está medindo quem
-- não deveria.
-- ============================================================

select c.loja,
       c.nome,
       c.cargo,
       (select count(*) from public.registros_ponto r
         where r.colaborador_id = c.id and r.data >= '2026-12-01')                          as batidas_dez,
       (select count(*) from public.ajustes_jornada a
         where a.colaborador_id = c.id and a.data >= '2026-12-01')                          as lancamentos_dez,
       (select count(*) from public.ajustes_jornada a
         where a.colaborador_id = c.id and a.data >= '2026-12-01' and a.estado = 'pendente') as na_fila_dez
  from public.colaboradores c
 where c.ativo
   and c.loja in ('Pirassununga', 'Porto Ferreira', 'Descalvado', 'Palmeiras', 'Santa Rita')
   and not exists (select 1 from public.escala_pessoas e where e.colaborador_id = c.id)
 order by c.loja, c.nome;
