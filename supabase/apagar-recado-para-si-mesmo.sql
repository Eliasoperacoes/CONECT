-- ============================================================
-- APAGAR O RECADO QUE FOI PARA A CONVERSA ERRADA (03/12/2026)
--
-- Abrir conversa consigo mesmo devolvia a primeira conversa individual
-- da pessoa — a conversa com OUTRA pessoa (corrigido no 55e1cd7). A
-- Fernanda tocou no próprio nome em "Sem bater hoje" duas vezes (11/11
-- e 03/12), e o recado "Oi, Fernanda! Ainda não vi o seu ponto…" caiu
-- na conversa dela com o Elias Camila.
--
-- Apaga SÓ o recado que alguém mandou para si mesmo: o primeiro nome do
-- recado é o de quem mandou. As leituras saem junto (on delete cascade);
-- resposta que citava a mensagem perde só a citação (on delete set null).
--
-- Pode rodar mais de uma vez: na segunda, apaga zero.
-- ============================================================
delete from public.mensagens m
 using public.colaboradores r
 where r.id = m.remetente_id
   and m.texto ilike 'Oi, ' || split_part(r.nome, ' ', 1) || '! Ainda não vi o seu ponto%';

-- ============================================================
-- CONFERÊNCIA — tem de vir 0
-- ============================================================
select count(*) as recados_para_si_mesmo_que_sobraram
  from public.mensagens m
  join public.colaboradores r on r.id = m.remetente_id
 where m.texto ilike 'Oi, ' || split_part(r.nome, ' ', 1) || '! Ainda não vi o seu ponto%';
