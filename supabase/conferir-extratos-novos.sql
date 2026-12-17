-- O QUE OS EXTRATOS SUBIDOS HOJE FIZERAM. Só lê: não muda nada.
-- Cada linha diz de que bloco é (1, 2 ou 3) e de que loja e maquininha.

-- 1. Os extratos subidos hoje
select '1 extrato' as bloco, e.loja, e.formato, e.cobre, e.estabelecimentos as maquininha,
       to_char(e.inicio, 'DD/MM/YYYY') || ' a ' || to_char(e.fim, 'DD/MM/YYYY') as periodo,
       e.linhas::text as quantas, e.arquivo as detalhe
  from public.cartoes_extratos e
 where e.enviado_em >= current_date

union all
-- 2. As divergências que abriram ou fecharam nas últimas 3 horas, por tipo
select '2 divergencias', d.loja, d.tipo, case when d.fechada_em is null then 'abriu' else 'fechou: ' || d.fechada_como end,
       coalesce(d.maquininha, '(sem maquininha)'), null, count(*)::text, null
  from public.cartoes_divergencias d
 where d.aberta_em >= now() - interval '3 hours' or d.fechada_em >= now() - interval '3 hours'
 group by d.loja, d.tipo, d.fechada_em is null, d.fechada_como, d.maquininha

union all
-- 3. Cada "Cancelada na maquininha" aberta: a venda do RSYS e as parcelas
select '3 cancelada', d.loja, d.tipo, null, d.maquininha,
       to_char(d.dia, 'DD/MM/YYYY'),
       jsonb_array_length(d.rsys)::text || ' parcela(s) no RSYS',
       'lançamento ' || coalesce(d.rsys->0->>'lancamento_caixa', '?') || ' · duplicata ' || coalesce(d.rsys->0->>'duplicata', '?')
         || ' · aut. ' || coalesce(d.extrato->0->>'autorizacao', '?') || ' · R$ ' || coalesce(d.rsys->0->>'valor_parcela', '?') || ' a parcela'
  from public.cartoes_divergencias d
 where d.tipo = 'cancelada_na_maquininha' and d.fechada_em is null

order by 1, 2, 3, 4;
