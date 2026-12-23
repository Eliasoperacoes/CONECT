-- =====================================================================
--  CONECTA ↔ SISTEMA DAS NOTAS: AS ENCOMENDAS (23/12/2026)
--
--  O CONECTA (o aplicativo da rede, onde o vendedor cota e Compras pede ao
--  fornecedor) manda para cá as encomendas pedidas, e vem buscar o que
--  aconteceu com a nota de cada uma. Ninguém digita a encomenda duas vezes.
--
--  SÓ ACRESCENTA. As telas, os botões e as regras daqui ficam como estão.
--  A única função que muda é `receber_encomendas_parcial`: ela é recriada
--  igual e ganha, no fim, a linha que guarda em qual nota a peça veio
--  (`encomenda_notas`) — hoje só a primeira nota fica em `encomendas.nota_id`.
--
--  1. `encomendas.conecta_id`: de qual encomenda do CONECTA esta veio. As
--     digitadas aqui ficam sem, e nada muda para elas.
--  2. `encomenda_notas`: cada nota em que a encomenda veio, e quanto.
--  3. `conecta_eventos`: a fila numerada do que aconteceu — nota lançada,
--     em conferência, conferida —, preenchida sozinha pelo banco. O CONECTA
--     busca o que passou do número que ele já leu.
--  4. As funções que as duas rotas chamam, só com a chave de serviço.
--
--  Pode rodar de novo.
-- =====================================================================

-- 1. De qual encomenda do CONECTA esta veio
alter table public.encomendas add column if not exists conecta_id uuid;
create unique index if not exists encomendas_conecta_id_unico
  on public.encomendas (conecta_id) where conecta_id is not null;

-- 2. Cada nota em que a encomenda veio
create table if not exists public.encomenda_notas (
  encomenda_id uuid not null references public.encomendas (id) on delete cascade,
  nota_id      uuid not null references public.notas (id) on delete cascade,
  quantidade   numeric not null default 0,
  criado_em    timestamptz not null default now(),
  primary key (encomenda_id, nota_id)
);
create index if not exists encomenda_notas_por_nota on public.encomenda_notas (nota_id);
alter table public.encomenda_notas enable row level security;
revoke all on public.encomenda_notas from anon, authenticated;
grant select on public.encomenda_notas to authenticated;
drop policy if exists "Quem le a encomenda le em que nota ela veio" on public.encomenda_notas;
create policy "Quem le a encomenda le em que nota ela veio" on public.encomenda_notas
  for select to authenticated
  using (exists (select 1 from public.encomendas e where e.id = encomenda_id));

-- 3. A fila do que aconteceu, para o CONECTA buscar
create table if not exists public.conecta_eventos (
  seq                 bigserial primary key,
  evento_id           text not null unique,
  conecta_id          uuid not null,
  situacao            text not null,
  quantidade_recebida integer,
  ocorrido_em         timestamptz not null,
  nota                jsonb not null,
  criado_em           timestamptz not null default now()
);
-- Os passos que vão: a nota (lançada, em conferência, conferida) e a venda
-- confirmada pelo RSYS (vendida). Trocada por nome, para rodar de novo
alter table public.conecta_eventos drop constraint if exists conecta_eventos_situacao_check;
alter table public.conecta_eventos drop constraint if exists conecta_eventos_situacao;
alter table public.conecta_eventos add constraint conecta_eventos_situacao
  check (situacao in ('nota_lancada', 'em_conferencia', 'conferida', 'vendida'));
alter table public.conecta_eventos enable row level security;
-- Sem política: ninguém logado lê nem grava; só o servidor (a rota) e o banco
revoke all on public.conecta_eventos from anon, authenticated;
grant select on public.conecta_eventos to service_role;

-- O que vai da nota: datas, códigos e a loja. Sem nome de pessoa e sem texto livre.
create or replace function public.conecta_nota_json(n public.notas)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'numero_nf', n.numero_nf,
    'controle', n.controle,
    'loja', n.filial::text,
    'fornecedor_codigo', n.fornecedor_codigo,
    'lancada_em', n.lancado_em,
    'conferencia_iniciada_em', n.conferencia_iniciada_em,
    'conferencia_concluida_em', n.conferencia_concluida_em
  );
$$;

