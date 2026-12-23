-- ============================================================
-- ENCOMENDAS ↔ SISTEMA DAS NOTAS — PARTE 1: O RECEBIMENTO
-- (pedido do Elias, 18/12/2026: "o ciclo sem digitar duas vezes")
--
-- Delta. Pode ser executado mais de uma vez. Depende de cotador-banco.sql
-- e cotador-encomendas.sql.
--
-- O sistema das notas (a conferência das notas de entrada, em Pirassununga)
-- conta ao CONECTA o que aconteceu com a peça de cada encomenda:
--
--   nota_lancada   — a nota com a peça foi lançada: grava a NF e a data
--   em_conferencia — a conferência da nota começou: a peça chegou. Muda a
--                    encomenda pela MESMA regra do botão de Compras
--                    (chegada_do_fornecedor): em conferência na loja que
--                    recebe direto, em transferência nas outras
--   conferida      — a conferência terminou: a quantidade recebida e, se
--                    houve divergência (faltou, avariada, errada), o
--                    Problema da encomenda, pela MESMA regra do botão
--                    (registrar_problema)
--
-- O que NÃO muda: a conferência concluída não marca "Recebida" — o "Recebi"
-- continua do vendedor. A situação nunca volta atrás (a chegada só sai de
-- "pedido realizado"); entregue e cancelada não mudam; os botões de Compras
-- seguem valendo. O recado ao vendedor é assinado por quem fez o pedido.
--
-- NASCE DESLIGADA: com `config_compras.integracao_notas_ligada` falso, a
-- função recusa tudo e nada muda. Ligar e desligar é um update, sem publicar.
--
-- Quem chama é só a Edge Function `enviar-encomendas-notas`, com a chave de
-- serviço, com os eventos que ela busca na fila do sistema das notas (desde
-- 23/12/2026). Cada evento vale uma vez (evento_id): mandar de novo não
-- repete nada.
-- ============================================================

-- ------------------------------------------------------------
-- O QUE A NOTA CONTA DE CADA ENCOMENDA (só acrescenta colunas)
-- ------------------------------------------------------------
alter table public.encomendas
  add column if not exists nota_numero                   text,
  add column if not exists nota_controle                 text,
  add column if not exists nota_loja                     text,
  add column if not exists nota_fornecedor_codigo        text,
  add column if not exists nota_lancada_em               timestamptz,
  add column if not exists nota_conferencia_iniciada_em  timestamptz,
  add column if not exists nota_conferencia_concluida_em timestamptz,
  add column if not exists quantidade_recebida           integer check (quantidade_recebida between 0 and 999);

-- O interruptor: desligado até o Elias ligar
alter table public.config_compras
  add column if not exists integracao_notas_ligada boolean not null default false;

-- Cada evento que chegou, uma vez só, e o que foi feito com ele
create table if not exists public.encomendas_eventos_notas (
  evento_id    text primary key check (length(evento_id) between 1 and 100),
  encomenda_id uuid references public.encomendas(id) on delete set null,
  situacao     text,
  ocorrido_em  timestamptz,
  recebido_em  timestamptz not null default now(),
  resultado    text not null,  -- 'aplicado', ou o motivo da recusa
  pacote       jsonb not null  -- o evento como chegou
);
alter table public.encomendas_eventos_notas enable row level security;
-- Sem política: ninguém lê nem grava pela API; só a função abaixo
revoke all on table public.encomendas_eventos_notas from anon, authenticated;
create index if not exists encomendas_eventos_notas_encomenda on public.encomendas_eventos_notas (encomenda_id);

-- ------------------------------------------------------------
-- O RECADO SEM LOGIN (o mesmo texto de cotador-banco.sql)
-- ------------------------------------------------------------

-- QUEM ASSINA O RECADO: quem está logado. Sem login — o sistema das notas,
-- que entra pela chave de serviço —, quem a própria transação indicou em
-- `conecta.recado_em_nome_de` (o comprador que fez o pedido). Só o banco
-- grava essa variável, dentro de encomendas_receber_das_notas
-- (encomendas-sistema-notas.sql); logado, ela nunca vale.
create or replace function public.autor_do_recado()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_colaborador_id(), nullif(current_setting('conecta.recado_em_nome_de', true), ''));
$$;
revoke all on function public.autor_do_recado() from public, anon, authenticated;

