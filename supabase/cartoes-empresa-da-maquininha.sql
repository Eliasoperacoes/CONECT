-- ============================================================
-- CONFERÊNCIA DE CARTÕES — A EMPRESA DA MAQUININHA (17/12/2026)
--
-- Pirassununga são duas lojas com CNPJs diferentes: a empresa 1 e a
-- empresa 7 do RSYS (o Elias lembrou em 17/12/2026). Até 20/08/2026 as duas
-- lançaram o PagSeguro como "PAGBANK"; em 22/08 o nome virou
-- "793499785 PAG B PAVA" (loja 1) e "793499823 PAG B RT" (loja 7). O
-- "PAGBANK" estava ligado só à PagSeguro 793499785, a da loja 1: as vendas
-- da loja 7 eram procuradas no extrato da loja 1 e viravam "só no RSYS"
-- (75 das 86 de Pirassununga eram da empresa 7; conferir-empresas-pirassununga.sql).
--
--   1. A maquininha ganha a empresa (opcional). O mesmo nome do RSYS pode
--      ser de duas maquininhas da loja quando cada uma tem a sua empresa;
--      a parcela vai para a da empresa dela. Vazia, vale para qualquer.
--   2. A PagSeguro 793499785 fica com a empresa 1, e entra a PagSeguro
--      793499823, da empresa 7, com "PAGBANK" e "793499823 PAG B RT". O
--      nome no extrato ("PAGSEGURO 793499823") é o do formato do Concil;
--      se o arquivo trouxer outro, a tela Maquininhas mostra e completa.
--
-- Depois de rodar: as vendas da loja 7 com "PAGBANK" saem do "só no RSYS".
-- Elas voltam a ser conferidas quando o extrato da 793499823 subir.
--
-- O MESMO TEXTO das funções está em cartoes-cruzamento.sql (um teste
-- confere). Depende de cartoes-mesma-venda.sql. Pode rodar de novo.
-- ============================================================

alter table public.cartoes_maquininhas add column if not exists empresa integer check (empresa > 0);

create or replace function public.cartoes_distancia(a text, b text)
returns integer language plpgsql immutable set search_path = public as $$
declare
  v_antes integer[];
  v_agora integer[];
begin
  if a is null or b is null then
    return null;
  end if;
  v_antes := array(select generate_series(0, length(b)));
  for i in 1 .. length(a) loop
    v_agora := array[i];
    for j in 1 .. length(b) loop
      v_agora := v_agora || least(v_antes[j + 1] + 1, v_agora[j] + 1,
                                  v_antes[j] + case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end);
    end loop;
    v_antes := v_agora;
  end loop;
  return v_antes[length(b) + 1];
end;
$$;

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
  select distinct maquininha, cobre, inicio, fim from cz_linhas where maquininha is not null;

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

  -- Confirmar par (ou "É a mesma venda?") — uma por linha, com os candidatos
  insert into cz_div
  select t.tipo || ':' || l.chave, t.tipo, l.maquininha_nome, l.data_venda,
         '[]'::jsonb,
         jsonb_build_array(public.cartoes_linha_em_json(m, l.arquivo)),
         (select jsonb_agg(public.cartoes_parcela_em_json(q) order by q.data_venda, q.id)
            from public.cartoes_parcelas q where q.id in (select x.parcela_id from cz_confirmar x
                                                            where x.extrato_id = l.extrato_id and x.ordem = l.ordem))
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

create or replace function public.cartoes_confirmar_par(p_divergencia bigint, p_parcela text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_loja  text;
  v_chave text;
  v_cand  jsonb;
  v_nome  text := (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id());
begin
  select d.loja, d.chave, d.candidatos into v_loja, v_chave, v_cand
    from public.cartoes_divergencias d
   where d.id = p_divergencia and d.fechada_em is null and d.tipo in ('confirmar_par', 'mesma_venda')
     and d.loja = any (public.cartoes_lojas_que_confiro());
  if v_loja is null then
    raise exception 'Divergência não encontrada, já fechada, ou de uma loja que você não confere' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_cand) c where c->>'id' = p_parcela) then
    raise exception 'Essa parcela não é um dos candidatos';
  end if;
  if exists (select 1 from public.cartoes_pares_confirmados c where c.parcela_id = p_parcela) then
    raise exception 'Essa parcela já foi confirmada com outra linha do extrato';
  end if;

  insert into public.cartoes_pares_confirmados (loja, chave_linha, parcela_id, confirmado_por, confirmado_por_nome)
  values (v_loja, substr(v_chave, position(':' in v_chave) + 1), p_parcela, public.meu_colaborador_id(), v_nome)
  on conflict (loja, chave_linha) do update set
    parcela_id = excluded.parcela_id, confirmado_por = excluded.confirmado_por,
    confirmado_por_nome = excluded.confirmado_por_nome, confirmado_em = now();

  update public.cartoes_divergencias
     set fechada_em = now(), fechada_como = 'par_confirmado', fechada_por = public.meu_colaborador_id(),
         fechada_por_nome = v_nome, justificativa = 'Par confirmado: parcela ' || p_parcela
   where id = p_divergencia;

  perform public.cartoes_cruzar(v_loja);
