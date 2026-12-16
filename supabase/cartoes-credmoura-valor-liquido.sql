-- ============================================================
-- CONECTA — O VALOR DA CREDMOURA É O LÍQUIDO (16/12/2026) — ALTERA
--
-- A Dani viu: na conferência de Pirassununga, 11 das 13 divergências da
-- Credmoura eram "valor diferente", sempre com o extrato abaixo do RSYS —
-- 1,99% no débito e no crédito à vista, 4,89% no parcelado. É a taxa: o
-- "Valor" do extrato da Credmoura é o que caiu na conta (líquido), e o
-- CONECTA o lia como bruto. O RSYS manda o bruto.
--
-- O app já lê certo os extratos novos (extratosCartao.ts). Este script
-- acerta os que já foram importados: o valor passa de `valor_bruto` para
-- `valor_liquido`, e o cruzamento é refeito. Com o líquido, o cruzamento
-- aceita a parcela do RSYS até 12% acima (a taxa), como já faz com o Pronto.
--
-- As divergências que eram só a taxa fecham sozinhas ("corrigida"). As
-- fechadas à mão continuam fechadas. Sobra o que é divergência de verdade.
--
-- Pode rodar de novo: só mexe na linha que ainda está como bruto.
-- ============================================================

update public.cartoes_extrato_linhas l
set valor_liquido = l.valor_bruto,
    valor_bruto   = null
from public.cartoes_extratos e
where e.id = l.extrato_id
  and e.formato = 'credmoura'
  and l.valor_bruto is not null
  and l.valor_liquido is null;

-- A mudança de valor não dispara o cruzamento (só inclusão e remoção de
-- linha disparam): refaz nas cinco lojas
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA
-- 1ª linha: nenhuma linha da Credmoura ainda como bruto (tem de ser 0).
-- Depois, por loja: as divergências da Credmoura abertas agora, por tipo.
select 'linhas da Credmoura ainda como bruto' as o_que,
       count(*)::text as quanto
from public.cartoes_extrato_linhas l
join public.cartoes_extratos e on e.id = l.extrato_id
where e.formato = 'credmoura'
  and l.valor_bruto is not null
union all
select d.loja || ' · ' || d.tipo || ' · abertas',
       count(*)::text
from public.cartoes_divergencias d
where d.fechada_em is null
  and (d.extrato::text ilike '%CREDMOURA%' or d.maquininha ilike '%credmoura%')
group by d.loja, d.tipo
union all
select d.loja || ' · fechadas sozinhas agora (era a taxa)',
       count(*)::text
from public.cartoes_divergencias d
where d.fechada_como = 'corrigida'
  and d.fechada_em > now() - interval '10 minutes'
  and (d.extrato::text ilike '%CREDMOURA%' or d.maquininha ilike '%credmoura%')
group by d.loja
order by 1;
