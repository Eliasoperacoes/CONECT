-- ============================================================
-- O TERCEIRO ESTABELECIMENTO: MALACHIAS & PAVAN (29/12/2026) — ALTERA
--
-- Há quem bata ponto por este CNPJ desde 08/10/2026 (Elias: "está pela
-- Malachias e Pavan ltda"), mas ele não estava entre os estabelecimentos:
-- o AFD e o comprovante dessas marcações saíam sem o empregador
-- (conferir-homologacao.sql, linha 11). Razão social e endereço como
-- estão na Receita Federal (consulta pública, 29/12/2026): ativa, matriz.
-- Depende de registrador-por-estabelecimento.sql.
--
-- A inclusão vira evento tipo "2" do registrador (dados do empregador),
-- e o CNPJ passa a aparecer na escolha da ficha. Rodar de novo NÃO altera
-- nada (não duplica o evento): mudar um dado depois é pela tela.
-- ============================================================

insert into public.estabelecimentos (cnpj, razao_social, local) values
  ('59527572000176', 'MALACHIAS & PAVAN AUTOPECAS LTDA',
   'Rua Coronel Franco, 2225 - Centro - Pirassununga/SP - CEP 13630-136')
on conflict (cnpj) do nothing;

-- Conferência: os estabelecimentos, o evento tipo 2 de cada um, e quantas
-- fichas ativas estão em cada CNPJ (e quantas em nenhum)
select
  e.cnpj,
  e.razao_social,
  (select count(*) from public.eventos_rep v where v.cnpj = e.cnpj and v.tipo = 2) as eventos_tipo_2,
  (select count(*) from public.colaboradores c
    where c.ativo and regexp_replace(coalesce(c.cnpj, ''), '\D', '', 'g') = e.cnpj) as fichas_ativas
from public.estabelecimentos e
union all
select '(nenhum)', null, null,
  (select count(*) from public.colaboradores c
    where c.ativo and regexp_replace(coalesce(c.cnpj, ''), '\D', '', 'g') not in (select cnpj from public.estabelecimentos))
order by 1;
