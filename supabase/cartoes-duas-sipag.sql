-- ============================================================
-- CONFERÊNCIA DE CARTÕES — AS DUAS SIPAG DE PIRASSUNUNGA (17/12/2026)
--
-- O extrato da Sipag subido em 17/12 (SIPAG CB-114903170001, pagamentos
-- de novembro) casou zero parcelas. conferir-sipag.sql mostrou por quê:
-- 330 das 357 linhas com autorização estão no RSYS como "CREDICITRUS", da
-- empresa 1 (a Credicitrus é cooperativa do Sicoob, e a Sipag é a
-- maquininha do Sicoob — banco 756 no extrato). Nenhuma está nos nomes
-- com "SIPAG", que são da empresa 7.
--
-- São duas contas Sipag, uma por CNPJ, e o cadastro juntava as duas:
--   · Sipag 114903170001 (loja 1, empresa 1): extrato "SIPAG
--     CB-114903170001", no RSYS "CREDICITRUS". É a maquininha "Sipag" de
--     antes, renomeada.
--   · Sipag 106048330001 (loja 7, empresa 7): no RSYS "SIPAG", "1-SIPAG"
--     e "106048330001 SIPAGRT". O extrato dela ainda não subiu; o nome
--     nele ("SIPAG CB-106048330001") segue o padrão do outro — se o
--     arquivo trouxer outro, a tela Maquininhas mostra e completa.
--
-- Depois de rodar: as parcelas de Sipag da loja 7 saem do "só no RSYS"
-- (o extrato de novembro não é delas) e as da CREDICITRUS casam com ele.
-- Mudar a maquininha cruza a loja de novo (gatilho cartoes_maquininhas_cruzar_*).
-- As divergências da Sipag que fecharem por isso como "corrigida" são
-- apagadas: ninguém corrigiu nada, eram do cadastro errado (o Elias
-- autorizou em 17/12/2026; o uso ainda é teste).
-- Depende de cartoes-empresa-da-maquininha.sql. Pode rodar de novo.
-- ============================================================

create temp table if not exists cz_rodada (desde timestamptz);
truncate cz_rodada;
insert into cz_rodada values (now());
create temp table if not exists cz_apagadas (id bigint);
truncate cz_apagadas;

update public.cartoes_maquininhas
   set nome = 'Sipag 114903170001', no_extrato = array['SIPAG CB-114903170001'], no_rsys = array['CREDICITRUS'],
       empresa = 1, atualizado_em = now()
 where loja = 'Pirassununga' and nome = 'Sipag';

insert into public.cartoes_maquininhas (loja, nome, no_extrato, no_rsys, empresa)
select 'Pirassununga', 'Sipag 106048330001', array['SIPAG CB-106048330001'],
       array['106048330001 SIPAGRT', '1-SIPAG', 'SIPAG'], 7
 where not exists (select 1 from public.cartoes_maquininhas m where m.loja = 'Pirassununga' and m.nome = 'Sipag 106048330001');

-- As que esta rodada fechou como "corrigida" na Sipag de antes
with apagadas as (
  delete from public.cartoes_divergencias d
   where d.loja = 'Pirassununga' and d.maquininha = 'Sipag'
     and d.fechada_como = 'corrigida' and d.fechada_em >= (select desde from cz_rodada)
  returning d.id
)
insert into cz_apagadas select id from apagadas;

-- CONFERÊNCIA, um bloco por linha (com a loja em toda linha):
--   0 apagadas: as divergências da Sipag de antes, fechadas por esta rodada
--   1 maquininha: as duas Sipag, com a empresa e os nomes
--   2 casadas: linhas do extrato da Sipag com parcela (perto de 330)
--   3 abertas: as divergências abertas das duas Sipag, por tipo
--   4 cruzamento: o último cruzamento de Pirassununga
select '0 apagadas' as bloco, 'Pirassununga' as loja, 'Sipag' as o_que, (select count(*) from cz_apagadas)::text as detalhe
union all
select '1 maquininha', m.loja, m.nome,
       'empresa ' || coalesce(m.empresa::text, 'qualquer') || ' · extrato: ' || array_to_string(m.no_extrato, ', ')
         || ' · RSYS: ' || array_to_string(m.no_rsys, ', ')
  from public.cartoes_maquininhas m
 where m.loja = 'Pirassununga' and m.nome ilike 'sipag%'
union all
select '2 casadas', 'Pirassununga', l.estabelecimento, count(distinct (p.extrato_id, p.ordem))::text
  from public.cartoes_pares p
  join public.cartoes_extrato_linhas l using (extrato_id, ordem)
 where l.loja = 'Pirassununga' and l.estabelecimento ilike 'sipag%'
 group by l.estabelecimento
union all
select '3 abertas', d.loja, d.maquininha || ' · ' || d.tipo, count(*)::text
  from public.cartoes_divergencias d
 where d.loja = 'Pirassununga' and d.fechada_em is null and d.maquininha ilike 'sipag%'
 group by d.loja, d.maquininha, d.tipo
union all
select '4 cruzamento', z.loja, null, coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms')
  from public.cartoes_cruzamentos z
 where z.loja = 'Pirassununga'
order by 1, 3;
