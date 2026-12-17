-- ============================================================
-- CONFERÊNCIA DE CARTÕES — O EXTRATO DA CIELO (17/12/2026)
--
-- A tela passa a ler o "Recebíveis Detalhado" do portal da Cielo (.xlsx):
-- uma linha por parcela paga, com o estabelecimento, a máquina, o NSU, a
-- autorização e a parcela ("2 de 10"). O banco precisa aceitar o formato
-- novo ('cielo') — a lista é a mesma de NOME_DO_FORMATO
-- (extratosCartao.ts), e um teste confere esta e a de cartoes-extratos.sql.
--
-- Não mexe em dado. Pode rodar de novo.
--
-- A conferência mostra, por loja, as maquininhas cadastradas e os nomes do
-- RSYS que têm "CIELO" (com as parcelas de cada um): é por aí que se liga
-- o extrato ("CIELO" + o número do estabelecimento) à maquininha certa.
-- ============================================================

alter table public.cartoes_extratos drop constraint if exists cartoes_extratos_formato_check;
alter table public.cartoes_extratos add constraint cartoes_extratos_formato_check
  check (formato in ('concil', 'concil_cancelamentos', 'pronto', 'pronto_pagamentos', 'sipag', 'credmoura', 'cielo'));
-- A das coberturas não muda (a Cielo cobre "pagamentos"): reposta igual, para
-- o teste conferir as duas listas no mesmo arquivo
alter table public.cartoes_extratos drop constraint if exists cartoes_extratos_cobre_check;
alter table public.cartoes_extratos add constraint cartoes_extratos_cobre_check
  check (cobre in ('pagamentos', 'a_receber', 'vendas', 'cancelamentos'));

notify pgrst, 'reload schema';

-- Conferência: a primeira linha diz se o formato entrou; depois, uma linha
-- por loja, empresa e nome do RSYS com "CIELO", e a maquininha ligada a ele
select '1 formato' as bloco, null::text as loja, null::integer as empresa, null::text as nome_no_rsys,
       (pg_get_constraintdef(c.oid) like '%cielo%')::text as maquininha_do_conecta,
       null::bigint as parcelas, null::date as primeira_venda, null::date as ultima_venda
  from pg_constraint c
 where c.conname = 'cartoes_extratos_formato_check'
union all
select '2 cielo no RSYS', p.loja, p.empresa, p.maquininha_rsys,
       coalesce((select string_agg(m.nome || coalesce(' (extrato: ' || array_to_string(m.no_extrato, ', ') || ')', ''), '; ')
                   from public.cartoes_maquininhas m
                  where m.loja = p.loja and p.maquininha_rsys = any (m.no_rsys)), '— nenhuma'),
       count(*), min(p.data_venda), max(p.data_venda)
  from public.cartoes_parcelas p
 where p.maquininha_rsys ilike '%cielo%'
 group by p.loja, p.empresa, p.maquininha_rsys
union all
select '3 maquininha cielo', m.loja, m.empresa, array_to_string(m.no_rsys, ', '),
       m.nome || ' (extrato: ' || coalesce(nullif(array_to_string(m.no_extrato, ', '), ''), 'nenhum') || ')',
       null, null, null
  from public.cartoes_maquininhas m
 where m.nome ilike '%cielo%' or array_to_string(m.no_extrato, ' ') ilike '%cielo%' or array_to_string(m.no_rsys, ' ') ilike '%cielo%'
order by 1, 2, 3, 4;
