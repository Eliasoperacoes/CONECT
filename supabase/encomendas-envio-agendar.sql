-- ============================================================
-- ENCOMENDAS → SISTEMA DAS NOTAS: O AGENDAMENTO (parte 2)
--
-- Rode só na hora de ligar a integração, depois de:
--   encomendas-sistema-notas.sql e encomendas-envio-notas.sql rodados;
--   a Edge Function `enviar-encomendas-notas` publicada (Verify JWT desligado);
--   NOTAS_RECEBER_URL e NOTAS_ENVIO_CHAVE nos Secrets.
--
-- De minuto em minuto o banco pergunta a si mesmo se há encomenda para
-- enviar; só então chama a função. Sem nada na fila, não sai chamada
-- nenhuma. Usa o mesmo segredo dos lembretes (vault: apurar_segredo).
--
-- Pode rodar de novo: troca o agendamento antigo pelo novo. O endereço em
-- maiúsculas é trocado na entrega.
-- ============================================================

select cron.unschedule('enviar-encomendas-notas')
 where exists (select 1 from cron.job where jobname = 'enviar-encomendas-notas');

select cron.schedule(
  'enviar-encomendas-notas',
  '* * * * *',
  $$
  select net.http_post(
    url := 'URL_DO_PROJETO/functions/v1/enviar-encomendas-notas',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-apurar-segredo', (select decrypted_secret from vault.decrypted_secrets where name = 'apurar_segredo')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  )
  where public.encomendas_envio_notas_tem_pendente();
  $$
);

-- Conferência: o agendamento existe e está ativo, de minuto em minuto
select jobname, schedule, active
  from cron.job
 where jobname = 'enviar-encomendas-notas';
