-- ============================================================
-- ENCOMENDAS ↔ SISTEMA DAS NOTAS — PARTE 2: O ENVIO
-- (pedido do Elias, 18/12/2026: "o ciclo sem digitar duas vezes")
--
-- Delta. Pode ser executado mais de uma vez. Depende de cotador-banco.sql,
-- cotador-encomendas.sql e encomendas-sistema-notas.sql (parte 1).
--
-- A encomenda que Compras pede ao fornecedor vai sozinha para o sistema das
-- notas, para a peça ser esperada lá sem ninguém digitar de novo. Cancelada
-- depois de enviada, o cancelamento vai também.
--
-- SEM GATILHO NA TABELA DAS ENCOMENDAS, de propósito ("isso não pode afetar
-- nada"): os botões de Compras gravam exatamente como antes. Quem descobre o
-- que falta enviar é a função abaixo, chamada de minuto em minuto pelo
-- agendamento (encomendas-envio-agendar.sql), que só acorda a Edge Function
-- `enviar-encomendas-notas` quando há o que enviar.
--
-- O QUE VAI: código, descrição, marca, fornecedor (a sigla, o nome e o código
-- RSYS, quando o fornecedor B2B tiver), quantidade, custo da peça, loja, nome
-- do vendedor, observação, situação, data do pedido, prazo e previsão.
--
-- O CUSTO E A OBSERVAÇÃO PASSARAM A IR (Elias, 23/12/2026: "essas
-- informações precisam ser preenchidas com a encomenda que será feita
-- através do conecta"). Lá a encomenda digitada tem "Valor de custo" e a
-- observação (o nome do cliente), e quem trabalha lá já vê os dois; a
-- encomenda do CONECTA tem de chegar igual. Nenhum dos dois vai para o chat
-- nem para a tela do Balcão: só para o sistema das notas, pela chave.
--
-- A DATA DE CORTE: só as pedidas a partir de `integracao_notas_desde`. As
-- de antes seguem digitadas à mão lá, e nada se duplica. Desligada a
-- integração (ou sem data de corte), nada sai.
-- ============================================================

-- ------------------------------------------------------------
-- O CÓDIGO RSYS DO FORNECEDOR (o "F…" da nota), preenchido uma vez
-- ------------------------------------------------------------
alter table public.fornecedores_b2b
  add column if not exists codigo_rsys text check (codigo_rsys ~ '^[A-Z0-9]{1,20}$');

-- A data de corte: preenchida ao ligar a integração
alter table public.config_compras
  add column if not exists integracao_notas_desde timestamptz;

-- O que já foi enviado de cada encomenda, e o que falhou
create table if not exists public.encomendas_envio_notas (
  encomenda_id           uuid primary key references public.encomendas(id) on delete cascade,
  enviada_em             timestamptz,  -- o sistema das notas aceitou a encomenda
  cancelamento_enviado_em timestamptz, -- aceitou o cancelamento
  tentativas             integer not null default 0,
  ultima_tentativa_em    timestamptz,
  ultimo_erro            text
);
alter table public.encomendas_envio_notas enable row level security;
-- Sem política: ninguém lê nem grava pela API; só as funções abaixo
revoke all on table public.encomendas_envio_notas from anon, authenticated;

-- O NOME DO VENDEDOR LÁ, quando a regra do nome não acha (apelido). Lá a
-- lista de vendedores chama alguns pelo apelido ("Marcão"); o nome completo do
-- CONECTA não leva a ele. Esta tabela diz, só para esses: este colaborador, no
-- sistema das notas, é fulano (Elias, 23/12/2026). Lá o nome só vale se
-- estiver na lista da mesma loja. Preenchida por SQL (tem nome de gente: o
-- arquivo fica fora do repositório); ninguém lê pela API.
create table if not exists public.vendedores_no_sistema_das_notas (
  colaborador_id text primary key references public.colaboradores(id) on delete cascade,
  nome_la        text not null check (char_length(btrim(nome_la)) between 1 and 120)
);
alter table public.vendedores_no_sistema_das_notas enable row level security;
revoke all on table public.vendedores_no_sistema_das_notas from anon, authenticated;

-- A procura de minuto em minuto lê só as pedidas, pela data do pedido
create index if not exists encomendas_pedido_em on public.encomendas (pedido_em) where pedido_em is not null;

-- ------------------------------------------------------------
-- O QUE FALTA ENVIAR
--
-- Nova: pedida depois do corte, ainda não aceita lá, e não cancelada
-- (cancelada antes de ir não precisa ir). Cancelamento: já aceita lá,
-- cancelada aqui, cancelamento ainda não aceito.
--
-- Depois de uma falha, espera 1 minuto por tentativa (até 30) antes de
-- tentar de novo: o sistema das notas fora do ar não vira uma chamada por
-- minuto para sempre.
-- ------------------------------------------------------------
create or replace function public.encomendas_envio_notas_pendentes(p_limite integer default 200)
returns table (encomenda_id uuid, acao text)
language sql stable security definer set search_path = public as $$
  with cfg as (
    select c.integracao_notas_desde as desde
      from public.config_compras c
     where c.integracao_notas_ligada and c.integracao_notas_desde is not null
  )
  select e.id, case when s.enviada_em is null then 'enviar' else 'cancelar' end
    from cfg
    join public.encomendas e on e.pedido_em >= cfg.desde
    left join public.encomendas_envio_notas s on s.encomenda_id = e.id
   where ((s.enviada_em is null and e.situacao <> 'cancelada')
       or (s.enviada_em is not null and e.situacao = 'cancelada' and s.cancelamento_enviado_em is null))
     and (s.ultima_tentativa_em is null
       or s.ultima_tentativa_em <= now() - make_interval(mins => least(s.tentativas, 30)))
   order by e.pedido_em, e.id
   limit greatest(1, least(coalesce(p_limite, 200), 500));
$$;
revoke all on function public.encomendas_envio_notas_pendentes(integer) from public, anon, authenticated;

-- Para o agendamento: há o que enviar? (não acorda a Edge Function à toa)
create or replace function public.encomendas_envio_notas_tem_pendente()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.encomendas_envio_notas_pendentes(1));
$$;
revoke all on function public.encomendas_envio_notas_tem_pendente() from public, anon, authenticated;

-- ------------------------------------------------------------
-- O LOTE A ENVIAR, no formato do contrato
-- { "encomendas": [...], "canceladas": [conecta_id] }
-- ------------------------------------------------------------
create or replace function public.encomendas_envio_notas_lote(p_limite integer default 200)
returns jsonb language sql stable security definer set search_path = public as $$
  with p as (select * from public.encomendas_envio_notas_pendentes(p_limite))
  select jsonb_build_object(
    'encomendas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'conecta_id',       e.id,
               'codigo',           e.codigo,
               'descricao',        e.descricao,
               'marca',            e.marca,
               'fornecedor_codigo', f.codigo_rsys,
               'fornecedor_nome',  e.fornecedor_nome,
               -- Como lá se digita: curto e em maiúsculas ("CHG", não "CHG Automotiva")
               'fornecedor_sigla', upper(coalesce(e.fornecedor_chave, e.fornecedor_nome)),
               'quantidade',       e.quantidade,
               'custo',            e.custo,
               'loja',             e.loja,
               'vendedor_nome',    v.nome,
               -- O nome lá, quando a regra do nome não acha (apelido); senão nulo
               'vendedor_nome_la', vl.nome_la,
               'observacao',       e.observacao,
               'situacao',         e.situacao,
               'pedido_em',        e.pedido_em,
               'prazo_texto',      e.prazo,
               'previsao_chegada', e.previsao_chegada
             ) order by e.pedido_em, e.id)
        from p
        join public.encomendas e on e.id = p.encomenda_id
        left join public.fornecedores_b2b f on f.chave = e.fornecedor_chave
        left join public.colaboradores v on v.id = e.vendedor_id
        left join public.vendedores_no_sistema_das_notas vl on vl.colaborador_id = e.vendedor_id
       where p.acao = 'enviar'), '[]'::jsonb),
    -- Com o destino que Compras deu quando o cliente desistiu (devolver ou
    -- estoque); nulo quando foi só cancelada (Elias, 23/12/2026)
    'canceladas', coalesce((
      select jsonb_agg(jsonb_build_object('conecta_id', p.encomenda_id, 'destino', e.destino_da_peca) order by p.encomenda_id)
        from p
        join public.encomendas e on e.id = p.encomenda_id
       where p.acao = 'cancelar'), '[]'::jsonb)
  );
