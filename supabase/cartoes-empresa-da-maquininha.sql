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

-- A função do cruzamento com a empresa ia aqui; saiu em 18/12/2026,
-- depois de rodado, para que rodar este arquivo de novo não volte a regra
-- velha. A versão atual está em cartoes-cruzamento.sql e no delta mais
-- novo (cartoes-conferencias.sql).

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
