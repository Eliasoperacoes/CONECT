-- ============================================================
-- CONFERÊNCIA DE CARTÕES — ETAPA 3: OS EXTRATOS QUE A LOJA SOBE (11/12/2026)
--
-- A loja sobe o extrato do banco ou da maquininha do jeito que baixa hoje
-- (Concil, Pronto, Credmoura). A tela lê o arquivo (`extratosCartao.ts`),
-- mostra quantas linhas leu e, confirmado, grava por aqui:
--
--   · `cartoes_extratos`: um por arquivo — loja, formato, o que cobre
--     (pagamentos, a receber, vendas), o período, quem subiu e quando;
--   · `cartoes_extrato_linhas`: as linhas, já num formato só.
--
-- SUBIR DE NOVO O MESMO PERÍODO SUBSTITUI: o extrato da mesma loja, mesmo
-- formato e mesma maquininha cujo período cabe dentro do novo sai, com as
-- linhas, na mesma transação. Período que só se cruza fica (o cruzamento
-- não conta a mesma linha duas vezes).
--
-- NÃO HÁ NÚMERO DE CARTÃO, nem mascarado: a tabela não tem a coluna, e a
-- gravação só copia os campos abaixo.
--
-- QUEM LÊ, GRAVA E APAGA: quem confere a loja do extrato
-- (`cartoes_lojas_que_confiro`, cartoes-responsaveis.sql), só pelas duas
-- funções daqui. Depende de cartoes-responsaveis.sql. Pode ser executado
-- mais de uma vez.
-- ============================================================

create table if not exists public.cartoes_extratos (
  id               uuid primary key default gen_random_uuid(),
  loja             text not null check (loja = any (public.cartoes_todas_as_lojas())),
  formato          text not null check (formato in ('concil', 'concil_cancelamentos', 'pronto', 'pronto_pagamentos', 'sipag', 'credmoura', 'cielo')),
  cobre            text not null check (cobre in ('pagamentos', 'a_receber', 'vendas', 'cancelamentos')),
  por_venda        boolean not null default false,  -- cada linha é a venda inteira (Credmoura)
  adquirente       text not null,
  estabelecimentos text not null,                   -- as maquininhas do arquivo, em ordem
  inicio           date not null,
  fim              date not null check (fim >= inicio),
  arquivo          text not null,
  linhas           integer not null,
  enviado_por      text references public.colaboradores(id) on delete set null,
  enviado_por_nome text,
  enviado_em       timestamptz not null default now()
);
alter table public.cartoes_extratos enable row level security;
create index if not exists cartoes_extratos_loja on public.cartoes_extratos (loja, inicio);

create table if not exists public.cartoes_extrato_linhas (
  extrato_id      uuid not null references public.cartoes_extratos(id) on delete cascade,
  ordem           integer not null,
  loja            text not null,  -- a do extrato: a leitura filtra por ela sem juntar tabela
  data_venda      date not null,
  data_pagamento  date,
  estabelecimento text not null,
  terminal        text,
  bandeira        text,
  tipo            text,
  nsu             text,
  autorizacao     text,
  parcela         integer,
  parcelas        integer,
  valor_bruto     numeric(12, 2),
  taxa            numeric(9, 4),
  valor_liquido   numeric(12, 2),
  evento          text,
  primary key (extrato_id, ordem)
);
alter table public.cartoes_extrato_linhas enable row level security;
create index if not exists cartoes_extrato_linhas_loja on public.cartoes_extrato_linhas (loja, data_venda);

-- Só a loja que confiro (a lista uma vez por consulta, e não por linha)
drop policy if exists cartoes_extratos_leitura on public.cartoes_extratos;
create policy cartoes_extratos_leitura on public.cartoes_extratos
  for select to authenticated
  using (loja = any ((select public.cartoes_lojas_que_confiro())::text[]));

drop policy if exists cartoes_extrato_linhas_leitura on public.cartoes_extrato_linhas;
create policy cartoes_extrato_linhas_leitura on public.cartoes_extrato_linhas
  for select to authenticated
  using (loja = any ((select public.cartoes_lojas_que_confiro())::text[]));