$$;
revoke all on function public.encomendas_envio_notas_lote(integer) from public, anon, authenticated;
grant execute on function public.encomendas_envio_notas_lote(integer) to service_role;

-- ------------------------------------------------------------
-- O QUE VOLTOU DO SISTEMA DAS NOTAS
--
-- p_aceitas: as encomendas novas que lá aceitou; p_canceladas_aceitas: os
-- cancelamentos aceitos; p_falhas: [{ conecta_id, motivo }] — recusadas
-- lá, ou o lote inteiro quando a chamada falhou. A falha conta uma
-- tentativa e espera antes de ir de novo.
-- ------------------------------------------------------------
create or replace function public.encomendas_envio_notas_resultado(
  p_aceitas uuid[], p_canceladas_aceitas uuid[], p_falhas jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  aceitas integer := 0;
  canceladas integer := 0;
  falhas integer := 0;
begin
  if p_falhas is not null and jsonb_typeof(p_falhas) <> 'array' then
    raise exception 'As falhas vêm numa lista' using errcode = '22023';
  end if;

  insert into public.encomendas_envio_notas as s (encomenda_id, enviada_em, tentativas, ultima_tentativa_em, ultimo_erro)
  select e.id, now(), 0, now(), null
    from public.encomendas e where e.id = any(coalesce(p_aceitas, '{}'))
  on conflict (encomenda_id) do update
     set enviada_em = coalesce(s.enviada_em, excluded.enviada_em), tentativas = 0,
         ultima_tentativa_em = excluded.ultima_tentativa_em, ultimo_erro = null;
  get diagnostics aceitas = row_count;

  update public.encomendas_envio_notas s
     set cancelamento_enviado_em = coalesce(s.cancelamento_enviado_em, now()), tentativas = 0,
         ultima_tentativa_em = now(), ultimo_erro = null
   where s.encomenda_id = any(coalesce(p_canceladas_aceitas, '{}')) and s.enviada_em is not null;
  get diagnostics canceladas = row_count;

  insert into public.encomendas_envio_notas as s (encomenda_id, tentativas, ultima_tentativa_em, ultimo_erro)
  select e.id, 1, now(), left(coalesce(nullif(btrim(f ->> 'motivo'), ''), 'sem motivo'), 300)
    from jsonb_array_elements(coalesce(p_falhas, '[]'::jsonb)) f
    join public.encomendas e on e.id::text = f ->> 'conecta_id'
  on conflict (encomenda_id) do update
     set tentativas = s.tentativas + 1, ultima_tentativa_em = excluded.ultima_tentativa_em,
         ultimo_erro = excluded.ultimo_erro;
  get diagnostics falhas = row_count;

  return jsonb_build_object('aceitas', aceitas, 'canceladas', canceladas, 'falhas', falhas);
end;
$$;
revoke all on function public.encomendas_envio_notas_resultado(uuid[], uuid[], jsonb) from public, anon, authenticated;
grant execute on function public.encomendas_envio_notas_resultado(uuid[], uuid[], jsonb) to service_role;

-- ------------------------------------------------------------
-- O QUE COMPRAS VÊ E AJUSTA (a mesma porta das outras configurações de
-- Compras: posso_atender_fila)
--
-- A situação do envio, para o aviso no Painel: atrasada é a encomenda que
-- devia ter ido há mais de 15 minutos e não foi aceita lá (o agendamento
-- roda de minuto em minuto). E o código RSYS de cada fornecedor B2B.
-- ------------------------------------------------------------
create or replace function public.integracao_notas_de_compras()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg public.config_compras%rowtype;
begin
  if not public.posso_atender_fila() then
    raise exception 'Só Compras ou TI veem a integração' using errcode = '42501';
  end if;
  select * into cfg from public.config_compras;
  return jsonb_build_object(
    'ligada', cfg.integracao_notas_ligada and cfg.integracao_notas_desde is not null,
    'desde', cfg.integracao_notas_desde,
    'atrasadas', (
      select count(*)
        from public.encomendas e
        left join public.encomendas_envio_notas s on s.encomenda_id = e.id
       where cfg.integracao_notas_ligada and e.pedido_em >= cfg.integracao_notas_desde
         and ((s.enviada_em is null and e.situacao <> 'cancelada' and e.pedido_em < now() - interval '15 minutes')
           or (s.enviada_em is not null and e.situacao = 'cancelada' and s.cancelamento_enviado_em is null
               and e.cancelada_em < now() - interval '15 minutes'))),
    'ultimo_erro', (
      select s.ultimo_erro from public.encomendas_envio_notas s
       where s.ultimo_erro is not null order by s.ultima_tentativa_em desc limit 1),
    'fornecedores', coalesce((
      select jsonb_agg(jsonb_build_object('chave', f.chave, 'nome', f.nome, 'codigo_rsys', f.codigo_rsys) order by f.ordem, f.nome)
        from public.fornecedores_b2b f where f.ativo), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.integracao_notas_de_compras() from public, anon;
grant execute on function public.integracao_notas_de_compras() to authenticated;

-- O código RSYS do fornecedor: letras e números, em maiúsculas; vazio apaga
create or replace function public.alterar_codigo_rsys(fornecedor text, codigo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  novo text := nullif(upper(btrim(coalesce(codigo, ''))), '');
begin
  if not public.posso_atender_fila() then
    raise exception 'Só Compras ou TI cuidam do código RSYS' using errcode = '42501';
  end if;
  if novo is not null and novo !~ '^[A-Z0-9]{1,20}$' then
    raise exception 'O código RSYS tem só letras e números (até 20)';
  end if;
  update public.fornecedores_b2b set codigo_rsys = novo where chave = fornecedor;
  if not found then
    raise exception 'Fornecedor não encontrado';
  end if;
end;
$$;
revoke all on function public.alterar_codigo_rsys(text, text) from public, anon;
grant execute on function public.alterar_codigo_rsys(text, text) to authenticated;

-- ------------------------------------------------------------
-- A BUSCA DO QUE ACONTECEU LÁ (Elias, 23/12/2026: "CONECTA busca")
--
-- O sistema das notas não tem agendamento: guarda cada evento (nota
-- lançada, em conferência, conferida) numa fila numerada, e a Edge
-- Function `enviar-encomendas-notas` vem buscar o que passou do marcador.
-- O marcador só avança depois de os eventos entrarem em
-- `encomendas_receber_das_notas` — e lá cada evento_id entra uma vez só.
-- ------------------------------------------------------------
alter table public.config_compras
  add column if not exists integracao_notas_marcador bigint not null default 0;

create or replace function public.encomendas_notas_marcador()
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce((select c.integracao_notas_marcador from public.config_compras c limit 1), 0);
$$;
revoke all on function public.encomendas_notas_marcador() from public, anon, authenticated;
grant execute on function public.encomendas_notas_marcador() to service_role;

-- Só para a frente: uma resposta velha, chegando atrasada, não volta o marcador
create or replace function public.encomendas_notas_marcador_salvar(p_marcador bigint)
returns bigint language sql security definer set search_path = public as $$
  update public.config_compras
     set integracao_notas_marcador = greatest(integracao_notas_marcador, coalesce(p_marcador, 0))
   where true
  returning integracao_notas_marcador;
$$;
revoke all on function public.encomendas_notas_marcador_salvar(bigint) from public, anon, authenticated;
grant execute on function public.encomendas_notas_marcador_salvar(bigint) to service_role;

-- O agendamento chama a função quando há o que enviar, ou — ligada a
-- integração — no horário das lojas, para buscar (segunda a sábado, 7h–20h
-- de Brasília). Fora disso, nenhuma chamada.
drop function if exists public.encomendas_notas_ha_o_que_fazer();
create or replace function public.encomendas_notas_ha_o_que_fazer(p_agora timestamptz default now())
returns boolean language sql stable security definer set search_path = public as $$
  select public.encomendas_envio_notas_tem_pendente()
      or (coalesce((select c.integracao_notas_ligada from public.config_compras c limit 1), false)
          and extract(isodow from p_agora at time zone 'America/Sao_Paulo') between 1 and 6
          and extract(hour from p_agora at time zone 'America/Sao_Paulo') between 7 and 20);
$$;
revoke all on function public.encomendas_notas_ha_o_que_fazer(timestamptz) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- CONFERÊNCIA: tudo true, e nada para enviar enquanto desligada
-- ------------------------------------------------------------
select
  (select count(*) = 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'fornecedores_b2b' and column_name = 'codigo_rsys') as codigo_rsys_do_fornecedor,
  (select count(*) = 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'config_compras' and column_name = 'integracao_notas_desde') as data_de_corte,
  (to_regclass('public.encomendas_envio_notas') is not null) as tabela_do_envio,
  (to_regclass('public.vendedores_no_sistema_das_notas') is not null
   and not has_table_privilege('authenticated', 'public.vendedores_no_sistema_das_notas', 'select')) as nome_do_vendedor_la,
  (to_regprocedure('public.encomendas_envio_notas_lote(integer)') is not null) as funcao_do_lote,
  (to_regprocedure('public.encomendas_envio_notas_resultado(uuid[], uuid[], jsonb)') is not null) as funcao_do_resultado,
  (select not public.encomendas_envio_notas_tem_pendente()) as nada_para_enviar,
  not has_function_privilege('authenticated', 'public.encomendas_envio_notas_lote(integer)', 'execute') as ninguem_logado_le,
  (to_regprocedure('public.integracao_notas_de_compras()') is not null
   and to_regprocedure('public.alterar_codigo_rsys(text, text)') is not null) as telas_de_compras,
  (public.encomendas_notas_marcador() = 0
   and not has_function_privilege('authenticated', 'public.encomendas_notas_marcador_salvar(bigint)', 'execute')) as marcador_da_busca,
  (select not public.encomendas_notas_ha_o_que_fazer()) as agendamento_parado_enquanto_desligada;
