-- ============================================================
-- CONFERÊNCIA DE CARTÕES — CONCLUIR A CONFERÊNCIA (18/12/2026)
--
-- Pedido do Elias (17/12/2026): a conferência é o extrato. A loja dá
-- ciência às divergências dele, uma a uma ou em lote; com todas fechadas,
-- "Concluir conferência" guarda um relatório que não muda mais (quem deu
-- ciência a cada uma, e quando), para imprimir ou baixar em .xlsx.
--
--   1. cartoes_conferencias: a conferência concluída — o cabeçalho do
--      extrato (cópia: apagado o extrato, ela fica) e o relatório.
--   2. Na divergência, `extratos` (de que extratos ela é) e
--      `conferencia_id` (a conferência concluída em que entrou).
--   3. cartoes_cruzar anota os extratos: os das linhas da divergência; na
--      "só no RSYS", os que cobrem o vencimento (inicio+5 a fim-5). A que
--      recebeu ciência e não foi concluída acompanha o extrato que subir
--      de novo no lugar do antigo.
--   4. cartoes_andamento_dos_extratos(): por extrato, quantas são dele,
--      quantas abertas, se o cruzamento já rodou com ele e a conclusão.
--   5. cartoes_concluir_conferencia(extrato): só com todas fechadas e o
--      cruzamento em dia; uma vez por extrato.
--
-- No fim cruza as cinco lojas: é o que preenche os extratos das abertas
-- de hoje. O MESMO TEXTO das funções está em cartoes-cruzamento.sql (um
-- teste confere). Depende de cartoes-ciencia.sql. Pode rodar de novo.
-- ============================================================

create table if not exists public.cartoes_conferencias (
  id                 bigint generated always as identity primary key,
  extrato_id         uuid references public.cartoes_extratos(id) on delete set null,
  loja               text not null,
  formato            text not null,
  adquirente         text not null,
  estabelecimentos   text not null,
  inicio             date not null,
  fim                date not null,
  arquivo            text not null,
  linhas             integer not null,
  enviado_por_nome   text,
  enviado_em         timestamptz not null,
  concluida_em       timestamptz not null default now(),
  concluida_por      text references public.colaboradores(id) on delete set null,
  concluida_por_nome text,
  relatorio          jsonb not null   -- {casadas, divergencias: [o retrato de cada uma, fechada]}
);
alter table public.cartoes_conferencias enable row level security;
create unique index if not exists cartoes_conferencias_extrato on public.cartoes_conferencias (extrato_id);
create index if not exists cartoes_conferencias_loja on public.cartoes_conferencias (loja, concluida_em);

alter table public.cartoes_divergencias add column if not exists extratos uuid[] not null default '{}';
alter table public.cartoes_divergencias add column if not exists conferencia_id bigint references public.cartoes_conferencias(id) on delete set null;
create index if not exists cartoes_divergencias_extratos on public.cartoes_divergencias using gin (extratos);

drop policy if exists cartoes_conferencias_leitura on public.cartoes_conferencias;
create policy cartoes_conferencias_leitura on public.cartoes_conferencias
  for select to authenticated
  using (loja = any ((select public.cartoes_lojas_que_confiro())::text[]));

