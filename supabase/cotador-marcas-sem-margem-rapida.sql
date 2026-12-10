-- ============================================================
-- COTADOR — A TELA DE MARGENS VOLTA A ABRIR (10/12/2026)
--
-- A tela de Margens parou de abrir com "canceling statement due to
-- statement timeout". A lista de "marcas sem margem" perguntava o fator
-- da marca uma vez POR LINHA de precos_b2b, e cada pergunta compara a
-- marca com as 270 do cadastro. A tabela cresce a cada cotação, e a
-- consulta passou dos 8 s que o banco dá a quem está logado.
--
-- Agora junta por marca primeiro e pergunta o fator uma vez por marca.
-- O resultado é o mesmo. Medido no banco local com 30 mil preços:
-- 42,7 s antes, 0,74 s agora.
--
-- O mesmo texto está em cotador-precificacao.sql (o teste confere).
-- Pode rodar de novo.
-- ============================================================

create or replace function public.marcas_sem_margem()
returns table (marca text, vezes bigint, ultima timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.meu_nivel() < 3 then
    raise exception 'Só Gerente para cima cuida das margens' using errcode = '42501';
  end if;
  -- Junta por marca PRIMEIRO e só depois pergunta o fator: uma pergunta
  -- por marca, e não por linha de precos_b2b. Por linha, a tela de Margens
  -- passou a estourar o tempo do banco quando a tabela cresceu (10/12/2026).
  -- O fator depende só da marca normalizada, então o resultado é o mesmo.
  return query
    select g.marca, g.vezes, g.ultima
      from (select min(p.marca) as marca, count(*) as vezes, max(p.consultado_em) as ultima
              from public.precos_b2b p
             where nullif(btrim(p.marca), '') is not null
             group by public.normalizar_marca(p.marca)) g
     where (select bool_and(fm.padrao) from public.fatores_da_marca(g.marca) fm)
     order by g.vezes desc;
end;
$$;
revoke all on function public.marcas_sem_margem() from public, anon;
grant execute on function public.marcas_sem_margem() to authenticated;

notify pgrst, 'reload schema';

-- CONFERÊNCIA: o tamanho do que a lista percorre, e a função nova no lugar
-- (a versão nova tem "group by" dentro de um "from (...)")
select
  (select count(*) from public.precos_b2b) as precos_b2b,
  (select count(distinct public.normalizar_marca(marca)) from public.precos_b2b
    where nullif(btrim(marca), '') is not null) as marcas_distintas,
  (select prosrc like '%from (select min(p.marca)%' from pg_proc
    where proname = 'marcas_sem_margem') as funcao_nova;
