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
                  'so_extrato', 'so_rsys', 'confirmar_par', 'cancelada_na_maquininha'));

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
  drop table if exists cz_nomes, cz_linhas, cz_cobertura, cz_parcelas, cz_cand, cz_achados, cz_confirmar, cz_div;

  -- Os apelidos da loja, já no formato de comparar
  create temp table cz_nomes on commit drop as
  select distinct on (lado, nome_norm) maquininha, nome, lado, nome_norm
    from (select m.id as maquininha, m.nome, 'extrato'::text as lado, public.cartoes_nome(n) as nome_norm
            from public.cartoes_maquininhas m, unnest(m.no_extrato) n where m.loja = p_loja
          union all
          select m.id, m.nome, 'rsys', public.cartoes_nome(n)
            from public.cartoes_maquininhas m, unnest(m.no_rsys) n where m.loja = p_loja) x
   where nome_norm is not null
   order by lado, nome_norm, maquininha;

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
  select distinct maquininha, cobre, inicio, fim from cz_linhas where maquininha is not null;

  -- A mesma linha em dois extratos que se cruzam conta uma vez: a do mais novo
  delete from cz_linhas a using cz_linhas b
   where a.chave = b.chave and a.extrato_id <> b.extrato_id
     and (b.enviado_em, b.extrato_id::text) > (a.enviado_em, a.extrato_id::text);

  -- As parcelas da loja. Vencimento absurdo (ano 5202) não entra (seção 3.3).
  -- (o nome do RSYS é comparado uma vez por nome, e não uma vez por parcela)
  create temp table cz_parcelas on commit drop as
  with nomes_rsys as (
    select x.maquininha_rsys, n.maquininha, n.nome
      from (select distinct q.maquininha_rsys from public.cartoes_parcelas q where q.loja = p_loja) x
      left join cz_nomes n on n.lado = 'rsys' and n.nome_norm = public.cartoes_nome(x.maquininha_rsys)
  )
  select p.id, p.empresa::text || '-' || coalesce(p.lancamento_caixa::text, p.id) as venda,
         a.aut, right(a.aut, 6) as aut6,
         p.data_venda, p.parcelas, p.parcela, p.valor_parcela, p.valor_venda, p.vencimento,
         n.maquininha, coalesce(n.nome, p.maquininha_rsys) as maquininha_nome,
         false as usada
    from public.cartoes_parcelas p
    cross join lateral (select public.cartoes_autorizacao(p.autorizacao) as aut) a
    left join nomes_rsys n on n.maquininha_rsys = p.maquininha_rsys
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
  create temp table cz_confirmar (extrato_id uuid, ordem integer, parcela_id text) on commit drop;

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

  -- 0. Os pares que alguém já confirmou
  insert into public.cartoes_pares (loja, extrato_id, ordem, parcela_id, como)
  select distinct p_loja, l.extrato_id, l.ordem, p.id, 'confirmado'
    from public.cartoes_pares_confirmados c
    join cz_linhas l on l.chave = c.chave_linha
    join cz_parcelas p1 on p1.id = c.parcela_id
    join cz_parcelas p on p.id = p1.id or (l.por_venda and p.venda = p1.venda)
   where c.loja = p_loja;
  update cz_linhas l set situacao = 'par'
   where exists (select 1 from public.cartoes_pares x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_parcelas p set usada = true
    from public.cartoes_pares x where x.loja = p_loja and x.parcela_id = p.id and not p.usada;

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
  --    vencimento — com outra autorização: digitada errada no RSYS (um
  --    dígito trocado, a letra O no lugar do zero — Pirassununga, 17/12/2026). Não é par: é
  --    "Autorização divergente", para corrigir no RSYS. Só sobre as sobras,
  --    para não tirar o par de ninguém; só com um candidato de cada lado —
  --    na dúvida, ficam "só no extrato" e "só no RSYS", como antes.
  insert into cz_achados (extrato_id, ordem, venda, tipo, parcela_id)
  with achadas as (
    select l.extrato_id, l.ordem, p.venda, p.id as parcela_id, (p.parcela = l.parcela) as mesmo_numero
      from cz_linhas l
      join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
                        and p.valor_parcela between lower(l.faixa) and upper(l.faixa)
     where l.situacao is null and not l.por_venda and not p.usada
       and l.aut is not null and p.aut is not null and p.aut6 <> l.aut6
       and case when l.data_pagamento is not null then abs(l.data_pagamento - p.vencimento) <= 5
                else abs(p.data_venda - l.data_venda) <= 3 end
    union all
    select distinct l.extrato_id, l.ordem, p.venda, null, true
      from cz_linhas l
      join cz_parcelas p on p.maquininha = l.maquininha and p.parcelas = l.parcelas
     where l.situacao is null and l.por_venda and not p.usada
       and l.aut is not null and p.aut is not null and p.aut6 <> l.aut6
       and p.valor_venda <@ l.faixa
       and abs(p.data_venda - l.data_venda) <= 3
  ), desempate as (
    select distinct a.extrato_id, a.ordem, a.venda, a.parcela_id, a.mesmo_numero,
           bool_or(a.mesmo_numero) over (partition by a.extrato_id, a.ordem) as algum_mesmo
      from achadas a
  ), contadas as (
    select extrato_id, ordem, venda, parcela_id,
           count(*) over (partition by extrato_id, ordem) as n_linha,
           count(*) over (partition by coalesce(parcela_id, venda)) as n_alvo
      from desempate where mesmo_numero or not algum_mesmo
  )
  select c.extrato_id, c.ordem, c.venda, 'autorizacao_divergente', coalesce(c.parcela_id, p.id)
    from contadas c
    left join cz_parcelas p on c.parcela_id is null and p.venda = c.venda and not p.usada
   where c.n_linha = 1 and c.n_alvo = 1;
  update cz_linhas l set situacao = 'divergencia'
   where l.situacao is null and exists (select 1 from cz_achados x where x.extrato_id = l.extrato_id and x.ordem = l.ordem);
  update cz_parcelas p set usada = true
    from cz_achados x where x.parcela_id = p.id and not p.usada;

  -- ─── As divergências desta volta, pelo conteúdo ───
  create temp table cz_div (chave text primary key, tipo text, maquininha text, dia date,
                            rsys jsonb, extrato jsonb, candidatos jsonb) on commit drop;

  -- A mesma venda, com algo diferente — uma por venda, com todas as linhas
  insert into cz_div
  select a.tipo || ':' || a.venda, a.tipo,
         min(l.maquininha_nome), min(p.data_venda),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.vencimento, q.id)
            from public.cartoes_parcelas q where q.id in (select x.parcela_id from cz_achados x where x.tipo = a.tipo and x.venda = a.venda)),
         (select jsonb_agg(public.cartoes_linha_em_json(m, l2.arquivo) order by m.data_pagamento, m.parcela, m.ordem)
            from public.cartoes_extrato_linhas m join cz_linhas l2 on l2.extrato_id = m.extrato_id and l2.ordem = m.ordem
           where (m.extrato_id, m.ordem) in (select x.extrato_id, x.ordem from cz_achados x where x.tipo = a.tipo and x.venda = a.venda)),
         '[]'::jsonb
    from cz_achados a
    join cz_linhas l on l.extrato_id = a.extrato_id and l.ordem = a.ordem
    join cz_parcelas p on p.id = a.parcela_id
   group by a.tipo, a.venda;

  -- Confirmar par — uma por linha, com os candidatos
  insert into cz_div
  select 'confirmar_par:' || l.chave, 'confirmar_par', l.maquininha_nome, l.data_venda,
         '[]'::jsonb,
         jsonb_build_array(public.cartoes_linha_em_json(m, l.arquivo)),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.data_venda, q.id)
            from public.cartoes_parcelas q where q.id in (select x.parcela_id from cz_confirmar x
                                                            where x.extrato_id = l.extrato_id and x.ordem = l.ordem))
    from cz_linhas l
    join public.cartoes_extrato_linhas m on m.extrato_id = l.extrato_id and m.ordem = l.ordem
   where l.situacao = 'confirmar'
  on conflict (chave) do nothing;

  -- Só no extrato — a linha de maquininha conhecida que não achou par,
  -- paga (ou vendida) depois do começo do que o RSYS mandou, com 5 dias de folga
  select min(p.vencimento) into v_rsys_desde from cz_parcelas p;
  insert into cz_div
  select 'so_extrato:' || l.chave, 'so_extrato', l.maquininha_nome, l.data_venda,
         '[]'::jsonb, jsonb_build_array(public.cartoes_linha_em_json(m, l.arquivo)), '[]'::jsonb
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
         '[]'::jsonb, '[]'::jsonb
    from cz_parcelas p
   where not p.usada and p.maquininha is not null
     and exists (select 1 from cz_cobertura c
                  where c.maquininha = p.maquininha and c.cobre in ('pagamentos', 'a_receber')
                    and p.vencimento between c.inicio + 5 and c.fim - 5);

  insert into cz_div
  select 'so_rsys:venda:' || p.venda, 'so_rsys', min(p.maquininha_nome), min(p.data_venda),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.vencimento, q.id)
            from public.cartoes_parcelas q where q.id in (select x.id from cz_parcelas x where x.venda = p.venda)),
         '[]'::jsonb, '[]'::jsonb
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
         candidatos = c.candidatos, atualizada_em = now()
    from cz_div c
   where d.loja = p_loja and d.chave = c.chave and d.fechada_em is null
     and (d.maquininha, d.dia, d.rsys, d.extrato, d.candidatos)
         is distinct from (c.maquininha, c.dia, c.rsys, c.extrato, c.candidatos);

  -- A nova. A fechada à mão não volta: quem fechou disse por quê.
  insert into public.cartoes_divergencias (loja, tipo, chave, maquininha, dia, rsys, extrato, candidatos)
  select p_loja, c.tipo, c.chave, c.maquininha, c.dia, coalesce(c.rsys, '[]'), coalesce(c.extrato, '[]'), coalesce(c.candidatos, '[]')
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
                                             and d.chave in ('so_extrato:' || l.chave, 'confirmar_par:' || l.chave))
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
