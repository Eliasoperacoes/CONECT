-- As divergências ABERTAS de cada loja, por tipo e maquininha, separando as
-- que abriram na última hora (o cruzamento do delta dos cancelados) das de antes.
-- Só lê: não muda nada.
select d.loja, d.tipo, coalesce(d.maquininha, '(sem maquininha)') as maquininha,
       count(*) filter (where d.aberta_em >= now() - interval '1 hour') as abertas_agora,
       count(*) filter (where d.aberta_em <  now() - interval '1 hour') as abertas_antes,
       min(d.dia) as primeiro_dia, max(d.dia) as ultimo_dia
  from public.cartoes_divergencias d
 where d.fechada_em is null
 group by d.loja, d.tipo, d.maquininha
 order by d.loja, count(*) desc;
