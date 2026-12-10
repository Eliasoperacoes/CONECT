-- ============================================================
-- CONECTA — AS MARCAS QUE A TABELA DE MARKUPS NÃO TOCOU (só leitura)
--
-- Depois de gravar a planilha da semana em Margens, as linhas que
-- continuam com origem diferente de 'planilha' são as que ela não
-- alcançou: lubrificantes (ficam de fora de propósito), marca separada
-- por tipo de peça sem regra, ou marca que não veio no arquivo.
-- Esta consulta lista essas linhas, uma por marca, para conferir contra
-- a planilha. Não altera nada.
--
-- O resultado tem mais linhas do que cabe num print: use Export →
-- Download CSV no editor.
-- ============================================================

select
  m.marca,
  m.variante,
  m.fator,
  coalesce(m.origem, 'antes da tela') as origem,
  to_char(m.atualizado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as atualizado_em,
  (select count(*) from public.apelidos_de_marca a where a.marca = m.marca) as apelidos
from public.margens_por_marca m
where m.origem is distinct from 'planilha'
order by m.marca, m.variante;
