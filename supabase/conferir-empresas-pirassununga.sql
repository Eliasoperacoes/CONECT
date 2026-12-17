-- ============================================================
-- CONFERÊNCIA DE CARTÕES — AS DUAS EMPRESAS DE PIRASSUNUNGA (17/12/2026)
--
-- Só lê. Pirassununga são duas lojas, com CNPJs diferentes: a empresa 1
-- (departamento 01 PIRA) e a empresa 7 (04 M AUTO PARTS) — o Elias lembrou
-- em 17/12/2026. O CONECTA junta as duas em "Pirassununga" (seção 3.4 da
-- especificação). Esta consulta mostra, dos dois lados, de onde vem cada
-- coisa, para ver se a loja 7 tem maquininha própria e se ela está ligada:
--
--   · RSYS: por empresa, departamento e nome da maquininha no RSYS, quantas
--     parcelas e de quando — e a maquininha do CONECTA que tem esse nome
--     (vazia: o nome não está ligado a nenhuma e a parcela não é conferida);
--   · extrato: por arquivo e estabelecimento, quantas linhas e de quando —
--     e a maquininha do CONECTA (vazia: a linha não é conferida).
--
-- Uma linha por origem, com o lado em toda linha. Nada de dado de cliente.
-- ============================================================

with m as (
  select nome, no_extrato, no_rsys from public.cartoes_maquininhas where loja = 'Pirassununga'
)
select 'RSYS' as lado,
       'empresa ' || p.empresa || ' · depto ' || coalesce(p.departamento, '(sem)') as origem,
       p.maquininha_rsys as nome,
       (select string_agg(m.nome, ', ') from m where public.cartoes_nome(p.maquininha_rsys) = any (m.no_rsys)) as maquininha_no_conecta,
       count(*) as quantas,
       min(p.data_venda) as primeira_venda,
       max(p.data_venda) as ultima_venda
  from public.cartoes_parcelas p
 where p.loja = 'Pirassununga'
 group by p.empresa, p.departamento, p.maquininha_rsys
union all
select 'extrato',
       e.formato || ' · ' || e.cobre,
       l.estabelecimento,
       (select string_agg(m.nome, ', ') from m where public.cartoes_nome(l.estabelecimento) = any (m.no_extrato)),
       count(*),
       min(l.data_venda),
       max(l.data_venda)
  from public.cartoes_extrato_linhas l
  join public.cartoes_extratos e on e.id = l.extrato_id
 where l.loja = 'Pirassununga'
 group by e.formato, e.cobre, l.estabelecimento
 order by 1 desc, 2, 5 desc;
