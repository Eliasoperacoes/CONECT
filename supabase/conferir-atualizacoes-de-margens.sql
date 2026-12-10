-- ============================================================
-- CONECTA — A TABELA DE MARKUPS JÁ ENTROU PELA TELA? (só leitura)
--
-- Cada vez que Compras grava a planilha da semana em Margens, fica uma
-- linha em atualizacoes_de_margens. Esta consulta mostra as últimas, e de
-- onde vieram os fatores que estão valendo hoje.
-- Não altera nada.
-- ============================================================

-- 1. As últimas atualizações: quando, quem, qual planilha e o que mudou
select
  to_char(quando at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as quando,
  coalesce(por_nome, por, '(sem nome)') as quem,
  planilha,
  gravados,
  mudaram,
  novos
from public.atualizacoes_de_margens
order by atualizacoes_de_margens.quando desc
limit 10;

-- 2. Os fatores que valem hoje, por origem (planilha, tela, ou anteriores à tela)
select
  coalesce(origem, 'antes da tela') as origem,
  count(*) as marcas
from public.margens_por_marca
group by 1
order by 2 desc;
