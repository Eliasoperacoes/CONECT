-- ============================================================
-- CONFERÊNCIA DE CARTÕES — "É A MESMA VENDA?" E A ORDEM COM OS NÚMEROS (17/12/2026)
--
-- Das 92 "Autorização divergente" de Pirassununga, 87 têm as duas
-- autorizações parecidas (até 3 caracteres diferentes; em 50 a única
-- diferença é o 6 digitado como 5). As outras 5 não se parecem em nada
-- (281961 × 132480 e afins): parcela, valor e vencimento batem, mas pode
-- ser coincidência. Pedido do Elias em 17/12/2026: o sistema afirma só o
-- que tem certeza e pergunta o resto.
--
--   1. As parecidas seguem "Autorização divergente".
--   2. As nada parecidas viram "É a mesma venda?" (tipo mesma_venda):
--      "Sim" (cartoes_confirmar_par) volta como "Autorização divergente";
--      "Não é" (cartoes_recusar_par, novo) fica em
--      cartoes_pares_recusados e a venda não é sugerida de novo.
--   3. Cruza as cinco lojas. As "Autorização divergente" que viraram "É a
--      mesma venda?" nesta rodada são apagadas: ninguém as corrigiu, e
--      fechadas como "corrigida" diriam que sim.
--
-- Rodado na produção em 17/12/2026: 87 "Autorização divergente" e 6 "É a
-- mesma venda?" em Pirassununga. Depende de cartoes-autorizacao-divergente.sql.
-- Pode rodar de novo.
-- ============================================================

alter table public.cartoes_divergencias drop constraint if exists cartoes_divergencias_tipo_check;
alter table public.cartoes_divergencias add constraint cartoes_divergencias_tipo_check
  check (tipo in ('parcelas_diferentes', 'valor_diferente', 'maquininha_trocada', 'autorizacao_divergente',
                  'so_extrato', 'so_rsys', 'confirmar_par', 'mesma_venda', 'cancelada_na_maquininha'));

-- A venda que a pessoa disse NÃO ser a da linha ("Não é", na pergunta "É a
-- mesma venda?"). O cruzamento não a sugere de novo para aquela linha.
create table if not exists public.cartoes_pares_recusados (
  loja              text not null,
  chave_linha       text not null,
  parcela_id        text not null,
  recusado_por      text references public.colaboradores(id) on delete set null,
  recusado_por_nome text,
  recusado_em       timestamptz not null default now(),
  primary key (loja, chave_linha, parcela_id)
);
alter table public.cartoes_pares_recusados enable row level security;

drop policy if exists cartoes_pares_recusados_leitura on public.cartoes_pares_recusados;
create policy cartoes_pares_recusados_leitura on public.cartoes_pares_recusados
  for select to authenticated
  using (loja = any ((select public.cartoes_lojas_que_confiro())::text[]));

-- As funções (cartoes_distancia, cartoes_cruzar, cartoes_confirmar_par e
-- cartoes_recusar_par) iam aqui; saíram em 17/12/2026, depois de rodado,
-- para que rodar este arquivo de novo não volte a regra velha. A versão
-- atual está em cartoes-cruzamento.sql e no delta mais novo
-- (cartoes-empresa-da-maquininha.sql).

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;
revoke all on function public.cartoes_distancia(text, text) from public, anon, authenticated;
revoke all on function public.cartoes_confirmar_par(bigint, text) from public, anon;
revoke all on function public.cartoes_recusar_par(bigint, text) from public, anon;
grant execute on function public.cartoes_confirmar_par(bigint, text) to authenticated;
grant execute on function public.cartoes_recusar_par(bigint, text) to authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas com a regra nova. A hora marca o que esta rodada fechou.
create temp table if not exists cz_rodada (desde timestamptz);
truncate cz_rodada;
insert into cz_rodada values (now());
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- A "Autorização divergente" que esta rodada fechou porque a linha dela
-- está agora num "É a mesma venda?" aberto
delete from public.cartoes_divergencias d
 where d.tipo = 'autorizacao_divergente' and d.fechada_como = 'corrigida'
   and d.fechada_em >= (select desde from cz_rodada)
   and exists (select 1 from public.cartoes_divergencias a
                where a.loja = d.loja and a.tipo = 'mesma_venda' and a.fechada_em is null
                  and a.extrato <@ d.extrato);

-- CONFERÊNCIA: as três primeiras true; por loja, as abertas por tipo
-- (Pirassununga: perto de 87 "autorizacao_divergente" e 5 "mesma_venda")
-- e as abertas ou o erro
select
  (select pg_get_constraintdef(k.oid) like '%mesma_venda%' from pg_constraint k where k.conname = 'cartoes_divergencias_tipo_check') as tipo_novo,
  position('cartoes_distancia' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as cruzamento_novo,
  to_regprocedure('public.cartoes_recusar_par(bigint, text)') is not null as recusa_nova,
  (select string_agg(x.loja || ': ' || x.tipos, ' · ' order by x.loja)
     from (select y.loja, string_agg(y.tipo || ' ' || y.n, ', ' order by y.n desc) as tipos
             from (select d.loja, d.tipo, count(*) as n from public.cartoes_divergencias d
                    where d.fechada_em is null group by d.loja, d.tipo) y
            group by y.loja) x) as abertas_por_tipo,
  (select string_agg(z.loja || ': ' || coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), ' · ' order by z.loja)
     from public.cartoes_cruzamentos z) as cruzamento;