-- GRAVAR UM EXTRATO, substituindo o mesmo período da mesma maquininha
create or replace function public.cartoes_gravar_extrato(p_extrato jsonb, p_linhas jsonb)
returns table (extrato uuid, substituidos integer)
language plpgsql security definer set search_path = public as $$
declare
  v_loja    text := p_extrato->>'loja';
  v_formato text := p_extrato->>'formato';
  v_estab   text := p_extrato->>'estabelecimentos';
  v_inicio  date := (p_extrato->>'inicio')::date;
  v_fim     date := (p_extrato->>'fim')::date;
  v_linhas  integer := jsonb_array_length(coalesce(p_linhas, '[]'::jsonb));
  v_id      uuid;
  v_sub     integer;
begin
  if v_loja is null or not (v_loja = any (public.cartoes_lojas_que_confiro())) then
    raise exception 'Você não confere os cartões de %', coalesce(v_loja, 'loja nenhuma') using errcode = '42501';
  end if;
  if v_linhas = 0 then
    raise exception 'O extrato não tem nenhuma linha';
  end if;
  if v_linhas > 20000 then
    raise exception 'Extrato com % linhas: o limite é 20.000 — suba por partes', v_linhas;
  end if;

  delete from public.cartoes_extratos e
   where e.loja = v_loja and e.formato = v_formato and e.estabelecimentos = v_estab
     and e.inicio >= v_inicio and e.fim <= v_fim;
  get diagnostics v_sub = row_count;

  insert into public.cartoes_extratos
    (loja, formato, cobre, por_venda, adquirente, estabelecimentos, inicio, fim, arquivo, linhas, enviado_por, enviado_por_nome)
  values
    (v_loja, v_formato, p_extrato->>'cobre', coalesce((p_extrato->>'por_venda')::boolean, false),
     p_extrato->>'adquirente', v_estab, v_inicio, v_fim, left(coalesce(p_extrato->>'arquivo', ''), 200), v_linhas,
     public.meu_colaborador_id(),
     (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()))
  returning id into v_id;

  insert into public.cartoes_extrato_linhas
    (extrato_id, ordem, loja, data_venda, data_pagamento, estabelecimento, terminal, bandeira, tipo, nsu,
     autorizacao, parcela, parcelas, valor_bruto, taxa, valor_liquido, evento)
  select v_id, l.ordem, v_loja,
         (l.linha->>'data_venda')::date, (l.linha->>'data_pagamento')::date, l.linha->>'estabelecimento',
         l.linha->>'terminal', l.linha->>'bandeira', l.linha->>'tipo', l.linha->>'nsu', l.linha->>'autorizacao',
         (l.linha->>'parcela')::integer, (l.linha->>'parcelas')::integer, (l.linha->>'valor_bruto')::numeric,
         (l.linha->>'taxa')::numeric, (l.linha->>'valor_liquido')::numeric, l.linha->>'evento'
    from jsonb_array_elements(p_linhas) with ordinality as l (linha, ordem);

  return query select v_id, v_sub;
end;
$$;
revoke all on function public.cartoes_gravar_extrato(jsonb, jsonb) from public, anon;
grant execute on function public.cartoes_gravar_extrato(jsonb, jsonb) to authenticated;

-- APAGAR UM EXTRATO (subiu na loja errada, arquivo errado), com as linhas
create or replace function public.cartoes_apagar_extrato(p_extrato uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.cartoes_extratos e
   where e.id = p_extrato and e.loja = any (public.cartoes_lojas_que_confiro());
  if not found then
    raise exception 'Extrato não encontrado, ou de uma loja que você não confere' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.cartoes_apagar_extrato(uuid) from public, anon;
grant execute on function public.cartoes_apagar_extrato(uuid) to authenticated;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: as duas tabelas, as travas de leitura, nenhuma regra de
-- escrita direta, as duas funções (tudo true), e quantos extratos há (0)
select
  exists (select 1 from information_schema.tables where table_name = 'cartoes_extratos')
    and exists (select 1 from information_schema.tables where table_name = 'cartoes_extrato_linhas') as tabelas,
  (select count(*) from pg_policies where tablename in ('cartoes_extratos', 'cartoes_extrato_linhas') and cmd = 'SELECT') = 2 as leitura_pela_lista,
  not exists (select 1 from pg_policies where tablename in ('cartoes_extratos', 'cartoes_extrato_linhas') and cmd <> 'SELECT') as ninguem_grava_direto,
  exists (select 1 from pg_proc where proname = 'cartoes_gravar_extrato')
    and exists (select 1 from pg_proc where proname = 'cartoes_apagar_extrato') as funcoes_da_tela,
  (select count(*) from public.cartoes_extratos) as extratos;
