-- ============================================================
-- SALDO DE HORAS TRAZIDO DO SISTEMA ANTIGO (11/12/2026)
--
-- Sete colaboradores tinham horas marcadas no sistema antigo. O saldo de
-- cada um entra no banco de horas como uma hora extra já APROVADA, com
-- data de 31/08/2026: antes do início do ponto no CONECTA, para não
-- encostar em nenhum dia de batida (um ajuste por pessoa por dia) e longe
-- dos 35 dias que a apuração da madrugada revisa. Dia aprovado não reabre
-- sozinho. A observação diz de onde veio.
--
-- Cada nome tem de achar UMA pessoa ativa. Se achar nenhuma ou mais de
-- uma, aquela linha não grava — a conferência mostra quantas achou.
-- A Fernanda vai por parte do nome (há outra Fernanda): só grava se
-- houver uma só pessoa ativa com aquele nome. A Graciele é a Graciele
-- Rosa Bueno Privati (confirmado pelo Elias, 11/12/2026).
--
-- Rodar de novo não duplica: o id é fixo por pessoa.
-- ============================================================

with lista(pedido, padrao, minutos) as (
  values
    ('ALINE KAROLINE BOLDRIM DELPHINE',   'aline karoline boldrim delphine',   250),   --  4h10
    ('BEATRIZ ISABELLA BAHIA RODRIGUES',  'beatriz isabella bahia rodrigues',  360),   --  6h00
    ('LEIGISLAINE ALVES BARBOSA',         'leigislaine alves barbosa',         1190),  -- 19h50
    ('MIKAEL GONÇALVES',                  'mikael gonçalves',                  733),   -- 12h13
    ('FERNANDA METZNER CECCARELLI',       'fernanda %metzner%ceccarelli',      419),   --  6h59
    ('GRACIELE ROSA BUENO PRIVATI',       'graciele rosa bueno privati',       435),   --  7h15
    ('ELIAS CAMILA FERREIRA',             'elias camila ferreira',             1345)   -- 22h25
),
achados as (
  select l.pedido, l.minutos, c.id, c.nome,
         count(*) over (partition by l.pedido) as quantos
    from lista l
    join public.colaboradores c on c.ativo and lower(c.nome) like l.padrao
),
quem_lanca as (
  select c.id, c.nome from public.colaboradores c
   where c.ativo and lower(c.nome) = 'elias camila ferreira'
   limit 1
)
insert into public.ajustes_jornada
  (id, colaborador_id, data, tipo, minutos, minutos_trabalhados, minutos_previstos,
   estado, aprovador_id, aprovador_nome, decidido_em, observacao, origem)
select 'saldo-antigo-' || a.id, a.id, date '2026-08-31', 'hora_extra', a.minutos, 0, 0,
       'aprovado', q.id, q.nome, now(),
       'Saldo trazido do sistema antigo (lançado em 11/12/2026): +'
         || (a.minutos / 60) || 'h' || lpad((a.minutos % 60)::text, 2, '0'),
       'correcao_manual'
  from achados a
  left join quem_lanca q on true
 where a.quantos = 1
on conflict do nothing;

-- ============================================================
-- CONFERÊNCIA — uma linha por nome da lista. "achou" tem de ser 1 em
-- todas, e "lancado" igual a "pedido_min".
-- ============================================================
with lista(pedido, padrao, minutos) as (
  values
    ('ALINE KAROLINE BOLDRIM DELPHINE',   'aline karoline boldrim delphine',   250),
    ('BEATRIZ ISABELLA BAHIA RODRIGUES',  'beatriz isabella bahia rodrigues',  360),
    ('LEIGISLAINE ALVES BARBOSA',         'leigislaine alves barbosa',         1190),
    ('MIKAEL GONÇALVES',                  'mikael gonçalves',                  733),
    ('FERNANDA METZNER CECCARELLI',       'fernanda %metzner%ceccarelli',      419),
    ('GRACIELE ROSA BUENO PRIVATI',       'graciele rosa bueno privati',       435),
    ('ELIAS CAMILA FERREIRA',             'elias camila ferreira',             1345)
)
select
  l.pedido,
  (select count(*) from public.colaboradores c where c.ativo and lower(c.nome) like l.padrao) as achou,
  (select string_agg(c.nome || ' (' || c.loja || ')', ' / ')
     from public.colaboradores c where c.ativo and lower(c.nome) like l.padrao) as pessoa,
  l.minutos as pedido_min,
  j.minutos as lancado,
  (select sum(case a.tipo when 'hora_extra' then a.minutos when 'debito' then -a.minutos else 0 end)
     from public.ajustes_jornada a
    where a.colaborador_id = j.colaborador_id and a.estado = 'aprovado') as saldo_total_aprovado_min
from lista l
left join public.colaboradores c on c.ativo and lower(c.nome) like l.padrao
  and (select count(*) from public.colaboradores c2 where c2.ativo and lower(c2.nome) like l.padrao) = 1
left join public.ajustes_jornada j on j.id = 'saldo-antigo-' || c.id
order by l.pedido;