end;
$$;

create or replace function public.cartoes_recusar_par(p_divergencia bigint, p_parcela text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_loja  text;
  v_chave text;
  v_cand  jsonb;
  v_nome  text := (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id());
begin
  select d.loja, d.chave, d.candidatos into v_loja, v_chave, v_cand
    from public.cartoes_divergencias d
   where d.id = p_divergencia and d.fechada_em is null and d.tipo = 'mesma_venda'
     and d.loja = any (public.cartoes_lojas_que_confiro());
  if v_loja is null then
    raise exception 'Divergência não encontrada, já fechada, ou de uma loja que você não confere' using errcode = '42501';
  end if;
  if not exists (select 1 from jsonb_array_elements(v_cand) c where c->>'id' = p_parcela) then
    raise exception 'Essa parcela não é um dos candidatos';
  end if;

  insert into public.cartoes_pares_recusados (loja, chave_linha, parcela_id, recusado_por, recusado_por_nome)
  values (v_loja, substr(v_chave, position(':' in v_chave) + 1), p_parcela, public.meu_colaborador_id(), v_nome)
  on conflict do nothing;

  -- Fechada por quem respondeu: a chave não volta (a venda não é mais sugerida)
  update public.cartoes_divergencias
     set fechada_em = now(), fechada_como = 'a_mao', fechada_por = public.meu_colaborador_id(),
         fechada_por_nome = v_nome, justificativa = 'Não é a mesma venda: parcela ' || p_parcela
   where id = p_divergencia;

  perform public.cartoes_cruzar(v_loja);
end;
$$;

-- A assinatura ganhou a empresa: a velha sai, para não ficarem duas
drop function if exists public.cartoes_salvar_maquininha(bigint, text, text, text[], text[]);
create or replace function public.cartoes_salvar_maquininha(
  p_id bigint, p_loja text, p_nome text, p_no_extrato text[], p_no_rsys text[], p_empresa integer default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_extrato text[] := array(select distinct public.cartoes_nome(x) from unnest(coalesce(p_no_extrato, '{}')) x
                             where public.cartoes_nome(x) is not null order by 1);
  v_rsys    text[] := array(select distinct public.cartoes_nome(x) from unnest(coalesce(p_no_rsys, '{}')) x
                             where public.cartoes_nome(x) is not null order by 1);
  v_outra   text;
  v_id      bigint;
begin
  if not public.cartoes_confiro_todas() then
    raise exception 'Só quem confere todas as lojas mantém as maquininhas' using errcode = '42501';
  end if;
  if not (p_loja = any (public.cartoes_todas_as_lojas())) then
    raise exception 'Loja desconhecida: %', p_loja;
  end if;
  if btrim(coalesce(p_nome, '')) = '' then
    raise exception 'Dê um nome à maquininha';
  end if;
  if cardinality(v_extrato) = 0 or cardinality(v_rsys) = 0 then
    raise exception 'Informe ao menos um nome no extrato e um no RSYS';
  end if;
  if p_empresa is not null and p_empresa < 1 then
    raise exception 'Empresa inválida: %', p_empresa;
  end if;

  -- O mesmo nome em duas maquininhas da loja: o cruzamento não saberia qual.
  -- No RSYS pode, se as duas têm empresa e ela é outra (Pirassununga)
  select m.nome into v_outra
    from public.cartoes_maquininhas m
   where m.loja = p_loja and m.id is distinct from p_id
     and (exists (select 1 from unnest(m.no_extrato) n where public.cartoes_nome(n) = any (v_extrato))
          or (exists (select 1 from unnest(m.no_rsys) n where public.cartoes_nome(n) = any (v_rsys))
              and (m.empresa is null or p_empresa is null or m.empresa = p_empresa)))
   limit 1;
  if v_outra is not null then
    raise exception 'Um desses nomes já é da maquininha "%" nesta loja', v_outra;
  end if;

  if p_id is null then
    insert into public.cartoes_maquininhas (loja, nome, no_extrato, no_rsys, empresa, atualizado_por, atualizado_por_nome)
    values (p_loja, btrim(p_nome), v_extrato, v_rsys, p_empresa, public.meu_colaborador_id(),
            (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()))
    returning id into v_id;
  else
    update public.cartoes_maquininhas
       set loja = p_loja, nome = btrim(p_nome), no_extrato = v_extrato, no_rsys = v_rsys, empresa = p_empresa,
           atualizado_por = public.meu_colaborador_id(),
           atualizado_por_nome = (select c.nome from public.colaboradores c where c.id = public.meu_colaborador_id()),
           atualizado_em = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Maquininha não encontrada';
    end if;
  end if;
  return v_id;
end;
$$;

revoke all on function public.cartoes_cruzar(text) from public, anon, authenticated;
revoke all on function public.cartoes_distancia(text, text) from public, anon, authenticated;
revoke all on function public.cartoes_confirmar_par(bigint, text) from public, anon;
revoke all on function public.cartoes_recusar_par(bigint, text) from public, anon;
revoke all on function public.cartoes_salvar_maquininha(bigint, text, text, text[], text[], integer) from public, anon;
grant execute on function public.cartoes_confirmar_par(bigint, text) to authenticated;
grant execute on function public.cartoes_recusar_par(bigint, text) to authenticated;
grant execute on function public.cartoes_salvar_maquininha(bigint, text, text, text[], text[], integer) to authenticated;

notify pgrst, 'reload schema';

-- As duas PagSeguro de Pirassununga, cada uma com a sua empresa. Mudar a
-- maquininha cruza a loja de novo (gatilho cartoes_maquininhas_cruzar_*).
update public.cartoes_maquininhas set empresa = 1, atualizado_em = now()
 where loja = 'Pirassununga' and nome = 'PagSeguro 793499785' and empresa is null;

insert into public.cartoes_maquininhas (loja, nome, no_extrato, no_rsys, empresa)
select 'Pirassununga', 'PagSeguro 793499823', array['PAGSEGURO 793499823'], array['793499823 PAG B RT', 'PAGBANK'], 7
 where not exists (select 1 from public.cartoes_maquininhas m where m.loja = 'Pirassununga' and m.nome = 'PagSeguro 793499823');

-- CONFERÊNCIA: as três primeiras true; as PagSeguro de Pirassununga com a
-- empresa (793499785 → 1, 793499823 → 7); as parcelas em "só no RSYS"
-- aberto por empresa (antes: empresa 1 com 11, empresa 7 com 75; a empresa
-- 7 deve cair para perto de 2); as abertas por tipo; e o cruzamento
select
  exists (select 1 from information_schema.columns
           where table_name = 'cartoes_maquininhas' and column_name = 'empresa') as coluna_empresa,
  to_regprocedure('public.cartoes_salvar_maquininha(bigint, text, text, text[], text[], integer)') is not null
    and to_regprocedure('public.cartoes_salvar_maquininha(bigint, text, text, text[], text[])') is null as salvar_novo,
  position('k.empresa is not distinct from' in pg_get_functiondef('public.cartoes_cruzar(text)'::regprocedure)) > 0 as cruzamento_novo,
  (select string_agg(m.nome || ' → empresa ' || coalesce(m.empresa::text, 'qualquer'), ' · ' order by m.nome)
     from public.cartoes_maquininhas m where m.loja = 'Pirassununga' and m.nome like 'PagSeguro%') as pagseguro,
  (select string_agg('empresa ' || y.empresa || ': ' || y.n, ' · ' order by y.empresa)
     from (select p.empresa, count(distinct p.id) as n
             from public.cartoes_divergencias d
             cross join jsonb_array_elements(d.rsys) x
             join public.cartoes_parcelas p on p.id = x->>'id'
            where d.loja = 'Pirassununga' and d.tipo = 'so_rsys' and d.fechada_em is null
            group by p.empresa) y) as so_rsys_por_empresa,
  (select string_agg(y.tipo || ' ' || y.n, ', ' order by y.n desc)
     from (select d.tipo, count(*) as n from public.cartoes_divergencias d
            where d.loja = 'Pirassununga' and d.fechada_em is null group by d.tipo) y) as abertas_pirassununga,
  (select coalesce('ERRO ' || z.erro, z.abertas || ' abertas em ' || z.levou_ms || ' ms')
     from public.cartoes_cruzamentos z where z.loja = 'Pirassununga') as cruzamento;