-- Põe na fila o que a nota já viveu, para cada encomenda do CONECTA ligada a
-- ela. Cada evento tem um nome fixo (situação, encomenda, nota): pôr de novo
-- não duplica. A quantidade da conferida é a soma do que veio nas notas já
-- concluídas — não o que só foi lançado.
create or replace function public.conecta_enfileirar_da_nota(p_nota uuid, p_encomenda uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  n public.notas;
  l record;
begin
  select * into n from public.notas where id = p_nota;
  if n.id is null or n.status = 'excluida' then
    return;
  end if;
  for l in
    select e.id, e.conecta_id
      from public.encomenda_notas en
      join public.encomendas e on e.id = en.encomenda_id
     where en.nota_id = p_nota
       and e.conecta_id is not null
       and (p_encomenda is null or e.id = p_encomenda)
  loop
    insert into public.conecta_eventos (evento_id, conecta_id, situacao, quantidade_recebida, ocorrido_em, nota)
    values ('nota_lancada:' || l.id || ':' || n.id, l.conecta_id, 'nota_lancada', null,
            coalesce(n.lancado_em, now()), public.conecta_nota_json(n))
    on conflict (evento_id) do nothing;

    if n.status in ('em_conferencia', 'concluida') then
      insert into public.conecta_eventos (evento_id, conecta_id, situacao, quantidade_recebida, ocorrido_em, nota)
      values ('em_conferencia:' || l.id || ':' || n.id, l.conecta_id, 'em_conferencia', null,
              coalesce(n.conferencia_iniciada_em, now()), public.conecta_nota_json(n))
      on conflict (evento_id) do nothing;
    end if;

    if n.status = 'concluida' then
      insert into public.conecta_eventos (evento_id, conecta_id, situacao, quantidade_recebida, ocorrido_em, nota)
      values ('conferida:' || l.id || ':' || n.id, l.conecta_id, 'conferida',
              (select least(999, floor(coalesce(sum(x.quantidade), 0)))::integer
                 from public.encomenda_notas x
                 join public.notas xn on xn.id = x.nota_id
                where x.encomenda_id = l.id and xn.status = 'concluida'),
              coalesce(n.conferencia_concluida_em, now()), public.conecta_nota_json(n))
      on conflict (evento_id) do nothing;
    end if;
  end loop;
end;
$$;
revoke all on function public.conecta_enfileirar_da_nota(uuid, uuid) from public, anon, authenticated;

-- A encomenda entrou numa nota (ao lançar)
create or replace function public.conecta_ao_ligar_nota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.conecta_enfileirar_da_nota(new.nota_id, new.encomenda_id);
  return null;
end;
$$;
revoke all on function public.conecta_ao_ligar_nota() from public, anon, authenticated;

drop trigger if exists conecta_ao_ligar_nota on public.encomenda_notas;
create trigger conecta_ao_ligar_nota
  after insert on public.encomenda_notas
  for each row execute function public.conecta_ao_ligar_nota();

-- A nota mudou de situação (assumida para conferir, concluída)
create or replace function public.conecta_ao_mudar_nota()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status and new.status in ('em_conferencia', 'concluida') then
    perform public.conecta_enfileirar_da_nota(new.id);
  end if;
  return null;
end;
$$;
revoke all on function public.conecta_ao_mudar_nota() from public, anon, authenticated;

drop trigger if exists conecta_ao_mudar_nota on public.notas;
create trigger conecta_ao_mudar_nota
  after update of status on public.notas
  for each row execute function public.conecta_ao_mudar_nota();

-- A VENDA CONFIRMADA (Elias, 23/12/2026: "a confirmação da venda deve vir do
-- RSYS"): quando a encomenda do CONECTA vira "vendida" aqui — pela importação
-- da planilha do RSYS ou pela tela —, o CONECTA fica sabendo e a dá como
-- entregue ao cliente. Uma vez por encomenda.
create or replace function public.conecta_ao_vender()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.conecta_id is not null and new.venda_status = 'vendida' and old.venda_status is distinct from 'vendida' then
    insert into public.conecta_eventos (evento_id, conecta_id, situacao, quantidade_recebida, ocorrido_em, nota)
    values ('vendida:' || new.id, new.conecta_id, 'vendida', null, coalesce(new.venda_confirmada_em, now()), '{}'::jsonb)
    on conflict (evento_id) do nothing;
  end if;
  return null;
end;
$$;
revoke all on function public.conecta_ao_vender() from public, anon, authenticated;

drop trigger if exists conecta_ao_vender on public.encomendas;
create trigger conecta_ao_vender
  after update of venda_status on public.encomendas
  for each row execute function public.conecta_ao_vender();

-- A MESMA FUNÇÃO DE HOJE, com uma linha a mais: guarda em qual nota a peça
-- veio (encomenda_notas). Tudo o mais é idêntico ao que está em produção.
CREATE OR REPLACE FUNCTION public.receber_encomendas_parcial(_itens jsonb, _nota_id uuid)
 RETURNS SETOF encomendas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_nf TEXT;
  v_nome TEXT;
  r jsonb;
  v_id uuid;
  v_qtd numeric;
  v_row public.encomendas;
BEGIN
  SELECT numero_nf INTO v_nf FROM public.notas WHERE id = _nota_id;
  IF v_nf IS NULL THEN
    RAISE EXCEPTION 'Nota não encontrada';
  END IF;
  SELECT coalesce(nome, email, '—') INTO v_nome FROM public.profiles WHERE id = auth.uid();

  FOR r IN SELECT * FROM jsonb_array_elements(_itens) LOOP
    v_id := (r->>'id')::uuid;
    v_qtd := COALESCE((r->>'qtd')::numeric, 0);
    IF v_qtd <= 0 THEN CONTINUE; END IF;

    UPDATE public.encomendas e
    SET quantidade_recebida = LEAST(e.quantidade, e.quantidade_recebida + v_qtd),
        nota_id = COALESCE(e.nota_id, _nota_id),
        nota_numero = CASE
          WHEN e.nota_numero IS NULL THEN v_nf
          WHEN position(v_nf in e.nota_numero) > 0 THEN e.nota_numero
          ELSE e.nota_numero || ' / ' || v_nf
        END,
        status = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN 'concluida' ELSE 'pendente' END,
        confirmada_em = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN now() ELSE e.confirmada_em END,
        confirmada_por = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN auth.uid() ELSE e.confirmada_por END,
        chegada_em = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN coalesce(e.chegada_em, now()) ELSE e.chegada_em END,
        venda_status = CASE
          WHEN e.venda_status IN ('vendida','cancelada') THEN e.venda_status
          WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN 'aguardando_confirmacao'
          ELSE e.venda_status END,
        venda_atualizado_em = now(),
        venda_atualizado_por = auth.uid(),
        updated_at = now()
    WHERE e.id = v_id AND e.status = 'pendente'
    RETURNING * INTO v_row;

    IF v_row.id IS NOT NULL THEN
      INSERT INTO public.encomenda_historico(encomenda_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
      VALUES (v_row.id, auth.uid(), v_nome, 'pendente', v_row.venda_status,
              'Recebido ' || v_qtd || ' de ' || v_row.quantidade || ' na NF ' || v_nf);
      -- A linha a mais (CONECTA, 23/12/2026): em qual nota a peça veio, e quanto
      INSERT INTO public.encomenda_notas(encomenda_id, nota_id, quantidade)
      VALUES (v_row.id, _nota_id, v_qtd)
      ON CONFLICT (encomenda_id, nota_id) DO UPDATE SET quantidade = encomenda_notas.quantidade + EXCLUDED.quantidade;
    END IF;
    v_row := NULL;
  END LOOP;

  RETURN QUERY SELECT * FROM public.encomendas WHERE id = ANY(
    SELECT (jsonb_array_elements(_itens)->>'id')::uuid
  );
END;
$function$;

-- ---------------------------------------------------------------------
-- 4. O QUE AS ROTAS CHAMAM (só a chave de serviço)
-- ---------------------------------------------------------------------

-- A loja do vendedor como esta casa escreve (o CONECTA diz "Santa Rita")
create or replace function public.conecta_loja(p_loja text)
returns text
language sql
immutable
as $$
  select case p_loja
    when 'Pirassununga' then 'Pirassununga'
    when 'Porto Ferreira' then 'Porto Ferreira'
    when 'Palmeiras' then 'Palmeiras'
    when 'Descalvado' then 'Descalvado'
    when 'Santa Rita' then 'Sta Rita'
  end;
$$;

-- Nome sem acento, minúsculo e sem espaço sobrando: "André  Amaral" = "andre amaral"
create or replace function public.conecta_nome_simples(p text)
returns text
language sql
immutable
as $$
  select lower(regexp_replace(btrim(translate(coalesce(p, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn')), '\s+', ' ', 'g'));
$$;

-- O VENDEDOR DA LISTA DAQUI (a do campo "Vendedor" do formulário). O CONECTA
-- manda o nome completo; aqui a lista usa o primeiro nome ("Renan"), as
-- primeiras palavras ("Carlos Daniel") ou o primeiro e o último ("Marco Perna",
-- para "Marco Antonio Perna"). Vale o vendedor da mesma loja cujo primeiro nome
-- é o primeiro do nome completo e cujas outras palavras aparecem nele, na mesma
-- ordem — se for exatamente um.
-- Nenhum, ou mais de um: fica o nome completo, para não pôr a encomenda na
-- conta de outro vendedor.
-- O APELIDO (p_nome_la): o CONECTA diz, para quem a regra não acha ("Marcão"),
-- o nome dele aqui. Vale se estiver na lista da mesma loja; senão, a regra.
drop function if exists public.conecta_vendedor_da_lista(text, text, jsonb);
create or replace function public.conecta_vendedor_da_lista(p_nome text, p_loja text, p_lista jsonb, p_nome_la text default null)
returns text
language sql
immutable
as $$
  with lista as (
    select v ->> 'nome' as nome, v ->> 'loja' as loja
      from jsonb_array_elements(case when jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end) v
  ),
  apelido as (
    select nome from lista
     where loja = p_loja
       and public.conecta_nome_simples(nome) <> ''
       and public.conecta_nome_simples(nome) = public.conecta_nome_simples(p_nome_la)
  ),
  cand as (
    select v ->> 'nome' as nome
      from jsonb_array_elements(case when jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end) v
     where v ->> 'loja' = p_loja
       and public.conecta_nome_simples(v ->> 'nome') <> ''
       -- "marco perna" vira ^marco( \S+)* perna( |$): as palavras de lá, na ordem, com as do meio livres
       and public.conecta_nome_simples(p_nome) ~ (
             '^' || replace(regexp_replace(public.conecta_nome_simples(v ->> 'nome'), '([^a-z0-9 ])', '\\\1', 'g'), ' ', '( \S+)* ')
             || '( |$)')
  )
  select case
    when (select count(*) from apelido) = 1 then (select nome from apelido)
    when (select count(*) from cand) = 1 then (select nome from cand)
    else btrim(p_nome)
  end;
$$;

-- As encomendas que o CONECTA pediu ao fornecedor, e as que ele cancelou.
-- A encomenda entra preenchida como as digitadas aqui (Elias, 23/12/2026):
-- data, código, descrição, fornecedor (curto, em maiúsculas), quantidade,
-- valor de custo, o vendedor da lista daqui, a observação do vendedor (com
-- marca, prazo e previsão no fim), pedido já enviado, cadastro a verificar, em
-- nome do usuário de Compras escolhido (CONECTA_USUARIO_ID) — que pode
-- corrigir o que precisar, como hoje.
-- A que já veio não é mexida (pode ter sido corrigida aqui); conta como aceita.
-- A cancelada sai da lista das pendentes: concluída, com a venda "cancelada".
drop function if exists public.conecta_receber_encomendas(jsonb, jsonb, uuid);
create or replace function public.conecta_receber_encomendas(p_encomendas jsonb, p_canceladas jsonb, p_usuario uuid, p_vendedores jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  x jsonb;
  v_id uuid;
  v_qtd integer;
  v_loja text;
  v_cod text;
  v_vend text;
  v_motivo text;
  v_obs text;
  v_novo uuid;
  v_data date;
  v_custo numeric;
  v_dest text;
  v_ant text;
  recebidas integer := 0;
  atualizadas integer := 0;
  canceladas integer := 0;
  recusadas jsonb := '[]'::jsonb;
begin
  if p_usuario is null then
    raise exception 'Falta o usuário de Compras (CONECTA_USUARIO_ID)';
  end if;
  if jsonb_typeof(coalesce(p_encomendas, '[]'::jsonb)) <> 'array' or jsonb_typeof(coalesce(p_canceladas, '[]'::jsonb)) <> 'array' then
    raise exception 'encomendas e canceladas devem ser listas';
  end if;

  for x in select * from jsonb_array_elements(coalesce(p_encomendas, '[]'::jsonb)) loop
    v_id := null; v_qtd := null; v_data := null; v_custo := null; v_motivo := null;
    begin
      v_id := (x ->> 'conecta_id')::uuid;
      v_qtd := (x ->> 'quantidade')::integer;
      v_data := ((x ->> 'pedido_em')::timestamptz at time zone 'America/Sao_Paulo')::date;
      v_custo := (x ->> 'custo')::numeric;
    exception when others then
      v_motivo := 'conecta_id, quantidade, custo ou pedido_em em formato inválido';
    end;
    v_loja := public.conecta_loja(x ->> 'loja');
    v_cod := nullif(btrim(coalesce(x ->> 'codigo', '')), '');
    v_vend := nullif(btrim(coalesce(x ->> 'vendedor_nome', '')), '');
    v_motivo := coalesce(v_motivo, case
      when v_id is null then 'sem conecta_id'
      when v_cod is null or length(v_cod) > 60 then 'código vazio ou com mais de 60 caracteres'
      when v_qtd is null or v_qtd < 1 or v_qtd > 999 then 'quantidade fora de 1 a 999'
      when v_loja is null then 'loja desconhecida'
      when v_vend is null or length(v_vend) > 120 then 'vendedor vazio ou com mais de 120 caracteres'
      when v_custo is not null and (v_custo < 0 or v_custo > 1000000) then 'custo fora de 0 a 1.000.000'
    end);
    if v_motivo is not null then
      recusadas := recusadas || jsonb_build_object('conecta_id', coalesce(v_id::text, x ->> 'conecta_id'), 'motivo', v_motivo);
      continue;
    end if;

    if exists (select 1 from public.encomendas e where e.conecta_id = v_id) then
      atualizadas := atualizadas + 1;
      continue;
    end if;

    -- A observação do vendedor primeiro (como a digitada); marca, prazo e previsão depois
    v_obs := concat_ws(' · ',
      nullif(btrim(coalesce(x ->> 'observacao', '')), ''),
      nullif(btrim(coalesce(x ->> 'marca', '')), ''),
      nullif('prazo ' || btrim(coalesce(x ->> 'prazo_texto', '')), 'prazo '),
      case when (x ->> 'previsao_chegada') ~ '^\d{4}-\d{2}-\d{2}$'
           then 'previsão ' || to_char((x ->> 'previsao_chegada')::date, 'DD/MM') end,
      'via CONECTA');

    insert into public.encomendas (
      conecta_id, data, codigo_peca, descricao, fornecedor, quantidade, valor_custo,
      vendedor_nome, vendedor_loja, observacao, status, pedido_enviado, cadastro, created_by
    ) values (
      v_id,
      coalesce(v_data, current_date),
      v_cod,
      left(coalesce(nullif(btrim(coalesce(x ->> 'descricao', '')), ''), v_cod), 200),
      nullif(left(upper(btrim(coalesce(nullif(btrim(x ->> 'fornecedor_sigla'), ''), x ->> 'fornecedor_nome', ''))), 80), ''),
      v_qtd,
      round(v_custo, 2),
      left(public.conecta_vendedor_da_lista(v_vend, v_loja, p_vendedores, x ->> 'vendedor_nome_la'), 120),
      v_loja,
      left(v_obs, 300),
      'pendente',
      'enviado',
      'verificar',
      p_usuario
    )
    returning id into v_novo;
    insert into public.encomenda_historico (encomenda_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
    values (v_novo, p_usuario, 'CONECTA', null, 'pendente', 'Encomenda recebida do CONECTA');
    recebidas := recebidas + 1;
  end loop;

  for x in select * from jsonb_array_elements(coalesce(p_canceladas, '[]'::jsonb)) loop
    v_id := null; v_dest := null; v_ant := null;
    begin
      -- { conecta_id, destino } — ou só o conecta_id, como texto
      v_id := (case when jsonb_typeof(x) = 'object' then x ->> 'conecta_id' else x #>> '{}' end)::uuid;
    exception when others then
      v_id := null;
    end;
    v_dest := case when jsonb_typeof(x) = 'object' then nullif(btrim(coalesce(x ->> 'destino', '')), '') end;
    if v_id is null or (v_dest is not null and v_dest not in ('devolver', 'estoque', 'nao_pedida')) then
      recusadas := recusadas || jsonb_build_object(
        'conecta_id', case when jsonb_typeof(x) = 'object' then x ->> 'conecta_id' else x #>> '{}' end,
        'motivo', 'conecta_id inválido ou destino desconhecido (use devolver ou estoque)');
      continue;
    end if;

    if v_dest in ('devolver', 'estoque') then
      -- O CLIENTE DESISTIU e Compras decidiu a peça no CONECTA (Elias, 23/12/2026):
      -- devolver ao fornecedor (aqui, a venda "cancelada", como a tela registra a
      -- devolução) ou estoque. A encomenda deixa de esperar a peça. A vendida não muda.
      select e.venda_status into v_ant from public.encomendas e where e.conecta_id = v_id for update;
      update public.encomendas e
         set status = 'concluida',
             venda_status = case v_dest when 'devolver' then 'cancelada' else 'estoque' end,
             venda_observacao = case v_dest when 'devolver' then 'Cliente desistiu · devolver ao fornecedor (decidido no CONECTA)'
                                             else 'Cliente desistiu · peça para o estoque (decidido no CONECTA)' end,
             observacao = left(concat_ws(' · ', e.observacao, 'Cliente desistiu no CONECTA'), 300),
             confirmada_em = coalesce(e.confirmada_em, now()),
             confirmada_por = coalesce(e.confirmada_por, p_usuario),
             venda_atualizado_em = now(),
             venda_atualizado_por = p_usuario,
             updated_at = now()
       where e.conecta_id = v_id and e.venda_status <> 'vendida'
       returning e.id into v_novo;
      if found then
        insert into public.encomenda_historico (encomenda_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
        values (v_novo, p_usuario, 'CONECTA', v_ant, case v_dest when 'devolver' then 'cancelada' else 'estoque' end,
                case v_dest when 'devolver' then 'Cliente desistiu: devolver ao fornecedor (CONECTA)'
                                            else 'Cliente desistiu: peça para o estoque (CONECTA)' end);
        canceladas := canceladas + 1;
      end if;
      continue;
    end if;

    update public.encomendas e
       set status = 'concluida',
           venda_status = 'cancelada',
           observacao = left(concat_ws(' · ', e.observacao, 'Cancelada no CONECTA'), 300),
           confirmada_em = now(),
           confirmada_por = p_usuario,
           venda_atualizado_em = now(),
           venda_atualizado_por = p_usuario,
           updated_at = now()
     where e.conecta_id = v_id and e.status = 'pendente'
     returning e.id into v_novo;
    if found then
      insert into public.encomenda_historico (encomenda_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
      values (v_novo, p_usuario, 'CONECTA', 'pendente', 'cancelada', 'Cancelada no CONECTA');
      canceladas := canceladas + 1;
    end if;
    -- A que já veio, ou que nunca chegou aqui: nada a desfazer, e conta como aceita
  end loop;

  return jsonb_build_object('recebidas', recebidas, 'atualizadas', atualizadas, 'canceladas', canceladas, 'recusadas', recusadas);
end;
$$;
revoke all on function public.conecta_receber_encomendas(jsonb, jsonb, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.conecta_receber_encomendas(jsonb, jsonb, uuid, jsonb) to service_role;

-- O que passou do número que o CONECTA já leu, em ordem, no formato que ele espera
create or replace function public.conecta_eventos_depois(p_depois bigint, p_limite integer default 500)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with lidos as (
    select * from public.conecta_eventos
     where seq > coalesce(p_depois, 0)
     order by seq
     limit least(greatest(coalesce(p_limite, 500), 1), 500)
  )
  select jsonb_build_object(
    'eventos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'evento_id', l.evento_id,
               'conecta_id', l.conecta_id,
               'situacao', l.situacao,
               'quantidade_recebida', l.quantidade_recebida,
               'problema', null,
               'problema_detalhe', null,
               'ocorrido_em', l.ocorrido_em,
               'nota', l.nota
             ) order by l.seq)
        from lidos l), '[]'::jsonb),
    'ultimo', coalesce((select max(seq) from lidos), greatest(coalesce(p_depois, 0), 0))
  );
$$;
revoke all on function public.conecta_eventos_depois(bigint, integer) from public, anon, authenticated;
grant execute on function public.conecta_eventos_depois(bigint, integer) to service_role;
