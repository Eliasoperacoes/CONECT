-- ============================================================
-- CONFERÊNCIA DE CARTÕES — ETAPA 2: AS PARCELAS QUE CHEGAM DO RSYS (11/12/2026)
--
-- O Painel de compras lê o RSYS e manda as parcelas de cartão para a
-- função `receber-parcelas-cartao` (com a chave CARTOES_API_CHAVE). A
-- função confere cada parcela (`parcelasDoRsys.ts`) e grava por aqui, com
-- a chave de serviço, num lote só: ou entra tudo, ou nada.
--
--   · grava ou atualiza pelo `id` ("empresa-NumMovimento"): mandar o mesmo
--     lote duas vezes não duplica nada;
--   · `removidas`: apaga pelo `id` o que sumiu do RSYS;
--   · `alterada_em` só anda quando a parcela mudou de verdade — é por ela
--     que o cruzamento (etapa 4) sabe o que conferir de novo.
--
-- QUEM LÊ: só quem confere a loja da parcela (`cartoes_lojas_que_confiro`,
-- cartoes-responsaveis.sql). QUEM GRAVA: ninguém logado; só a função de
-- recebimento, pela chave de serviço (especificação, seção 8).
--
-- Não há dado de cliente: nem nome, nem código, nem CNPJ. A função só
-- copia os campos desta tabela; o que vier a mais no envio é descartado.
--
-- Depende de cartoes-responsaveis.sql. Pode ser executado mais de uma vez.
-- ============================================================

create table if not exists public.cartoes_parcelas (
  id               text primary key check (id ~ '^[0-9]+-[0-9]+$'),
  loja             text not null check (loja = any (public.cartoes_todas_as_lojas())),
  empresa          integer not null,
  departamento     text,
  maquininha_rsys  text not null,
  forma_pagamento  text,
  bandeira         text,
  tipo             text,
  autorizacao      text,
  data_venda       date not null,
  lancado_em       timestamp,          -- hora do RSYS, sem fuso
  valor_venda      numeric(12, 2),
  parcelas         integer,
  parcela          integer not null,
  valor_parcela    numeric(12, 2) not null,
  vencimento       date not null,
  taxa             numeric(9, 4),      -- %
  lancamento_caixa bigint,
  duplicata        text,
  nf               bigint,
  serie            text,
  pedido           bigint,
  usuario_rsys     integer,
  aviso_rsys       text,
  recebida_em      timestamptz not null default now(),  -- a primeira vez que chegou
  alterada_em      timestamptz not null default now()   -- a última vez que mudou
);
alter table public.cartoes_parcelas enable row level security;

-- O cruzamento procura por loja e vencimento, e pela autorização
create index if not exists cartoes_parcelas_loja_vencimento on public.cartoes_parcelas (loja, vencimento);
create index if not exists cartoes_parcelas_autorizacao on public.cartoes_parcelas (autorizacao) where autorizacao is not null;

-- Só a loja que confiro. O `(select ...)` faz o banco perguntar a lista uma
-- vez por consulta, e não uma vez por linha.
drop policy if exists cartoes_parcelas_leitura on public.cartoes_parcelas;
create policy cartoes_parcelas_leitura on public.cartoes_parcelas
  for select to authenticated
  using (loja = any ((select public.cartoes_lojas_que_confiro())::text[]));

-- O RECEBIMENTO: um lote do Painel, numa transação só.
create or replace function public.cartoes_receber_parcelas(p_parcelas jsonb, p_removidas text[])
returns table (gravadas integer, removidas integer)
language plpgsql security definer set search_path = public as $$
declare
  v_removidas integer;
