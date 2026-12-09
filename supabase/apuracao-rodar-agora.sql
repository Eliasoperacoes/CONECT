-- ============================================================
-- APURAÇÃO DO PONTO — RODAR AGORA, sem esperar a madrugada
--
-- ALTERA o que a madrugada alteraria: apura os últimos 35 dias da rede
-- (falta do dia sem batida, dia que se resolveu, dia fechado que não
-- chegou à fila) e fecha a compensação do sábado do mês anterior. É a
-- MESMA chamada do agendamento (apuracao-3-agendar.sql), com o segredo
-- que já está no cofre — só que agora.
--
-- Serve depois de publicar uma regra nova em `apurar-ponto`: o efeito
-- aparece na hora, e não às 03:00. Rodar duas vezes não duplica nada — a
-- apuração só grava o que mudou.
--
-- A RESPOSTA CHEGA DEPOIS: o pedido sai quando este script termina. Espere
-- uns 30 segundos e rode o `select` do fim do arquivo SOZINHO (selecione
-- só ele e rode) — ele mostra o que a função respondeu.
--
-- SEM NADA PARA TROCAR (09/12/2026): roda o comando do próprio
-- agendamento (`cron.job`), que já tem o endereço do projeto e lê o
-- segredo do cofre. Antes era preciso colar o endereço no lugar de
-- URL_DO_PROJETO à mão.
-- ============================================================

do $$
begin
  if not exists (select 1 from cron.job where jobname = 'apurar-ponto') then
    raise exception 'O agendamento apurar-ponto não existe: rode antes apuracao-3-agendar.sql.';
  end if;
  execute (select command from cron.job where jobname = 'apurar-ponto');
end $$;

-- Chegou aqui sem erro: o pedido saiu. A resposta vem no select do fim.
select jobname as comando_rodado, active as agendamento_ativo, now() as enviado_em
  from cron.job
 where jobname = 'apurar-ponto';

-- ------------------------------------------------------------
-- DEPOIS DE ~30 SEGUNDOS, rode só isto: a resposta da função
-- (status 200 e o resumo: pessoas, dias, faltas, apurados).
-- ------------------------------------------------------------
-- select id, status_code, left(content::text, 400) as resposta, created
--   from net._http_response
--  order by id desc
--  limit 1;
