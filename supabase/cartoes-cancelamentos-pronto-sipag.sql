-- ============================================================
-- CONFERÊNCIA DE CARTÕES — CANCELADOS DO CONCIL, PRONTO PAGAMENTOS E
-- SIPAG (17/12/2026)
--
-- Três arquivos novos que a loja passa a subir (pedido do Elias em
-- 16/12/2026):
--
--   · "Relatório de Cancelamentos e Estornos" do Concil Card, pelo botão
--     "Subir cancelados": o PagSeguro não põe o cancelamento no extrato de
--     pagamentos. Formato `concil_cancelamentos`, cobre `cancelamentos`.
--   · "Relatório de Pagamento Detalhado" do Pronto (`pronto_pagamentos`):
--     as parcelas pagas, com o bruto. O grupo "Recusado na data de
--     crédito" entra marcado RECUSADO.
--   · "Relatório de vendas recebidas" da Sipag de Pirassununga (`sipag`):
--     o cancelamento vem dentro dele, como débito.
--
-- O cruzamento ganha a divergência "Cancelada na maquininha": a venda que
-- a maquininha cancelou e o RSYS ainda tem — cobrar o cancelamento no
-- RSYS. A linha cancelada procura a parcela só pela autorização. A
-- cancelada e a recusada não casam com nada nem viram "só no extrato"; a
-- parcela da recusada, sem par, fica "só no RSYS" (o dinheiro não veio).
--
-- Rodado na produção em 17/12/2026. Cadastra o nome do Pronto como o
-- relatório de pagamento o escreve, e a Sipag de Pirassununga com os nomes
-- do RSYS que têm "SIPAG". No fim, cruza as cinco lojas.
--
-- Depende de cartoes-cruzamento.sql e cartoes-extratos.sql. Pode rodar de novo.
-- ============================================================

-- Os formatos, o que cobrem e o tipo de divergência novos
alter table public.cartoes_extratos drop constraint if exists cartoes_extratos_formato_check;
alter table public.cartoes_extratos add constraint cartoes_extratos_formato_check
  check (formato in ('concil', 'concil_cancelamentos', 'pronto', 'pronto_pagamentos', 'sipag', 'credmoura'));
alter table public.cartoes_extratos drop constraint if exists cartoes_extratos_cobre_check;
alter table public.cartoes_extratos add constraint cartoes_extratos_cobre_check
  check (cobre in ('pagamentos', 'a_receber', 'vendas', 'cancelamentos'));
alter table public.cartoes_divergencias drop constraint if exists cartoes_divergencias_tipo_check;
alter table public.cartoes_divergencias add constraint cartoes_divergencias_tipo_check
  check (tipo in ('parcelas_diferentes', 'valor_diferente', 'maquininha_trocada', 'autorizacao_divergente',
                  'so_extrato', 'so_rsys', 'confirmar_par', 'mesma_venda', 'cancelada_na_maquininha'));

-- O Pronto escreve o nome inteiro no relatório de pagamento (no saldo, cortado)
update public.cartoes_maquininhas
   set no_extrato = no_extrato || array['PRONTO 8 - MALACHIAS E PAVAN LTDA EPP'], atualizado_em = now()
 where loja = 'Pirassununga' and nome = 'Pronto 8'
   and not ('PRONTO 8 - MALACHIAS E PAVAN LTDA EPP' = any (no_extrato));

-- A Sipag de Pirassununga: no RSYS, os nomes com "SIPAG" que nenhuma outra
-- maquininha da loja usa. Sem nenhum, fica vazio — a tela Maquininhas completa.
insert into public.cartoes_maquininhas (loja, nome, no_extrato, no_rsys)
select 'Pirassununga', 'Sipag', array['SIPAG CB-114903170001'],
       coalesce((select array_agg(distinct q.maquininha_rsys order by q.maquininha_rsys)
                   from public.cartoes_parcelas q
                  where q.loja = 'Pirassununga' and q.maquininha_rsys ilike '%sipag%'
                    and not exists (select 1 from public.cartoes_maquininhas m, unnest(m.no_rsys) n
                                     where m.loja = 'Pirassununga'
                                       and public.cartoes_nome(n) = public.cartoes_nome(q.maquininha_rsys))), '{}')
 where not exists (select 1 from public.cartoes_maquininhas m where m.loja = 'Pirassununga' and m.nome = 'Sipag');

-- A função do cruzamento com o cancelamento ia aqui; saiu em 17/12/2026,
-- depois de rodado, para que rodar este arquivo de novo não volte a regra
-- velha. A versão atual está em cartoes-cruzamento.sql e no delta mais
-- novo (cartoes-mesma-venda.sql).

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas com a regra nova
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA: as três primeiras true; as maquininhas Pronto 8 e Sipag de
-- Pirassununga (a Sipag com os nomes do RSYS — vazio, complete na tela);
-- os nomes do RSYS da loja com "SIPAG"; por loja, as abertas ou o erro
select
  (select pg_get_constraintdef(k.oid) like '%sipag%' from pg_constraint k where k.conname = 'cartoes_extratos_formato_check') as formatos_novos,
  (select pg_get_constraintdef(k.oid) like '%cancelada_na_maquininha%' from pg_constraint k where k.conname = 'cartoes_divergencias_tipo_check') as tipo_novo,
  position('cancelada_na_maquininha' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as cruzamento_novo,
  (select string_agg(m.nome || ' — extrato: ' || array_to_string(m.no_extrato, ', ') || ' | RSYS: ' || coalesce(nullif(array_to_string(m.no_rsys, ', '), ''), '(vazio)'), ' · ' order by m.nome)
     from public.cartoes_maquininhas m where m.loja = 'Pirassununga' and m.nome in ('Pronto 8', 'Sipag')) as maquininhas,
  (select string_agg(distinct q.maquininha_rsys, ', ') from public.cartoes_parcelas q
    where q.loja = 'Pirassununga' and q.maquininha_rsys ilike '%sipag%') as sipag_no_rsys,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
