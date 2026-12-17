-- ============================================================
-- CONFERÊNCIA DE CARTÕES — AS MAQUININHAS DA CIELO (17/12/2026)
--
-- Depois de cartoes-extratos-cielo.sql. A consulta do fim daquele arquivo
-- mostrou a Cielo no RSYS das cinco lojas, sem nenhuma maquininha ligada:
-- as parcelas dela (7.189 em Pirassununga) não eram conferidas.
--
-- Uma maquininha por loja. No RSYS o nome traz o número do estabelecimento
-- ("CIELO 3002774881 DES"); no extrato, a leitura escreve "CIELO" + o
-- número (extratosCartao.ts). O "Recebíveis Detalhado" de novembro é todo
-- do estabelecimento 1006601942, o de Pirassununga. Nas outras quatro, o
-- nome no extrato segue o mesmo padrão — confirmar quando o arquivo subir
-- (a prévia diz se a maquininha foi reconhecida).
--
-- Sem empresa: cada loja tem uma Cielo só, e Pirassununga lançou o mesmo
-- nome nas empresas 1 e 7. Fica de fora o "CIELO 3002774563 PAL" lançado
-- em Porto Ferreira (16 parcelas): é o estabelecimento de Palmeiras.
--
-- Só cadastra; não cruza (sem extrato da Cielo ainda, nada abre). Pode rodar
-- de novo: a maquininha que já existe não é tocada.
-- ============================================================

insert into public.cartoes_maquininhas (loja, nome, no_extrato, no_rsys)
select v.loja, v.nome, v.no_extrato, v.no_rsys
  from (values
    ('Pirassununga',   'Cielo 1006601942', array['CIELO 1006601942'], array['CIELO 1006601942']),
    ('Descalvado',     'Cielo 3002774881', array['CIELO 3002774881'], array['CIELO 3002774881 DES']),
    ('Palmeiras',      'Cielo 3002774563', array['CIELO 3002774563'], array['CIELO 3002774563 PAL']),
    ('Porto Ferreira', 'Cielo 3002774300', array['CIELO 3002774300'], array['CIELO 3002774300 PF']),
    ('Santa Rita',     'Cielo 3002775233', array['CIELO 3002775233'], array['CIELO 3002775233 STA'])
  ) as v (loja, nome, no_extrato, no_rsys)
 where not exists (select 1 from public.cartoes_maquininhas m where m.loja = v.loja and m.nome = v.nome);

-- Conferência: uma linha por loja e nome do RSYS com "CIELO", com a
-- maquininha ligada (nenhuma = não é conferido) e as parcelas
select p.loja, p.maquininha_rsys as nome_no_rsys,
       coalesce((select string_agg(m.nome || ' (extrato: ' || array_to_string(m.no_extrato, ', ') || ')', '; ')
                   from public.cartoes_maquininhas m
                  where m.loja = p.loja and p.maquininha_rsys = any (m.no_rsys)), '— nenhuma') as maquininha_do_conecta,
       count(*) as parcelas
  from public.cartoes_parcelas p
 where p.maquininha_rsys ilike '%cielo%'
 group by p.loja, p.maquininha_rsys
 order by 1, 2;
