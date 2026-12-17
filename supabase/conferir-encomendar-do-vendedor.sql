-- POR QUE O "ENCOMENDAR" NÃO APARECEU (17/12/2026). Só lê.
--
-- O Werique cotou uma peça, a resposta veio e o botão não apareceu. O cartão
-- esconde o botão em dois casos, e esta consulta diz qual foi:
--   · cotação nos B2B e quem cotou é do Callcenter: sem o fator digitado no
--     cartão não há preço, e o botão some (CartaoDaCotacao.tsx, BlocoFornecedor);
--   · resposta do comprador sem opção (o "não encontrei") ou sem o id da
--     resposta.
-- Cada linha traz o nome completo, o setor e a loja de quem cotou.

with quem as (
  select c.id, c.nome, c.setor, c.loja, c.nivel
    from public.colaboradores c
   where c.nome ilike 'wer%' or c.nome ilike 'wel%' or c.nome ilike '%werique%'
)
-- 1. Quem é: o setor decide se ele monta o preço (Callcenter)
select '1 quem' as bloco, q.nome, q.setor, q.loja, q.nivel::text as nivel,
       (q.setor = 'Callcenter')::text as monta_o_preco,
       null::text as codigo, null::text as situacao, null::text as detalhe, null::timestamptz as quando
  from quem q

union all
-- 2. As cotações nos B2B dos últimos 3 dias
select '2 cotou nos B2B', q.nome, q.setor, q.loja, null, null,
       b.codigo, b.situacao, coalesce(b.erro, ''), b.criada_em
  from public.cotacoes_b2b b join quem q on q.id = b.pedida_por
 where b.criada_em > now() - interval '3 days'

union all
-- 3. O que ele pediu ao comprador nos últimos 7 dias, com as opções da resposta
select '3 pediu ao comprador', q.nome, q.setor, q.loja, null, null,
       s.codigo, s.situacao,
       'opções: ' || (select count(*) from public.respostas_cotacao r where r.solicitacao_id = s.id)
         || coalesce(' · motivo: ' || s.motivo, '')
         || coalesce(' · vista ' || to_char(s.vista_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), ' · não vista'),
       s.criada_em
  from public.solicitacoes_cotacao s join quem q on q.id = s.pedida_por
 where s.criada_em > now() - interval '7 days'

order by 1, 10 desc nulls last;
