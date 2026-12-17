-- ============================================================
-- CONFERÊNCIA DE CARTÕES — AUTORIZAÇÃO DIVERGENTE (17/12/2026)
--
-- Das 107 "só no extrato" abertas da PagSeguro de Pirassununga, 43 tinham
-- no RSYS a mesma venda — maquininha, parcela, valor e vencimento — com
-- outra autorização, digitada errada (um dígito trocado, a letra O no
-- lugar do zero).
-- Viravam duas divergências soltas: "só no extrato" de um lado e "só no
-- RSYS" do outro. Pedido do Elias em 17/12/2026 (opção B): casar as duas
-- e abrir uma divergência só, "Autorização divergente", com as duas
-- autorizações e o lançamento, para a loja corrigir no RSYS.
--
--   1. O tipo "autorizacao_divergente" entra na lista da tabela.
--   2. O cruzamento ganha o passo 4: só sobre o que sobrou sem par (não
--      tira o par de ninguém), e só com um candidato de cada lado — na
--      dúvida, continuam "só no extrato" e "só no RSYS".
--   3. Cruza as cinco lojas. As "só no extrato" e "só no RSYS" que viraram
--      "Autorização divergente" nesta rodada são apagadas: ninguém as
--      corrigiu, e fechadas como "corrigida" diriam que sim.
--
-- Rodado na produção em 17/12/2026: 92 abertas em Pirassununga.
--
-- O MESMO TEXTO da função está em cartoes-cruzamento.sql (um teste
-- confere). Depende de cartoes-fechada-cancelada.sql. Pode rodar de novo.
-- ============================================================

alter table public.cartoes_divergencias drop constraint if exists cartoes_divergencias_tipo_check;
alter table public.cartoes_divergencias add constraint cartoes_divergencias_tipo_check
  check (tipo in ('parcelas_diferentes', 'valor_diferente', 'maquininha_trocada', 'autorizacao_divergente',
                  'so_extrato', 'so_rsys', 'confirmar_par', 'mesma_venda', 'cancelada_na_maquininha'));

-- A função do cruzamento com a "Autorização divergente" ia aqui; saiu em
-- 17/12/2026, depois de rodado, para que rodar este arquivo de novo não
-- volte a regra velha. A versão atual está em cartoes-cruzamento.sql e no
-- delta mais novo (cartoes-mesma-venda.sql).

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas com a regra nova. A hora marca o que esta rodada fechou.
create temp table if not exists cz_rodada (desde timestamptz);
truncate cz_rodada;
insert into cz_rodada values (now());
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- A "só no extrato" ou "só no RSYS" que esta rodada fechou porque a linha
-- (ou a parcela) dela está agora numa "Autorização divergente" aberta
delete from public.cartoes_divergencias d
 where d.tipo in ('so_extrato', 'so_rsys') and d.fechada_como = 'corrigida'
   and d.fechada_em >= (select desde from cz_rodada)
   and exists (select 1 from public.cartoes_divergencias a
                where a.loja = d.loja and a.tipo = 'autorizacao_divergente' and a.fechada_em is null
                  and ((d.tipo = 'so_extrato' and d.extrato <@ a.extrato)
                    or (d.tipo = 'so_rsys' and d.rsys <@ a.rsys)));

-- CONFERÊNCIA: as duas primeiras true; por loja, as abertas por tipo
-- (Pirassununga: perto de 43 "autorizacao_divergente", menos "só no
-- extrato" e "só no RSYS" que antes) e as abertas ou o erro
select
  (select pg_get_constraintdef(k.oid) like '%autorizacao_divergente%' from pg_constraint k where k.conname = 'cartoes_divergencias_tipo_check') as tipo_novo,
  position('''autorizacao_divergente''' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as cruzamento_novo,
  (select string_agg(x.loja || ': ' || x.tipos, ' · ' order by x.loja)
     from (select y.loja, string_agg(y.tipo || ' ' || y.n, ', ' order by y.n desc) as tipos
             from (select d.loja, d.tipo, count(*) as n from public.cartoes_divergencias d
                    where d.fechada_em is null group by d.loja, d.tipo) y
            group by y.loja) x) as abertas_por_tipo,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