begin
  insert into public.cartoes_parcelas as t (
    id, loja, empresa, departamento, maquininha_rsys, forma_pagamento, bandeira, tipo,
    autorizacao, data_venda, lancado_em, valor_venda, parcelas, parcela, valor_parcela,
    vencimento, taxa, lancamento_caixa, duplicata, nf, serie, pedido, usuario_rsys, aviso_rsys
  )
  select x.id, x.loja, x.empresa, x.departamento, x.maquininha_rsys, x.forma_pagamento, x.bandeira, x.tipo,
         x.autorizacao, x.data_venda, x.lancado_em, x.valor_venda, x.parcelas, x.parcela, x.valor_parcela,
         x.vencimento, x.taxa, x.lancamento_caixa, x.duplicata, x.nf, x.serie, x.pedido, x.usuario_rsys, x.aviso_rsys
    from jsonb_to_recordset(coalesce(p_parcelas, '[]'::jsonb)) as x (
      id text, loja text, empresa integer, departamento text, maquininha_rsys text,
      forma_pagamento text, bandeira text, tipo text, autorizacao text, data_venda date,
      lancado_em timestamp, valor_venda numeric, parcelas integer, parcela integer,
      valor_parcela numeric, vencimento date, taxa numeric, lancamento_caixa bigint,
      duplicata text, nf bigint, serie text, pedido bigint, usuario_rsys integer, aviso_rsys text
    )
  on conflict (id) do update set
    loja = excluded.loja, empresa = excluded.empresa, departamento = excluded.departamento,
    maquininha_rsys = excluded.maquininha_rsys, forma_pagamento = excluded.forma_pagamento,
    bandeira = excluded.bandeira, tipo = excluded.tipo, autorizacao = excluded.autorizacao,
    data_venda = excluded.data_venda, lancado_em = excluded.lancado_em,
    valor_venda = excluded.valor_venda, parcelas = excluded.parcelas, parcela = excluded.parcela,
    valor_parcela = excluded.valor_parcela, vencimento = excluded.vencimento, taxa = excluded.taxa,
    lancamento_caixa = excluded.lancamento_caixa, duplicata = excluded.duplicata, nf = excluded.nf,
    serie = excluded.serie, pedido = excluded.pedido, usuario_rsys = excluded.usuario_rsys,
    aviso_rsys = excluded.aviso_rsys,
    alterada_em = now()
  -- A parcela igual à guardada não é regravada: `alterada_em` fica onde estava
  where (t.loja, t.empresa, t.departamento, t.maquininha_rsys, t.forma_pagamento, t.bandeira, t.tipo,
         t.autorizacao, t.data_venda, t.lancado_em, t.valor_venda, t.parcelas, t.parcela, t.valor_parcela,
         t.vencimento, t.taxa, t.lancamento_caixa, t.duplicata, t.nf, t.serie, t.pedido, t.usuario_rsys, t.aviso_rsys)
        is distinct from
        (excluded.loja, excluded.empresa, excluded.departamento, excluded.maquininha_rsys, excluded.forma_pagamento,
         excluded.bandeira, excluded.tipo, excluded.autorizacao, excluded.data_venda, excluded.lancado_em,
         excluded.valor_venda, excluded.parcelas, excluded.parcela, excluded.valor_parcela, excluded.vencimento,
         excluded.taxa, excluded.lancamento_caixa, excluded.duplicata, excluded.nf, excluded.serie,
         excluded.pedido, excluded.usuario_rsys, excluded.aviso_rsys);

  delete from public.cartoes_parcelas where id = any (coalesce(p_removidas, '{}'));
  get diagnostics v_removidas = row_count;

  -- "gravadas" conta as recebidas, mudadas ou não: o Painel confere com as que leu
  return query select jsonb_array_length(coalesce(p_parcelas, '[]'::jsonb)), v_removidas;
end;
$$;
-- Ninguém logado grava parcela do RSYS: só a função, com a chave de serviço
revoke all on function public.cartoes_receber_parcelas(jsonb, text[]) from public, anon, authenticated;
grant execute on function public.cartoes_receber_parcelas(jsonb, text[]) to service_role;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: a tabela, a trava de leitura e a gravação só pelo servidor
-- (tudo true), e quantas parcelas há (0 até o Painel mandar)
select
  exists (select 1 from information_schema.tables where table_name = 'cartoes_parcelas') as tabela,
  exists (select 1 from pg_policies where tablename = 'cartoes_parcelas' and policyname = 'cartoes_parcelas_leitura') as leitura_pela_lista,
  not exists (select 1 from pg_policies where tablename = 'cartoes_parcelas' and cmd <> 'SELECT') as ninguem_grava_pela_tela,
  has_function_privilege('service_role', 'public.cartoes_receber_parcelas(jsonb, text[])', 'execute')
    and not has_function_privilege('authenticated', 'public.cartoes_receber_parcelas(jsonb, text[])', 'execute') as gravacao_so_do_servidor,
  (select count(*) from public.cartoes_parcelas) as parcelas;
