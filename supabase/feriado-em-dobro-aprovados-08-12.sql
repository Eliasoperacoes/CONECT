-- ============================================================
-- FERIADO EM DOBRO: AS HORAS EXTRAS DE 08/12 JÁ APROVADAS (09/12/2026)
--
-- A hora extra do feriado conta em dobro a partir de 08/12/2026
-- (`dobroDoFeriado`, b20b922). A apuração refez os pedidos PENDENTES de
-- 08/12 em Pirassununga com o dobro; os que os líderes já tinham
-- APROVADO antes da regra ficaram com o valor simples — decisão aprovada
-- não se refaz sozinha, e o banco de horas soma só o aprovado.
--
-- Dobra só o que ainda está simples: o valor aprovado é exatamente o
-- trabalhado menos o previsto do dia. Rodar de novo não muda nada.
--
-- A Leigislaine Alves Barbosa trabalhou o dia inteiro no feriado (511 min
-- aprovados): terminou em home office, e o Elias confirmou o dobro dela
-- também (09/12/2026) — 17h02. Na primeira versão ela ficava de fora.
-- ============================================================
update public.ajustes_jornada j
   set minutos    = j.minutos * 2,
       observacao = trim(coalesce(j.observacao || ' · ', '') ||
                    'Feriado em dobro (09/12/2026): aprovado com ' || j.minutos ||
                    ' min antes da regra, dobrado.')
  from public.colaboradores c
 where c.id = j.colaborador_id
   and c.loja = 'Pirassununga'
   and j.data = date '2026-12-08'
   and j.tipo = 'hora_extra'
   and j.estado = 'aprovado'
   and j.minutos > 0
   and j.minutos = j.minutos_trabalhados - j.minutos_previstos;

-- ============================================================
-- CONFERÊNCIA — toda hora extra de 08/12 em Pirassununga, por pessoa.
-- "em_dobro" tem de vir true em todas.
-- ============================================================
select c.nome,
       j.minutos_trabalhados as trabalhou_min,
       j.minutos as no_banco_min,
       j.estado,
       j.minutos = 2 * (j.minutos_trabalhados - j.minutos_previstos) as em_dobro
  from public.ajustes_jornada j
  join public.colaboradores c on c.id = j.colaborador_id
 where c.loja = 'Pirassununga'
   and j.data = date '2026-12-08'
   and j.tipo = 'hora_extra'
 order by j.minutos = 2 * (j.minutos_trabalhados - j.minutos_previstos), c.nome;