create or replace function public.cartoes_cruzar(p_loja text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_comeco timestamptz := clock_timestamp();
  v_novos  integer;
  v_volta  integer := 0;
  v_rsys_desde date;
begin
  -- Dois cruzamentos da mesma loja ao mesmo tempo: o segundo espera
  perform pg_advisory_xact_lock(hashtext('cartoes_cruzar'), hashtext(p_loja));

  delete from public.cartoes_pares where loja = p_loja;
  drop table if exists cz_nomes, cz_linhas, cz_cobertura, cz_parcelas, cz_cand, cz_achados, cz_confirmar, cz_conf, cz_cand4, cz_div;

  -- Os apelidos da loja, já no formato de comparar. No RSYS, o mesmo nome
  -- pode ser de duas maquininhas, cada uma de uma empresa: uma linha por empresa
  create temp table cz_nomes on commit drop as
  select distinct on (lado, nome_norm, empresa) maquininha, nome, lado, nome_norm, empresa
    from (select m.id as maquininha, m.nome, 'extrato'::text as lado, public.cartoes_nome(n) as nome_norm, null::integer as empresa
            from public.cartoes_maquininhas m, unnest(m.no_extrato) n where m.loja = p_loja
          union all
          select m.id, m.nome, 'rsys', public.cartoes_nome(n), m.empresa
            from public.cartoes_maquininhas m, unnest(m.no_rsys) n where m.loja = p_loja) x
   where nome_norm is not null
   order by lado, nome_norm, empresa, maquininha;

  -- As linhas dos extratos da loja
  create temp table cz_linhas on commit drop as
  select l.extrato_id, l.ordem, e.cobre, e.por_venda, e.inicio, e.fim, e.enviado_em, e.arquivo,
         l.data_venda, l.data_pagamento, l.estabelecimento, l.nsu, l.autorizacao,
         public.cartoes_autorizacao(l.autorizacao) as aut,
         right(public.cartoes_autorizacao(l.autorizacao), 6) as aut6,
         public.cartoes_faixa_do_valor(l.valor_bruto, l.valor_liquido) as faixa,
         l.parcela, l.parcelas, l.valor_bruto, l.valor_liquido,
         n.maquininha, coalesce(n.nome, l.estabelecimento) as maquininha_nome,
         m.marca,
         -- A marca entra na chave só quando há: a das linhas comuns não muda
         -- (é por ela que o par confirmado e a divergência são achados de novo)
         concat_ws('|', public.cartoes_nome(l.estabelecimento), to_char(l.data_venda, 'YYYY-MM-DD'),
                   coalesce(l.nsu, ''), coalesce(public.cartoes_autorizacao(l.autorizacao), ''),
                   coalesce(l.parcela::text, '') || '/' || coalesce(l.parcelas::text, ''),
                   coalesce(l.valor_bruto, l.valor_liquido)::text, m.marca) as chave,
         null::text as situacao
    from public.cartoes_extrato_linhas l
    join public.cartoes_extratos e on e.id = l.extrato_id
    -- A LINHA QUE NÃO É DINHEIRO ENTRANDO (extratosCartao.ts, EVENTO_*): a
    -- cancelada (o relatório de cancelamentos do Concil, o débito da Sipag)
    -- e a recusada (o Pronto não creditou)
    cross join lateral (select case when e.cobre = 'cancelamentos' or upper(btrim(l.evento)) = 'CANCELAMENTO' then 'cancelada'
                                    when upper(btrim(l.evento)) = 'RECUSADO' then 'recusada' end as marca) m
    left join cz_nomes n on n.lado = 'extrato' and n.nome_norm = public.cartoes_nome(l.estabelecimento)
   where l.loja = p_loja;

  -- O que cada extrato cobre, por maquininha — antes de tirar as repetidas
  create temp table cz_cobertura on commit drop as
  select distinct extrato_id, maquininha, cobre, inicio, fim from cz_linhas where maquininha is not null;

  -- A mesma linha em dois extratos que se cruzam conta uma vez: a do mais novo
  delete from cz_linhas a using cz_linhas b
   where a.chave = b.chave and a.extrato_id <> b.extrato_id
     and (b.enviado_em, b.extrato_id::text) > (a.enviado_em, a.extrato_id::text);

  -- As parcelas da loja. Vencimento absurdo (ano 5202) não entra (seção 3.3).
  -- (o nome do RSYS é comparado uma vez por nome, e não uma vez por parcela)
  create temp table cz_parcelas on commit drop as
  -- O nome que é de duas maquininhas: vence a da empresa da parcela, depois
  -- a sem empresa, depois a cadastrada antes
  with nomes_rsys as (
    select x.maquininha_rsys, x.empresa, n.maquininha, n.nome
      from (select distinct q.maquininha_rsys, q.empresa from public.cartoes_parcelas q where q.loja = p_loja) x
      left join lateral (select k.maquininha, k.nome from cz_nomes k
                          where k.lado = 'rsys' and k.nome_norm = public.cartoes_nome(x.maquininha_rsys)
                          order by k.empresa is not distinct from x.empresa desc, k.empresa is null desc, k.maquininha
                          limit 1) n on true
  )
  select p.id, p.empresa::text || '-' || coalesce(p.lancamento_caixa::text, p.id) as venda,
         a.aut, right(a.aut, 6) as aut6,
         p.data_venda, p.parcelas, p.parcela, p.valor_parcela, p.valor_venda, p.vencimento,
         n.maquininha, coalesce(n.nome, p.maquininha_rsys) as maquininha_nome,
         false as usada
    from public.cartoes_parcelas p
    cross join lateral (select public.cartoes_autorizacao(p.autorizacao) as aut) a
    left join nomes_rsys n on n.maquininha_rsys = p.maquininha_rsys and n.empresa = p.empresa
   where p.loja = p_loja
     and coalesce(p.aviso_rsys, '') <> 'Vencimento inválido' and p.vencimento < date '2100-01-01';
  create index on cz_parcelas (venda);
  create index on cz_parcelas (aut);
  create index on cz_parcelas (aut6);
  create index on cz_parcelas (id);
  create index on cz_parcelas (maquininha, parcelas, valor_parcela);
  -- Tabela temporária nasce sem estatística: sem isto o banco escolhe mal o caminho
  analyze cz_parcelas;
  analyze cz_linhas;

  create temp table cz_achados (extrato_id uuid, ordem integer, venda text, tipo text, parcela_id text) on commit drop;
  -- pergunta: "É a mesma venda?" (passo 4), e não a escolha entre candidatos
  create temp table cz_confirmar (extrato_id uuid, ordem integer, parcela_id text, pergunta boolean not null default false) on commit drop;

  -- A cancelada e a recusada não casam com nada nem são "só no extrato".
  -- A parcela da recusada, sem par, fica "só no RSYS": o dinheiro não veio.
  update cz_linhas set situacao = marca where marca is not null;
  -- O crédito que um cancelamento desfez: a Sipag põe a parcela paga (C) e,
  -- no mesmo arquivo, o débito dela (D). Os dois juntos não são dinheiro.
  update cz_linhas l set situacao = 'cancelada'
    from cz_linhas c
   where c.marca = 'cancelada' and l.marca is null and l.situacao is null
     and c.aut is not null and l.aut = c.aut
     and public.cartoes_nome(l.estabelecimento) = public.cartoes_nome(c.estabelecimento)
     and l.data_venda = c.data_venda
     and l.parcela is not distinct from c.parcela and l.parcelas is not distinct from c.parcelas
     and coalesce(l.valor_bruto, l.valor_liquido) = coalesce(c.valor_bruto, c.valor_liquido);

  -- 0. Os pares que alguém já confirmou. Com outra autorização no RSYS (a
  --    pessoa respondeu "é a mesma venda" à pergunta do passo 4), não é par:
  --    é "Autorização divergente", até o RSYS ser corrigido.
  create temp table cz_conf on commit drop as
  select distinct l.extrato_id, l.ordem, p.id as parcela_id, p.venda,
         coalesce(l.aut is not null and p.aut is not null and p.aut6 <> l.aut6, false) as aut_divergente
    from public.cartoes_pares_confirmados c
    join cz_linhas l on l.chave = c.chave_linha
    join cz_parcelas p1 on p1.id = c.parcela_id
    join cz_parcelas p on p.id = p1.id or (l.por_venda and p.venda = p1.venda)
   where c.loja = p_loja;
  insert into public.cartoes_pares (loja, extrato_id, ordem, parcela_id, como)
  select p_loja, c.extrato_id, c.ordem, c.parcela_id, 'confirmado' from cz_conf c where not c.aut_divergente;
  insert into cz_achados (extrato_id, ordem, venda, tipo, parcela_id)
  select c.extrato_id, c.ordem, c.venda, 'autorizacao_divergente', c.parcela_id from cz_conf c where c.aut_divergente;
  update cz_linhas l set situacao = 'par'
   where exists (select 1 from public.cartoes_pares x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_linhas l set situacao = 'divergencia'
   where l.situacao is null and exists (select 1 from cz_achados x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_parcelas p set usada = true
    from public.cartoes_pares x where x.loja = p_loja and x.parcela_id = p.id and not p.usada;
  update cz_parcelas p set usada = true
    from cz_achados x where x.parcela_id = p.id and not p.usada;

  -- C. A VENDA QUE A MAQUININHA CANCELOU e o RSYS ainda tem: "Cancelada na
  --    maquininha" — cancelar no RSYS (Elias, 16/12/2026). A linha cancelada
  --    procura a parcela de mesmo número pela autorização, como a regra 1,
  --    e só quando acha uma venda só. Sem autorização não procura: pelo
  --    valor, um débito qualquer da maquininha apontaria a venda errada.
  --    O RSYS sem a parcela: nada — os dois lados cancelaram.
  insert into cz_achados (extrato_id, ordem, venda, tipo, parcela_id)
  with achadas as (
    select distinct l.extrato_id, l.ordem, p.venda, p.id as parcela_id
      from cz_linhas l
      join cz_parcelas p on p.aut = l.aut or (p.aut6 = l.aut6 and (length(p.aut) > 6 or length(l.aut) > 6))
     where l.marca = 'cancelada' and l.aut is not null and not p.usada
       and (l.maquininha is null or p.maquininha is not distinct from l.maquininha)
       and (l.parcela is null or p.parcela = l.parcela)
       and abs(p.data_venda - l.data_venda) <= 60
  ), uma_venda as (
    select extrato_id, ordem from achadas group by extrato_id, ordem having count(distinct venda) = 1
  )
  select a.extrato_id, a.ordem, a.venda, 'cancelada_na_maquininha', a.parcela_id
    from achadas a join uma_venda u on u.extrato_id = a.extrato_id and u.ordem = a.ordem;

  -- 1. PELA AUTORIZAÇÃO. Cada (linha, venda) achada recebe um resultado:
  --    casa · valor diferente · parcelas diferentes · maquininha trocada,
  --    ou nada (autorização repetida por acaso: segue para a regra 2).
  create temp table cz_cand on commit drop as
  with achadas as (
    select l.extrato_id, l.ordem, p.venda, 1 as nivel
      from cz_linhas l join cz_parcelas p on p.aut = l.aut
     where l.situacao is null and l.aut is not null and not p.usada
       and abs(p.data_venda - l.data_venda) <= 60
    union all
    select l.extrato_id, l.ordem, p.venda, 2
      from cz_linhas l join cz_parcelas p on p.aut6 = l.aut6
     where l.situacao is null and l.aut is not null and not p.usada
       and (length(p.aut) > 6 or length(l.aut) > 6)
       and abs(p.data_venda - l.data_venda) <= 60
  ), por_venda as (
    select extrato_id, ordem, venda, min(nivel) as nivel,
           min(min(nivel)) over (partition by extrato_id, ordem) as melhor
      from achadas group by 1, 2, 3
  ), melhor_nivel as (
    select * from por_venda where nivel = melhor
  ), avaliadas as (
    select c.extrato_id, c.ordem, c.venda, a.id as alvo,
           (l.maquininha is null or v.maquininha is not distinct from l.maquininha) as mesma_maquininha,
           (v.parcelas = l.parcelas) as mesmas_parcelas,
           case when l.por_venda then coalesce(v.valor_venda <@ l.faixa, false)
                else coalesce(a.valor_parcela <@ l.faixa, false) end as valor_ok,
           (l.por_venda or a.id is not null) as tem_alvo
      from melhor_nivel c
      join cz_linhas l on l.extrato_id = c.extrato_id and l.ordem = c.ordem
      cross join lateral (select max(p.maquininha) as maquininha, max(p.parcelas) as parcelas, max(p.valor_venda) as valor_venda
                            from cz_parcelas p where p.venda = c.venda) v
      left join lateral (select p.id, p.valor_parcela from cz_parcelas p
                          where not l.por_venda and p.venda = c.venda and not p.usada and p.parcela = l.parcela
                          order by p.id limit 1) a on true
  ), resultados as (
    select a.extrato_id, a.ordem, a.venda, a.alvo,
           case when mesma_maquininha and mesmas_parcelas and tem_alvo and valor_ok then 'casa'
                when mesma_maquininha and mesmas_parcelas and tem_alvo then 'valor_diferente'
                when mesma_maquininha and not mesmas_parcelas then 'parcelas_diferentes'
                when not mesma_maquininha and mesmas_parcelas and tem_alvo and valor_ok then 'maquininha_trocada'
           end as resultado
      from avaliadas a
  ), priorizados as (
    select r.*, case resultado when 'casa' then 1 when 'valor_diferente' then 2
                               when 'parcelas_diferentes' then 3 else 4 end as prioridade
      from resultados r where resultado is not null
  ), so_o_melhor as (
    -- Fica só o melhor resultado de cada linha
    select p.*, min(prioridade) over (partition by extrato_id, ordem) as melhor from priorizados p
  )
  -- Quantas vendas a linha ainda tem, e quantas linhas "casam" com a mesma parcela (ou venda)
  select extrato_id, ordem, venda, alvo, resultado,
         count(*) over (partition by extrato_id, ordem) as n_linha,
         count(*) filter (where resultado = 'casa') over (partition by coalesce(alvo, venda)) as n_casa
    from so_o_melhor where prioridade = melhor;

  -- Uma venda só para a linha, e a linha a única a querer aquela parcela: par
  insert into public.cartoes_pares (loja, extrato_id, ordem, parcela_id, como)
  select p_loja, c.extrato_id, c.ordem, c.alvo, 'autorizacao'
    from cz_cand c
   where c.resultado = 'casa' and c.n_linha = 1 and c.n_casa = 1 and c.alvo is not null
  union all
  select p_loja, c.extrato_id, c.ordem, p.id, 'autorizacao'
    from cz_cand c
    join cz_parcelas p on p.venda = c.venda and not p.usada
   where c.resultado = 'casa' and c.n_linha = 1 and c.n_casa = 1 and c.alvo is null;

  -- A mesma venda com algo diferente: a divergência, e a parcela não vira "só no RSYS"
  insert into cz_achados (extrato_id, ordem, venda, tipo, parcela_id)
  select c.extrato_id, c.ordem, c.venda, c.resultado, p.id
    from cz_cand c
    join cz_linhas l on l.extrato_id = c.extrato_id and l.ordem = c.ordem
    join cz_parcelas p on p.venda = c.venda
                      and (c.resultado = 'parcelas_diferentes' or l.por_venda or p.id = c.alvo)
   where c.resultado <> 'casa' and c.n_linha = 1;

  -- Mais de uma venda possível: a pessoa escolhe
  insert into cz_confirmar (extrato_id, ordem, parcela_id)
  select c.extrato_id, c.ordem,
         coalesce(c.alvo, (select min(p.id) from cz_parcelas p where p.venda = c.venda))
    from cz_cand c
   where c.n_linha > 1 or (c.resultado = 'casa' and c.n_casa > 1);

  update cz_linhas l set situacao = 'par'
   where l.situacao is null and exists (select 1 from public.cartoes_pares x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_linhas l set situacao = 'divergencia'
   where l.situacao is null and exists (select 1 from cz_achados x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_linhas l set situacao = 'confirmar'
   where l.situacao is null and exists (select 1 from cz_confirmar x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_parcelas p set usada = true
    from public.cartoes_pares x where x.loja = p_loja and x.parcela_id = p.id and not p.usada;
  update cz_parcelas p set usada = true
    from cz_achados x where x.parcela_id = p.id and not p.usada;

  -- 2. SEM AUTORIZAÇÃO (ou ela não achou nada). Em voltas: o par resolvido
  --    numa volta pode deixar outro sem concorrente na seguinte.
  loop
    v_volta := v_volta + 1;
    drop table if exists cz_cand2;
    create temp table cz_cand2 on commit drop as
    with achadas as (
      -- A linha é uma parcela: a parcela de mesma maquininha, parcelas e valor
      select l.extrato_id, l.ordem, p.venda, p.id as parcela_id, (p.parcela = l.parcela) as mesmo_numero
        from cz_linhas l
        join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
                          and p.valor_parcela between lower(l.faixa) and upper(l.faixa)
       where l.situacao is null and not l.por_venda and not p.usada
         and (l.aut is null or p.aut is null)
         and case when l.data_pagamento is not null then abs(l.data_pagamento - p.vencimento) <= 5
                  else abs(p.data_venda - l.data_venda) <= 3 end
      union all
      -- A linha é a venda inteira (Credmoura): a venda de mesmo total
      select distinct l.extrato_id, l.ordem, p.venda, null, true
        from cz_linhas l
        join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
       where l.situacao is null and l.por_venda and not p.usada
         and (l.aut is null or p.aut is null)
         and p.valor_venda <@ l.faixa
         and abs(p.data_venda - l.data_venda) <= 3
    ), desempate as (
      -- Entre os candidatos, o de mesmo número de parcela (9/10 com 9/10) desempata
      select distinct a.extrato_id, a.ordem, a.venda, a.parcela_id, a.mesmo_numero,
             bool_or(a.mesmo_numero) over (partition by a.extrato_id, a.ordem) as algum_mesmo
        from achadas a
    )
    select extrato_id, ordem, venda, parcela_id,
           count(*) over (partition by extrato_id, ordem) as n_linha,
           count(*) over (partition by coalesce(parcela_id, venda)) as n_alvo
      from desempate where mesmo_numero or not algum_mesmo;

    insert into public.cartoes_pares (loja, extrato_id, ordem, parcela_id, como)
    select p_loja, c.extrato_id, c.ordem, c.parcela_id, 'valor'
      from cz_cand2 c
     where c.n_linha = 1 and c.n_alvo = 1 and c.parcela_id is not null
    union all
    select p_loja, c.extrato_id, c.ordem, p.id, 'valor'
      from cz_cand2 c
      join cz_parcelas p on p.venda = c.venda and not p.usada
     where c.n_linha = 1 and c.n_alvo = 1 and c.parcela_id is null;
    get diagnostics v_novos = row_count;

    update cz_linhas l set situacao = 'par'
     where l.situacao is null and exists (select 1 from public.cartoes_pares x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
    update cz_parcelas p set usada = true
      from public.cartoes_pares x where x.loja = p_loja and x.parcela_id = p.id and not p.usada;

    exit when v_novos = 0 or v_volta >= 5;
  end loop;

  -- 3. Quem sobrou com candidato: "Confirmar par"
  insert into cz_confirmar (extrato_id, ordem, parcela_id)
  select c.extrato_id, c.ordem, coalesce(c.parcela_id, (select min(p.id) from cz_parcelas p where p.venda = c.venda))
    from cz_cand2 c
    join cz_linhas l on l.extrato_id = c.extrato_id and l.ordem = c.ordem
   where l.situacao is null;
  update cz_linhas l set situacao = 'confirmar'
   where l.situacao is null and exists (select 1 from cz_confirmar x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  -- O candidato de um "Confirmar par" não é "só no RSYS"
  update cz_parcelas p set usada = true
    from (select distinct q.venda from cz_confirmar x join cz_parcelas q on q.id = x.parcela_id) v
   where p.venda = v.venda and not p.usada;

  -- 4. A MESMA VENDA COM OUTRA AUTORIZAÇÃO. Sobrou a linha com autorização
  --    e, do lado do RSYS, a parcela de mesma maquininha, parcelas, valor e
  --    vencimento — com outra autorização (Pirassununga, 17/12/2026). Só
  --    sobre as sobras, para não tirar o par de ninguém, e só com um
  --    candidato de cada lado; na dúvida, ficam "só no extrato" e "só no
  --    RSYS", como antes. Não é par:
  --    · autorizações parecidas (até 3 caracteres diferentes): digitada
  --      errada no RSYS — "Autorização divergente", para corrigir;
  --    · nada parecidas: o cruzamento não decide — pergunta "É a mesma
  --      venda?". "Sim" volta pelo passo 0 como "Autorização divergente";
  --      "Não é" fica em cartoes_pares_recusados e não é sugerida de novo.
  create temp table cz_cand4 on commit drop as
  with achadas as (
    select l.extrato_id, l.ordem, p.venda, p.id as parcela_id, (p.parcela = l.parcela) as mesmo_numero,
           public.cartoes_distancia(l.aut, p.aut) <= 3 as parecida
      from cz_linhas l
      join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
                        and p.valor_parcela between lower(l.faixa) and upper(l.faixa)
     where l.situacao is null and not l.por_venda and not p.usada
       and l.aut is not null and p.aut is not null and p.aut6 <> l.aut6
       and case when l.data_pagamento is not null then abs(l.data_pagamento - p.vencimento) <= 5
                else abs(p.data_venda - l.data_venda) <= 3 end
       and not exists (select 1 from public.cartoes_pares_recusados r join cz_parcelas q on q.id = r.parcela_id
                        where r.loja = p_loja and r.chave_linha = l.chave and q.venda = p.venda)
    union all
    select distinct l.extrato_id, l.ordem, p.venda, null, true, public.cartoes_distancia(l.aut, p.aut) <= 3
      from cz_linhas l
      join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
     where l.situacao is null and l.por_venda and not p.usada
       and l.aut is not null and p.aut is not null and p.aut6 <> l.aut6
       and p.valor_venda <@ l.faixa
       and abs(p.data_venda - l.data_venda) <= 3
       and not exists (select 1 from public.cartoes_pares_recusados r join cz_parcelas q on q.id = r.parcela_id
                        where r.loja = p_loja and r.chave_linha = l.chave and q.venda = p.venda)
  ), desempate as (
    select distinct a.extrato_id, a.ordem, a.venda, a.parcela_id, a.mesmo_numero, a.parecida,
           bool_or(a.mesmo_numero) over (partition by a.extrato_id, a.ordem) as algum_mesmo
      from achadas a
  )
  select extrato_id, ordem, venda, parcela_id, parecida,
         count(*) over (partition by extrato_id, ordem) as n_linha,
         count(*) over (partition by coalesce(parcela_id, venda)) as n_alvo
    from desempate where mesmo_numero or not algum_mesmo;

  insert into cz_achados (extrato_id, ordem, venda, tipo, parcela_id)
  select c.extrato_id, c.ordem, c.venda, 'autorizacao_divergente', coalesce(c.parcela_id, p.id)
    from cz_cand4 c
    left join cz_parcelas p on c.parcela_id is null and p.venda = c.venda and not p.usada
   where c.n_linha = 1 and c.n_alvo = 1 and c.parecida;
  insert into cz_confirmar (extrato_id, ordem, parcela_id, pergunta)
  select c.extrato_id, c.ordem, coalesce(c.parcela_id, (select min(p.id) from cz_parcelas p where p.venda = c.venda)), true
    from cz_cand4 c
   where c.n_linha = 1 and c.n_alvo = 1 and not c.parecida;
  update cz_linhas l set situacao = 'divergencia'
   where l.situacao is null and exists (select 1 from cz_achados x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_linhas l set situacao = 'confirmar'
   where l.situacao is null and exists (select 1 from cz_confirmar x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_parcelas p set usada = true
    from cz_achados x where x.parcela_id = p.id and not p.usada;
  update cz_parcelas p set usada = true
    from (select distinct q.venda from cz_confirmar x join cz_parcelas q on q.id = x.parcela_id where x.pergunta) v
   where p.venda = v.venda and not p.usada;

  -- ─── As divergências desta volta, pelo conteúdo ───
  -- extratos: de que extratos ela é (a conferência é o extrato, Elias 17/12/2026)
  create temp table cz_div (chave text primary key, tipo text, maquininha text, dia date,
                            rsys jsonb, extrato jsonb, candidatos jsonb, extratos uuid[]) on commit drop;

  -- A mesma venda, com algo diferente — uma por venda, com todas as linhas
  insert into cz_div
  select a.tipo || ':' || a.venda, a.tipo,
         min(l.maquininha_nome), min(p.data_venda),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.vencimento, q.id)
            from public.cartoes_parcelas q where q.id in (select x.parcela_id from cz_achados x where x.tipo = a.tipo and x.venda = a.venda)),
         (select jsonb_agg(public.cartoes_linha_em_json(m, l2.arquivo) order by m.data_pagamento, m.parcela, m.ordem)
            from public.cartoes_extrato_linhas m join cz_linhas l2 on l2.extrato_id = m.extrato_id and l2.ordem = m.ordem
           where (m.extrato_id, m.ordem) in (select x.extrato_id, x.ordem from cz_achados x where x.tipo = a.tipo and x.venda = a.venda)),
         '[]'::jsonb,
         array_agg(distinct a.extrato_id order by a.extrato_id)
    from cz_achados a
    join cz_linhas l on l.extrato_id = a.extrato_id and l.ordem = a.ordem
    join cz_parcelas p on p.id = a.parcela_id
   group by a.tipo, a.venda;

  -- Confirmar par (ou "É a mesma venda?") — uma por linha, com os candidatos
  insert into cz_div
  select t.tipo || ':' || l.chave, t.tipo, l.maquininha_nome, l.data_venda,
         '[]'::jsonb,
         jsonb_build_array(public.cartoes_linha_em_json(m, l.arquivo)),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.data_venda, q.id)
            from public.cartoes_parcelas q where q.id in (select x.parcela_id from cz_confirmar x
                                                            where x.extrato_id = l.extrato_id and x.ordem = l.ordem)),
         array[l.extrato_id]
    from cz_linhas l
    join public.cartoes_extrato_linhas m on m.extrato_id = l.extrato_id and m.ordem = l.ordem
    cross join lateral (select case when bool_or(x.pergunta) then 'mesma_venda' else 'confirmar_par' end as tipo
                          from cz_confirmar x where x.extrato_id = l.extrato_id and x.ordem = l.ordem) t
   where l.situacao = 'confirmar'
  on conflict (chave) do nothing;

  -- Só no extrato — a linha de maquininha conhecida que não achou par,
  -- paga (ou vendida) depois do começo do que o RSYS mandou, com 5 dias de folga
  select min(p.vencimento) into v_rsys_desde from cz_parcelas p;
  insert into cz_div
  select 'so_extrato:' || l.chave, 'so_extrato', l.maquininha_nome, l.data_venda,
         '[]'::jsonb, jsonb_build_array(public.cartoes_linha_em_json(m, l.arquivo)), '[]'::jsonb,
         array[l.extrato_id]
    from cz_linhas l
    join public.cartoes_extrato_linhas m on m.extrato_id = l.extrato_id and m.ordem = l.ordem
   where l.situacao is null and l.maquininha is not null
     and coalesce(l.data_pagamento, l.data_venda) >= v_rsys_desde + 5
  on conflict (chave) do nothing;

  -- Só no RSYS — dentro do que algum extrato cobre: a parcela (pagamentos,
  -- a receber) pelo vencimento; a venda (extrato de vendas) pela data dela
  insert into cz_div
  select 'so_rsys:' || p.id, 'so_rsys', p.maquininha_nome, p.data_venda,
         (select jsonb_build_array(public.cartoes_parcela_em_json(q)) from public.cartoes_parcelas q where q.id = p.id),
         '[]'::jsonb, '[]'::jsonb,
         (select array_agg(distinct c.extrato_id order by c.extrato_id) from cz_cobertura c
           where c.maquininha = p.maquininha and c.cobre in ('pagamentos', 'a_receber')
             and p.vencimento between c.inicio + 5 and c.fim - 5)
    from cz_parcelas p
   where not p.usada and p.maquininha is not null
     and exists (select 1 from cz_cobertura c
                  where c.maquininha = p.maquininha and c.cobre in ('pagamentos', 'a_receber')
                    and p.vencimento between c.inicio + 5 and c.fim - 5);

  insert into cz_div
  select 'so_rsys:venda:' || p.venda, 'so_rsys', min(p.maquininha_nome), min(p.data_venda),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.vencimento, q.id)
            from public.cartoes_parcelas q where q.id in (select x.id from cz_parcelas x where x.venda = p.venda)),
         '[]'::jsonb, '[]'::jsonb,
         (select array_agg(distinct c.extrato_id order by c.extrato_id)
            from cz_parcelas x join cz_cobertura c on c.maquininha = x.maquininha
           where x.venda = p.venda and not x.usada and c.cobre = 'vendas'
             and x.data_venda between c.inicio + 3 and c.fim - 3)
    from cz_parcelas p
   where not p.usada and p.maquininha is not null
     and exists (select 1 from cz_cobertura c
                  where c.maquininha = p.maquininha and c.cobre = 'vendas'
                    and p.data_venda between c.inicio + 3 and c.fim - 3)
   group by p.venda
  on conflict (chave) do nothing;

  -- O aviso do RSYS (sem departamento, fora do departamento da loja...) NÃO
  -- é divergência: ela sai só da comparação extrato × RSYS. O aviso vai no
  -- retrato da parcela (cartoes_parcela_em_json) e aparece dentro da
  -- divergência real da mesma venda; sozinho, não aparece (Elias, 12/12/2026).

  -- ─── Junta com o que já estava apontado ───
  -- A aberta que continua: atualiza o retrato (o RSYS pode ter mudado outra coisa)
  update public.cartoes_divergencias d
     set maquininha = c.maquininha, dia = c.dia, rsys = c.rsys, extrato = c.extrato,
         candidatos = c.candidatos, extratos = coalesce(c.extratos, '{}'), atualizada_em = now()
    from cz_div c
   where d.loja = p_loja and d.chave = c.chave and d.fechada_em is null
     and (d.maquininha, d.dia, d.rsys, d.extrato, d.candidatos, d.extratos)
         is distinct from (c.maquininha, c.dia, c.rsys, c.extrato, c.candidatos, coalesce(c.extratos, '{}'));

  -- A que recebeu ciência e ainda não está numa conferência concluída
  -- acompanha o extrato (subiu de novo, substituiu): é dele que ela é
  update public.cartoes_divergencias d
     set extratos = coalesce(c.extratos, '{}')
    from cz_div c
   where d.loja = p_loja and d.chave = c.chave and d.fechada_como = 'a_mao' and d.conferencia_id is null
     and d.extratos is distinct from coalesce(c.extratos, '{}');

  -- A nova. A fechada à mão não volta: quem fechou disse por quê.
  insert into public.cartoes_divergencias (loja, tipo, chave, maquininha, dia, rsys, extrato, candidatos, extratos)
  select p_loja, c.tipo, c.chave, c.maquininha, c.dia, coalesce(c.rsys, '[]'), coalesce(c.extrato, '[]'), coalesce(c.candidatos, '[]'),
         coalesce(c.extratos, '{}')
    from cz_div c
   where not exists (select 1 from public.cartoes_divergencias d
                      where d.loja = p_loja and d.chave = c.chave
                        and (d.fechada_em is null or d.fechada_como = 'a_mao'));

  -- A aberta que sumiu: a causa foi corrigida — ou a maquininha cancelou a
  -- venda. "Corrigida" diria que alguém corrigiu o RSYS (Elias, 17/12/2026):
  -- é "cancelada" quando a linha dela foi anulada por um cancelamento, ou
  -- quando a parcela dela virou "Cancelada na maquininha".
  update public.cartoes_divergencias d
     set fechada_em = now(),
         fechada_como = case when exists (select 1 from cz_linhas l
                                           where l.situacao = 'cancelada'
                                             and d.chave in ('so_extrato:' || l.chave, 'confirmar_par:' || l.chave, 'mesma_venda:' || l.chave))
                               or exists (select 1 from cz_achados x
                                           where x.tipo = 'cancelada_na_maquininha'
                                             and d.chave in ('so_rsys:' || x.parcela_id, 'so_rsys:venda:' || x.venda))
                             then 'cancelada' else 'corrigida' end
   where d.loja = p_loja and d.fechada_em is null
     and not exists (select 1 from cz_div c where c.chave = d.chave);

  insert into public.cartoes_cruzamentos as z (loja, rodou_em, levou_ms, linhas, pares, abertas, erro, erro_em)
  values (p_loja, now(), (extract(epoch from clock_timestamp() - v_comeco) * 1000)::integer,
          (select count(*) from cz_linhas), (select count(*) from cz_linhas where situacao = 'par'),
          (select count(*) from public.cartoes_divergencias d where d.loja = p_loja and d.fechada_em is null),
          null, null)
  on conflict (loja) do update set
    rodou_em = excluded.rodou_em, levou_ms = excluded.levou_ms, linhas = excluded.linhas,
    pares = excluded.pares, abertas = excluded.abertas, erro = null, erro_em = null;
end;
$$;

create or replace function public.cartoes_andamento_dos_extratos()
returns table (extrato_id uuid, divergencias integer, abertas integer, cruzado boolean,
               conferencia_id bigint, concluida_em timestamptz, concluida_por_nome text)
language sql stable security invoker set search_path = public as $$
  select e.id,
         (select count(*)::integer from public.cartoes_divergencias d
           where d.loja = e.loja and d.extratos @> array[e.id] and d.conferencia_id is null),
         (select count(*)::integer from public.cartoes_divergencias d
           where d.loja = e.loja and d.extratos @> array[e.id] and d.conferencia_id is null and d.fechada_em is null),
         exists (select 1 from public.cartoes_cruzamentos z where z.loja = e.loja and z.rodou_em >= e.enviado_em and z.erro is null),
         c.id, c.concluida_em, c.concluida_por_nome
    from public.cartoes_extratos e
    left join public.cartoes_conferencias c on c.extrato_id = e.id;
$$;

create or replace function public.cartoes_concluir_conferencia(p_extrato uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  e       public.cartoes_extratos;
  v_falta integer;
  v_id    bigint;
begin
  select * into e from public.cartoes_extratos x
   where x.id = p_extrato and x.loja = any (public.cartoes_lojas_que_confiro())
   for update;
  if not found then
    raise exception 'Extrato não encontrado, ou de uma loja que você não confere' using errcode = '42501';
  end if;
  if exists (select 1 from public.cartoes_conferencias c where c.extrato_id = e.id) then
    raise exception 'A conferência deste extrato já foi concluída';
  end if;
  -- Sem o cruzamento com este extrato, "nenhuma aberta" não quer dizer nada
  if not exists (select 1 from public.cartoes_cruzamentos z where z.loja = e.loja and z.rodou_em >= e.enviado_em and z.erro is null) then
    raise exception 'O cruzamento de % ainda não rodou com este extrato', e.loja;
  end if;
  select count(*) into v_falta from public.cartoes_divergencias d
   where d.loja = e.loja and d.extratos @> array[e.id] and d.conferencia_id is null and d.fechada_em is null;
  if v_falta > 0 then
    raise exception 'Falta% % divergência% sem ciência neste extrato',
      case when v_falta = 1 then '' else 'm' end, v_falta, case when v_falta = 1 then '' else 's' end;
  end if;

  insert into public.cartoes_conferencias
    (extrato_id, loja, formato, adquirente, estabelecimentos, inicio, fim, arquivo, linhas, enviado_por_nome, enviado_em,
     concluida_por, concluida_por_nome, relatorio)
  values
    (e.id, e.loja, e.formato, e.adquirente, e.estabelecimentos, e.inicio, e.fim, e.arquivo, e.linhas, e.enviado_por_nome, e.enviado_em,
     public.meu_colaborador_id(),
     (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
     jsonb_build_object(
       'casadas', (select count(distinct p.ordem) from public.cartoes_pares p where p.extrato_id = e.id),
       'divergencias', coalesce((
         select jsonb_agg(jsonb_build_object(
                  'id', d.id, 'loja', d.loja, 'tipo', d.tipo, 'maquininha', d.maquininha, 'dia', d.dia,
                  'rsys', d.rsys, 'extrato', d.extrato, 'candidatos', d.candidatos, 'aberta_em', d.aberta_em,
                  'fechada_em', d.fechada_em, 'fechada_como', d.fechada_como, 'fechada_por_nome', d.fechada_por_nome,
                  'justificativa', d.justificativa) order by d.dia, d.id)
           from public.cartoes_divergencias d
          where d.loja = e.loja and d.extratos @> array[e.id] and d.conferencia_id is null), '[]'::jsonb)))
  returning id into v_id;

  update public.cartoes_divergencias d
     set conferencia_id = v_id
   where d.loja = e.loja and d.extratos @> array[e.id] and d.conferencia_id is null;
  return v_id;
end;
$$;

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;
revoke all on function public.cartoes_andamento_dos_extratos() from public, anon;
revoke all on function public.cartoes_concluir_conferencia(uuid) from public, anon;
grant execute on function public.cartoes_andamento_dos_extratos() to authenticated;
grant execute on function public.cartoes_concluir_conferencia(uuid) to authenticated;

notify pgrst, 'reload schema';

-- Cruza as cinco lojas: as abertas e as com ciência ganham os extratos
select public.cartoes_cruzar(l) from unnest(public.cartoes_todas_as_lojas()) as l;

-- CONFERÊNCIA: um bloco por linha. 'estrutura': a tabela, as duas colunas
-- e as duas funções (true). 'extrato': cada extrato com a loja, o arquivo,
-- quantas divergências são dele e quantas abertas. 'sem extrato': por loja,
-- as abertas que nenhum extrato reclamou (devem ser zero). 'cruzamento':
-- por loja, as abertas ou o erro.
select 'estrutura' as bloco, null::text as loja,
       (to_regclass('public.cartoes_conferencias') is not null
        and exists (select 1 from information_schema.columns where table_name = 'cartoes_divergencias' and column_name = 'extratos')
        and exists (select 1 from information_schema.columns where table_name = 'cartoes_divergencias' and column_name = 'conferencia_id')
        and to_regprocedure('public.cartoes_andamento_dos_extratos()') is not null
        and to_regprocedure('public.cartoes_concluir_conferencia(uuid)') is not null)::text as a,
       null::text as b
union all
select 'extrato', e.loja,
       e.arquivo || ' (' || to_char(e.inicio, 'DD/MM') || ' a ' || to_char(e.fim, 'DD/MM/YYYY') || ')',
       (select count(*) from public.cartoes_divergencias d where d.extratos @> array[e.id])::text || ' divergências, '
       || (select count(*) from public.cartoes_divergencias d where d.extratos @> array[e.id] and d.fechada_em is null)::text || ' abertas'
  from public.cartoes_extratos e
union all
select 'sem extrato', d.loja, count(*)::text || ' abertas sem extrato', null
  from public.cartoes_divergencias d
 where d.fechada_em is null and d.extratos = '{}'
 group by d.loja
union all
select 'cruzamento', z.loja, coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms'), null
  from public.cartoes_cruzamentos z
order by 1, 2, 3;