create or replace function public.conversa_com_compras(vendedor text)
returns text language plpgsql security definer set search_path = public as $$
declare
  alvo text := 'compras-' || vendedor;
begin
  insert into public.conversas (id, tipo, nome, descricao)
  select alvo, 'grupo', 'Compras · ' || c.nome, 'Cotações e encomendas entre o vendedor e Compras'
    from public.colaboradores c where c.id = vendedor
  on conflict (id) do nothing;
  insert into public.participantes (conversa_id, colaborador_id)
  select alvo, c.id from public.colaboradores c
   -- E quem está fazendo o passo (TI também atende a fila): o recado sai
   -- com o nome dele, e sem participar ele nem leria o recado para a notificação
   where c.id = vendedor or (c.setor = 'Compras' and c.ativo) or c.id = public.autor_do_recado()
  on conflict do nothing;
  return alvo;
end;
$$;
revoke all on function public.conversa_com_compras(text) from public, anon, authenticated;

create or replace function public.escrever_recado(vendedor text, texto text, aviso text, cotacao text default null, ids uuid[] default null, recado text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  alvo text := public.conversa_com_compras(vendedor);
  novo text := coalesce(recado, 'rec-' || gen_random_uuid());
begin
  -- Só daqui as colunas do recado passam (recado_so_pelo_banco)
  perform set_config('conecta.escrevendo_recado', 'sim', true);
  insert into public.mensagens (id, conversa_id, remetente_id, tipo, texto, cotacao_codigo, encomenda_id, encomenda_ids, aviso_encomenda)
  values (novo, alvo, public.autor_do_recado(), 'texto', texto, cotacao, ids[1], ids, aviso);
  perform set_config('conecta.escrevendo_recado', '', true);
  update public.conversas set atualizado_em = now() where id = alvo;
  return novo;
end;
$$;
revoke all on function public.escrever_recado(text, text, text, text, uuid[], text) from public, anon, authenticated;

-- ------------------------------------------------------------
-- A CHEGADA E O PROBLEMA: a regra separada da porta
-- (o mesmo texto de cotador-encomendas.sql; os botões não mudam)
-- ------------------------------------------------------------

create or replace function public.chegada_do_fornecedor(ids uuid[], quem text)
returns table (id uuid, vendedor_id text, situacao text, mensagem_id text) language plpgsql security definer set search_path = public as $$
declare
  diretas text[] := (select c.lojas_que_recebem from public.config_compras c);
  mudaram uuid[];
  ms text[];
begin
  with u as (
    update public.encomendas e
       set situacao        = case when e.loja is null or e.loja = any(diretas) then 'em_conferencia' else 'em_transferencia' end,
           conferencia_em  = case when e.loja is null or e.loja = any(diretas) then now() end,
           conferencia_por = case when e.loja is null or e.loja = any(diretas) then quem end,
           transferencia_em  = case when e.loja is null or e.loja = any(diretas) then null else now() end,
           transferencia_por = case when e.loja is null or e.loja = any(diretas) then null else quem end
     where e.id = any(ids) and e.situacao = 'pedido_realizado'
    returning e.id
  ) select array_agg(u.id) into mudaram from u;
  -- Um recado por passo: quem está em conferência e quem segue em transferência
  select array_agg(a.mensagem_id) into ms
    from (select * from public.avisar_encomendas(
                          array(select x.id from public.encomendas x where x.id = any(mudaram) and x.situacao = 'em_conferencia'), 'em_conferencia')
          union all
          select * from public.avisar_encomendas(
                          array(select x.id from public.encomendas x where x.id = any(mudaram) and x.situacao = 'em_transferencia'), 'em_transferencia')) a;
  return query select * from public.mudaram_e_avisos(mudaram, ms);
end;
$$;
revoke all on function public.chegada_do_fornecedor(uuid[], text) from public, anon, authenticated;

create or replace function public.marcar_em_conferencia(ids uuid[])
returns table (id uuid, vendedor_id text, situacao text, mensagem_id text) language plpgsql security definer set search_path = public as $$
begin
  if not public.posso_atender_fila() then
    raise exception 'Só Compras ou TI marcam a chegada' using errcode = '42501';
  end if;
  return query select * from public.chegada_do_fornecedor(ids, public.meu_colaborador_id());
end;
$$;
revoke all on function public.marcar_em_conferencia(uuid[]) from public, anon;
grant execute on function public.marcar_em_conferencia(uuid[]) to authenticated;

create or replace function public.registrar_problema(encomenda uuid, tipo text, detalhe text, quem text)
returns text language plpgsql security definer set search_path = public as $$
declare
  e public.encomendas%rowtype;
begin
  select * into e from public.encomendas where id = encomenda for update;
  if e.id is null then
    raise exception 'Encomenda não encontrada';
  end if;
  if e.situacao not in ('pedido_realizado', 'em_transferencia', 'em_conferencia', 'recebida') then
    raise exception 'Problema só depois do pedido feito e antes da entrega';
  end if;
  if tipo is null or tipo not in ('errada', 'faltou', 'avariada', 'preco', 'outro') then
    raise exception 'Escolha o problema: errada, faltou, avariada, preço ou outro';
  end if;
  if tipo = 'outro' and nullif(btrim(detalhe), '') is null then
    raise exception 'Descreva o problema';
  end if;
  update public.encomendas
     set problema = tipo, problema_detalhe = nullif(btrim(detalhe), ''), problema_em = now(), problema_por = quem,
         problema_resolvido_em = null, problema_resolvido_por = null, problema_resolucao = null
   where id = e.id;
  return public.avisar_encomenda(e.id, 'problema',
            (select case tipo when 'errada' then 'Peça errada' when 'faltou' then 'Faltou peça' when 'avariada' then 'Avariada'
                              when 'preco' then 'Preço diferente' else 'Outro' end)
            || coalesce(' — ' || nullif(btrim(detalhe), ''), ''));
end;
$$;
revoke all on function public.registrar_problema(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.marcar_problema(encomenda uuid, tipo text, detalhe text)
returns text language plpgsql security definer set search_path = public as $$
declare
  e public.encomendas%rowtype;
begin
  select * into e from public.encomendas where id = encomenda for update;
  if e.id is null or (e.vendedor_id is distinct from public.meu_colaborador_id() and not public.posso_atender_fila()) then
    raise exception 'Encomenda não encontrada';
  end if;
  return public.registrar_problema(e.id, tipo, detalhe, public.meu_colaborador_id());
end;
$$;
revoke all on function public.marcar_problema(uuid, text, text) from public, anon;
grant execute on function public.marcar_problema(uuid, text, text) to authenticated;

-- ------------------------------------------------------------
-- O RECEBIMENTO
--
-- Recebe uma lista de até 500 eventos:
--   { evento_id, conecta_id, situacao, quantidade_recebida, problema,
--     problema_detalhe, ocorrido_em,
--     nota: { numero_nf, controle, loja, fornecedor_codigo, lancada_em,
--             conferencia_iniciada_em, conferencia_concluida_em } }
-- Devolve { aplicadas, repetidas, recusadas: [{ evento_id, motivo }], recados: [id] }.
--
-- O evento recusado também fica registrado (com o motivo): mandar de novo
-- o mesmo evento_id devolve "repetida", não outra recusa.
-- A encomenda sem quem fez o pedido (colaborador apagado) guarda a nota,
-- mas não muda: falta quem assine o recado, e o botão de Compras resolve.
-- ------------------------------------------------------------

-- O texto dos avisos que só o sistema das notas dá (a NF lançada, a
-- conferência concluída). As linhas das peças saem de `texto_do_aviso`, no
-- formato de todos os recados: só a abertura é daqui.
create or replace function public.texto_do_aviso_das_notas(aviso text, ids uuid[], extra text)
returns text language sql stable security definer set search_path = public as $$
  select case aviso
           when 'nota_lancada' then 'A nota fiscal da sua peça foi lançada e aguarda a conferência:'
           when 'conferida'    then 'A conferência da sua peça foi concluída:'
         end
         || substr(t, position(E'\n' in t))
    from (select public.texto_do_aviso('problema', ids, extra) as t) x;
$$;
revoke all on function public.texto_do_aviso_das_notas(text, uuid[], text) from public, anon, authenticated;

create or replace function public.encomendas_receber_das_notas(p_atualizacoes jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  a         jsonb;
  ev        text;
  achada    uuid;
  enc       uuid;
  sit       text;
  qtd       integer;
  prob      text;
  det       text;
  quando    timestamptz;
  lancada   timestamptz;
  iniciada  timestamptz;
  concluida timestamptz;
  motivo    text;
  e         public.encomendas%rowtype;
  aplicadas integer := 0;
  repetidas integer := 0;
  recusadas jsonb := '[]'::jsonb;
  chegaram  uuid[] := '{}';
  lancadas  jsonb := '[]'::jsonb;
  conferidas jsonb := '[]'::jsonb;
  vendidas  uuid[] := '{}';
  problemas jsonb := '[]'::jsonb;
  recados   text[] := '{}';
  g         record;
  p         jsonb;
begin
  if not coalesce((select c.integracao_notas_ligada from public.config_compras c), false) then
    raise exception 'A integração com o sistema das notas está desligada' using errcode = '55000';
  end if;
  if jsonb_typeof(p_atualizacoes) is distinct from 'array' or jsonb_array_length(p_atualizacoes) > 500 then
    raise exception 'Mande uma lista de até 500 atualizações' using errcode = '22023';
  end if;

  for a in select x.v from jsonb_array_elements(p_atualizacoes) with ordinality as x(v, n) order by x.n loop
    ev := case when jsonb_typeof(a) = 'object' then nullif(btrim(a ->> 'evento_id'), '') end;
    if ev is null or length(ev) > 100 then
      recusadas := recusadas || jsonb_build_object('evento_id', left(ev, 100), 'motivo', 'evento_id vazio ou com mais de 100 caracteres');
      continue;
    end if;
    if exists (select 1 from public.encomendas_eventos_notas x where x.evento_id = ev) then
      repetidas := repetidas + 1;
      continue;
    end if;

    achada := null; enc := null; sit := null; qtd := null; prob := null; det := null;
    quando := null; lancada := null; iniciada := null; concluida := null; motivo := null;
    begin
      enc       := (a ->> 'conecta_id')::uuid;
      sit       := a ->> 'situacao';
      qtd       := (a ->> 'quantidade_recebida')::integer;
      prob      := nullif(btrim(a ->> 'problema'), '');
      det       := left(nullif(btrim(a ->> 'problema_detalhe'), ''), 300);
      quando    := (a ->> 'ocorrido_em')::timestamptz;
      lancada   := (a -> 'nota' ->> 'lancada_em')::timestamptz;
      iniciada  := (a -> 'nota' ->> 'conferencia_iniciada_em')::timestamptz;
      concluida := (a -> 'nota' ->> 'conferencia_concluida_em')::timestamptz;
    exception when data_exception then
      motivo := 'campo em formato inválido';
    end;
    motivo := coalesce(motivo, case
      when enc is null then 'sem conecta_id'
      when sit is null or sit not in ('nota_lancada', 'em_conferencia', 'conferida', 'vendida')
        then 'situação desconhecida: use nota_lancada, em_conferencia, conferida ou vendida'
      when quando is null then 'sem ocorrido_em'
      when qtd is not null and (qtd < 0 or qtd > 999) then 'quantidade_recebida fora de 0 a 999'
      when prob is not null and prob not in ('faltou', 'avariada', 'errada')
        then 'problema desconhecido: use faltou, avariada ou errada'
      when prob is not null and sit <> 'conferida' then 'problema só na conferência concluída'
    end);
    if motivo is null then
      select * into e from public.encomendas x where x.id = enc for update;
      achada := e.id;
      if achada is null then
        motivo := 'encomenda não encontrada';
      end if;
    end if;

    insert into public.encomendas_eventos_notas (evento_id, encomenda_id, situacao, ocorrido_em, resultado, pacote)
    values (ev, achada, left(sit, 40), quando, coalesce(motivo, 'aplicado'), a);
    if motivo is not null then
      recusadas := recusadas || jsonb_build_object('evento_id', ev, 'motivo', motivo);
      continue;
    end if;

    -- A nota: o que veio agora vale; o que não veio fica como estava
    update public.encomendas x
       set nota_numero            = coalesce(left(nullif(btrim(a -> 'nota' ->> 'numero_nf'), ''), 30), x.nota_numero),
           nota_controle          = coalesce(left(nullif(btrim(a -> 'nota' ->> 'controle'), ''), 30), x.nota_controle),
           nota_loja              = coalesce(left(nullif(btrim(a -> 'nota' ->> 'loja'), ''), 40), x.nota_loja),
           nota_fornecedor_codigo = coalesce(left(nullif(btrim(a -> 'nota' ->> 'fornecedor_codigo'), ''), 30), x.nota_fornecedor_codigo),
           nota_lancada_em               = coalesce(lancada, case when sit = 'nota_lancada' then quando end, x.nota_lancada_em),
           nota_conferencia_iniciada_em  = coalesce(iniciada, case when sit = 'em_conferencia' then quando end, x.nota_conferencia_iniciada_em),
           nota_conferencia_concluida_em = coalesce(concluida, case when sit = 'conferida' then quando end, x.nota_conferencia_concluida_em),
           quantidade_recebida    = case when sit = 'conferida' and qtd is not null then qtd else x.quantidade_recebida end
     where x.id = achada;
    aplicadas := aplicadas + 1;

    if sit in ('em_conferencia', 'conferida') and e.situacao = 'pedido_realizado' and not (achada = any(chegaram)) then
      chegaram := chegaram || achada;
    end if;
    -- OS AVISOS DE CADA PASSO (Elias, 23/12/2026: "todos os passos"): a NF
    -- lançada e a conferência concluída também chegam ao vendedor
    if sit = 'nota_lancada' and e.situacao = 'pedido_realizado' then
      lancadas := lancadas || jsonb_build_object('id', achada, 'nf', coalesce(nullif(btrim(a -> 'nota' ->> 'numero_nf'), ''), 'sem número'));
    end if;
    -- Quem já marcou "Recebi" não precisa saber que a conferência terminou
    if sit = 'conferida' and qtd is not null and e.situacao in ('pedido_realizado', 'em_transferencia', 'em_conferencia') then
      conferidas := conferidas || jsonb_build_object('id', achada, 'veio', qtd, 'de', e.quantidade);
    end if;
    -- A VENDA CONFIRMADA PELO RSYS (lá): a peça foi para o cliente
    if sit = 'vendida' then
      vendidas := vendidas || achada;
    end if;
    if prob is not null then
      problemas := problemas || jsonb_build_object('id', achada, 'tipo', prob, 'detalhe', det);
    end if;
  end loop;

  -- A chegada: a regra do botão de Compras. Um recado por vendedor, assinado
  -- por quem fez o pedido
  for g in
    select x.pedido_por, array_agg(x.id order by x.criada_em) as ids
      from public.encomendas x
     where x.id = any(chegaram) and x.pedido_por is not null
     group by x.pedido_por
  loop
    perform set_config('conecta.recado_em_nome_de', g.pedido_por, true);
    recados := recados || array(select c.mensagem_id from public.chegada_do_fornecedor(g.ids, null) c where c.mensagem_id is not null);
  end loop;

  -- A NF lançada: um recado por vendedor e por nota, assinado por quem fez o pedido
  for g in
    select x.pedido_por, x.vendedor_id, l.v ->> 'nf' as nf, array_agg(x.id order by x.criada_em) as ids
      from jsonb_array_elements(lancadas) as l(v)
      join public.encomendas x on x.id = (l.v ->> 'id')::uuid
     where x.pedido_por is not null and x.vendedor_id is not null
     group by x.pedido_por, x.vendedor_id, l.v ->> 'nf'
  loop
    perform set_config('conecta.recado_em_nome_de', g.pedido_por, true);
    recados := recados || public.escrever_recado(g.vendedor_id,
                 public.texto_do_aviso_das_notas('nota_lancada', g.ids, 'NF ' || g.nf), 'nota_lancada', null, g.ids);
  end loop;

  -- A conferência concluída: um recado por encomenda, com quanto veio
  for p in select x.v from jsonb_array_elements(conferidas) as x(v) loop
    select * into e from public.encomendas x where x.id = (p ->> 'id')::uuid;
    continue when e.pedido_por is null or e.vendedor_id is null;
    perform set_config('conecta.recado_em_nome_de', e.pedido_por, true);
    recados := recados || public.escrever_recado(e.vendedor_id,
                 public.texto_do_aviso_das_notas('conferida', array[e.id],
                   'Veio ' || (p ->> 'veio') || ' de ' || (p ->> 'de')
                   || case when (p ->> 'veio')::int < (p ->> 'de')::int then ' — o restante ainda vem' else '' end),
                 'conferida', null, array[e.id]);
  end loop;

  -- A venda confirmada pelo RSYS: entregue ao cliente, e os lembretes param.
  -- Cancelada ou já entregue fica como está.
  update public.encomendas x
     set situacao = 'entregue', entregue_em = coalesce(x.entregue_em, now())
   where x.id = any(vendidas)
     and x.situacao in ('pedido_realizado', 'em_transferencia', 'em_conferencia', 'recebida');

  -- A divergência da conferência vira o Problema da encomenda. Um problema
  -- ainda aberto já está com Compras: a nota não troca o que alguém marcou
  for p in select x.v from jsonb_array_elements(problemas) as x(v) loop
    select * into e from public.encomendas x where x.id = (p ->> 'id')::uuid for update;
    continue when coalesce(e.pedido_por is null
                           or (e.problema is not null and e.problema_resolvido_em is null)
                           or e.situacao not in ('pedido_realizado', 'em_transferencia', 'em_conferencia', 'recebida'), true);
    perform set_config('conecta.recado_em_nome_de', e.pedido_por, true);
    recados := recados || public.registrar_problema(e.id, p ->> 'tipo',
                 'Conferência da NF ' || coalesce(e.nota_numero, 'sem número') || coalesce(': ' || (p ->> 'detalhe'), ''), null);
  end loop;
  perform set_config('conecta.recado_em_nome_de', '', true);

  return jsonb_build_object(
    'aplicadas', aplicadas,
    'repetidas', repetidas,
    'recusadas', recusadas,
    'recados', to_jsonb(array(select distinct r from unnest(recados) as r where r is not null order by r)));
end;
$$;
revoke all on function public.encomendas_receber_das_notas(jsonb) from public, anon, authenticated;
grant execute on function public.encomendas_receber_das_notas(jsonb) to service_role;

-- ------------------------------------------------------------
-- AS TELAS LEEM A NOTA: a NF, quando foi lançada e quanto veio
-- (o mesmo texto de cotador-encomendas.sql; um teste confere). Só
-- acrescentam colunas no fim: o resto da leitura é o de antes.
-- ------------------------------------------------------------

drop function if exists public.minhas_encomendas();
create or replace function public.minhas_encomendas()
returns table (
  id uuid, codigo text, codigo_cotado text, origem text, fornecedor_nome text, marca text, descricao text,
  venda numeric, custo numeric, prazo text, quantidade integer, observacao text, situacao text,
  criada_em timestamptz, cancelavel_ate timestamptz, cancelada_em timestamptz, motivo_cancelamento text,
  pedido_em timestamptz, conferencia_em timestamptz, recebida_em timestamptz,
  transferencia_em timestamptz, entregue_em timestamptz,
  problema text, problema_detalhe text, problema_em timestamptz, problema_resolvido_em timestamptz, problema_resolucao text,
  desistiu_em timestamptz, nota_numero text, nota_lancada_em timestamptz, quantidade_recebida integer
)
language plpgsql stable security definer set search_path = public as $$
declare
  ve_custo boolean := public.posso_ver_custo();
begin
  return query
    select e.id, e.codigo, e.codigo_cotado, e.origem, e.fornecedor_nome, e.marca, e.descricao,
           e.venda, case when ve_custo then e.custo end, e.prazo, e.quantidade, e.observacao, e.situacao,
           e.criada_em, e.cancelavel_ate, e.cancelada_em, e.motivo_cancelamento,
           e.pedido_em, e.conferencia_em, e.recebida_em,
           e.transferencia_em, e.entregue_em,
           e.problema, e.problema_detalhe, e.problema_em, e.problema_resolvido_em, e.problema_resolucao,
           e.desistiu_em, e.nota_numero, e.nota_lancada_em, e.quantidade_recebida
      from public.encomendas e
     where e.vendedor_id = public.meu_colaborador_id()
       and (e.situacao not in ('cancelada', 'entregue') or e.criada_em > now() - interval '30 days')
     order by e.criada_em desc;
end;
$$;
revoke all on function public.minhas_encomendas() from public, anon;
grant execute on function public.minhas_encomendas() to authenticated;

drop function if exists public.encomendas_de_compras(text[]);
create or replace function public.encomendas_de_compras(situacoes text[])
returns table (
  id uuid, codigo text, origem text, fornecedor_chave text, fornecedor_nome text, pedido_minimo numeric,
  marca text, descricao text, local text, venda numeric, custo numeric, prazo text, quantidade integer,
  observacao text, situacao text, vendedor_id text, nome_do_vendedor text, loja text,
  criada_em timestamptz, pedido_em timestamptz, conferencia_em timestamptz,
  cancelada_em timestamptz, cancelada_pelo_vendedor boolean, motivo_cancelamento text, recebida_em timestamptz,
  transferencia_em timestamptz, entregue_em timestamptz,
  problema text, problema_detalhe text, problema_em timestamptz, problema_resolvido_em timestamptz, problema_resolucao text,
  desistiu_em timestamptz, cotada_em timestamptz, preco_consultado_em timestamptz, previsao_chegada date,
  nota_numero text, nota_lancada_em timestamptz, quantidade_recebida integer
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.posso_atender_fila() then
    raise exception 'Só Compras ou TI veem os pedidos' using errcode = '42501';
  end if;
  return query
    select e.id, e.codigo, e.origem, e.fornecedor_chave, e.fornecedor_nome, f.pedido_minimo,
           e.marca, e.descricao, e.local, e.venda, e.custo, e.prazo, e.quantidade,
           e.observacao, e.situacao, e.vendedor_id, c.nome, e.loja,
           e.criada_em, e.pedido_em, e.conferencia_em,
           e.cancelada_em, e.cancelada_por is not distinct from e.vendedor_id, e.motivo_cancelamento, e.recebida_em,
           e.transferencia_em, e.entregue_em,
           e.problema, e.problema_detalhe, e.problema_em, e.problema_resolvido_em, e.problema_resolucao,
           e.desistiu_em, e.cotada_em, e.preco_consultado_em, e.previsao_chegada,
           e.nota_numero, e.nota_lancada_em, e.quantidade_recebida
      from public.encomendas e
      left join public.fornecedores_b2b f on f.chave = e.fornecedor_chave
      left join public.colaboradores c on c.id = e.vendedor_id
     where e.situacao = any(situacoes)
       -- As que terminaram só as de hoje; recebida ainda não terminou (falta entregar)
       and (e.situacao not in ('cancelada', 'entregue')
            or coalesce(e.cancelada_em, e.entregue_em) >= (public.hoje_brasilia()::timestamp at time zone 'America/Sao_Paulo'))
     order by e.criada_em;
end;
$$;
revoke all on function public.encomendas_de_compras(text[]) from public, anon;
grant execute on function public.encomendas_de_compras(text[]) to authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- CONFERÊNCIA: tudo true, e a integração desligada
-- ------------------------------------------------------------
select
  (select count(*) = 8 from information_schema.columns
    where table_schema = 'public' and table_name = 'encomendas'
      and column_name in ('nota_numero', 'nota_controle', 'nota_loja', 'nota_fornecedor_codigo', 'nota_lancada_em',
                          'nota_conferencia_iniciada_em', 'nota_conferencia_concluida_em', 'quantidade_recebida')) as colunas_da_nota,
  (select not integracao_notas_ligada from public.config_compras) as integracao_desligada,
  (to_regclass('public.encomendas_eventos_notas') is not null) as tabela_de_eventos,
  (to_regprocedure('public.encomendas_receber_das_notas(jsonb)') is not null) as funcao_de_receber,
  (to_regprocedure('public.chegada_do_fornecedor(uuid[], text)') is not null) as regra_da_chegada,
  (to_regprocedure('public.registrar_problema(uuid, text, text, text)') is not null) as regra_do_problema,
  (select prosrc like '%chegada_do_fornecedor%' from pg_proc where oid = 'public.marcar_em_conferencia(uuid[])'::regprocedure) as botao_usa_a_regra,
  (select prosrc like '%autor_do_recado%' from pg_proc where oid = 'public.escrever_recado(text, text, text, text, uuid[], text)'::regprocedure) as recado_sem_login,
  not has_function_privilege('authenticated', 'public.encomendas_receber_das_notas(jsonb)', 'execute') as ninguem_logado_chama,
  (select count(*) = 2 from pg_proc where proname in ('minhas_encomendas', 'encomendas_de_compras')
      and pronamespace = 'public'::regnamespace and prosrc like '%quantidade_recebida%') as telas_leem_a_nota;
