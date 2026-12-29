-- ============================================================
-- CONECTA — O REGISTRADOR DE PONTO (REP-P) ESTÁ ÍNTEGRO NA PRODUÇÃO?
--
-- ESTE ARQUIVO NÃO ALTERA NADA. É UMA CONSULTA SÓ, e devolve UMA tabela
-- (o SQL Editor só mostra o resultado da última instrução).
--
-- Os testes da suíte provam as travas sobre o esquema.sql. Isto confere
-- que a PRODUÇÃO tem as mesmas travas, e refaz o hash de toda marcação
-- original, na ordem do NSR, por CNPJ — se alguma linha tiver sido mexida
-- por fora, a cadeia quebra ali.
--
-- COMO LER: uma linha por verificação, com `ok` true/false, o que foi
-- achado e o que se espera. Antes do reset de início oficial é normal UMA
-- quebra de hash e buracos de NSR por CNPJ: as marcações de antes de
-- 07/10/2026 (etapa 2a) têm outro código, e o contador começou depois do
-- maior NSR antigo. O que não é normal: quebra DEPOIS da primeira.
-- ============================================================

with
cadeia as (
  select m.cnpj_empregador as cnpj, m.nsr, m.registrado_em,
         m.codigo_verificacao,
         public.afd_hash_marcacao(
           public.afd_marcacao_sem_hash(m.nsr, m.registrado_em, m.cpf, m.registrado_em, m.coletor, m.offline),
           lag(m.codigo_verificacao) over (partition by m.cnpj_empregador order by m.nsr)
         ) as refeito,
         row_number() over (partition by m.cnpj_empregador order by m.nsr) as ordem
  from public.marcacoes_originais m
),
quebras as (
  select cnpj, nsr, registrado_em, ordem
  from cadeia
  where refeito is distinct from codigo_verificacao
),
nsr_por_cnpj as (
  select cnpj, nsr from (
    select cnpj_empregador as cnpj, nsr from public.marcacoes_originais
    union all
    select cnpj, nsr from public.eventos_rep
  ) t
),
faixa as (
  -- Do primeiro NSR depois da etapa 2a em diante (o contador da época)
  select n.cnpj,
         count(*)                       as numeros,
         max(n.nsr) - min(n.nsr) + 1    as deveria,
         count(*) - count(distinct n.nsr) as repetidos,
         max(n.nsr)                     as maior
  from nsr_por_cnpj n
  where n.nsr > coalesce((
          select min(c.nsr) - 1 from cadeia c
           where c.cnpj = n.cnpj and c.refeito = c.codigo_verificacao
        ), 0)
  group by n.cnpj
),
gatilho as (
  select tgname from pg_trigger where not tgisinternal
),
verificacoes (ordem, verificacao, ok, achado, esperado) as (
  select 1, 'Trava: marcação original não se altera nem se apaga',
         (select count(*) from gatilho where tgname in ('marcacao_original_imutavel', 'marcacao_original_sem_truncate')) = 2,
         (select string_agg(tgname, ', ') from gatilho where tgname like 'marcacao_original%'),
         'marcacao_original_imutavel, marcacao_original_sem_truncate'
  union all
  select 2, 'Trava: eventos do REP (tipos 2 e 5) não se alteram',
         (select count(*) from gatilho where tgname in ('eventos_rep_imutavel', 'eventos_rep_sem_truncate')) = 2,
         (select string_agg(tgname, ', ') from gatilho where tgname like 'eventos_rep%'),
         'eventos_rep_imutavel, eventos_rep_sem_truncate'
  union all
  select 3, 'Trava: decisão do RH sobre a marcação não se altera',
         (select count(*) from gatilho where tgname in ('tratamento_marcacao_imutavel', 'tratamento_marcacao_sem_truncate')) = 2,
         (select string_agg(tgname, ', ') from gatilho where tgname like 'tratamento_marcacao%'),
         'tratamento_marcacao_imutavel, tratamento_marcacao_sem_truncate'
  union all
  select 4, 'Ninguém grava na marcação original pela API (só leitura)',
         not exists (select 1 from pg_policies where schemaname = 'public'
                      and tablename in ('marcacoes_originais', 'eventos_rep', 'tratamento_marcacao')
                      and cmd <> 'SELECT'),
         coalesce((select string_agg(tablename || ':' || cmd, ', ') from pg_policies
                    where schemaname = 'public' and tablename in ('marcacoes_originais', 'eventos_rep', 'tratamento_marcacao')
                      and cmd <> 'SELECT'), 'nenhuma política de gravação'),
         'nenhuma política de gravação'
  union all
  select 5, 'A batida em produção é a versão de 26/11 (repetida vira original com NSR)',
         exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'public' and p.proname = 'registrar_marcacao'
                    and p.prosrc like '%anterior.registro_id is not null%'
                    and p.prosrc like '%nova_marcacao_original%'),
         (select count(*)::text || ' versão(ões) de registrar_marcacao' from pg_proc where proname = 'registrar_marcacao'),
         '1 versão, com a janela de 2 min e a original fora da jornada'
  union all
  select 6, 'A batida de AFASTADO é recusada pelo banco (decisão de 17/10)',
         not exists (select 1 from gatilho where tgname = 'marcacoes_originais_recusar_afastado'),
         case when exists (select 1 from gatilho where tgname = 'marcacoes_originais_recusar_afastado')
              then 'LIGADA: a marcação do afastado não é registrada' else 'desligada' end,
         'a decidir: o art. 74 pede registro fiel de toda marcação'
  union all
  select 7, 'Hash de cada marcação refeito confere (quebras depois da 1ª)',
         not exists (select 1 from quebras q where q.ordem > (
                       select coalesce(min(c.ordem), 1) from cadeia c
                        where c.cnpj = q.cnpj and c.refeito = c.codigo_verificacao)),
         coalesce((select string_agg(cnpj || ': ' || cnt || ' quebra(s), última NSR ' || ult, ' | ')
                     from (select cnpj, count(*) cnt, max(nsr) ult from quebras group by cnpj) x), 'nenhuma quebra'),
         'no máximo a quebra da passagem para a etapa 2a, por CNPJ'
  union all
  select 8, 'NSR sem buracos nem repetição por CNPJ (desde a etapa 2a)',
         not exists (select 1 from faixa where numeros <> deveria or repetidos > 0),
         coalesce((select string_agg(cnpj || ': ' || numeros || ' de ' || deveria || case when repetidos > 0 then ', ' || repetidos || ' repetidos' else '' end, ' | ')
                     from faixa), 'sem marcações'),
         'em cada CNPJ, números = deveria'
  union all
  select 9, 'O contador está no maior NSR dado',
         not exists (select 1 from public.contador_nsr_estabelecimento c join faixa f on f.cnpj = c.cnpj where c.ultimo <> f.maior),
         coalesce((select string_agg(c.cnpj || ': contador ' || c.ultimo || ', maior ' || coalesce(f.maior::text, '—'), ' | ')
                     from public.contador_nsr_estabelecimento c left join faixa f on f.cnpj = c.cnpj), 'sem contador'),
         'contador = maior'
  union all
  select 10, 'Marcações sem CPF ou sem CNPJ (saem incompletas no AFD)',
         not exists (select 1 from public.marcacoes_originais where cpf = '' or cnpj_empregador = ''),
         (select count(*) filter (where cpf = '') || ' sem CPF, ' || count(*) filter (where cnpj_empregador = '') || ' sem CNPJ, de '
                 || count(*) || ' marcações' from public.marcacoes_originais),
         '0 sem CPF e 0 sem CNPJ'
  union all
  select 11, 'Estabelecimentos cadastrados (empregador do AFD e do comprovante)',
         (select count(*) from public.estabelecimentos) > 0
           and not exists (select 1 from public.marcacoes_originais m
                            where m.cnpj_empregador <> ''
                              and not exists (select 1 from public.estabelecimentos e where e.cnpj = m.cnpj_empregador)),
         (select count(*)::text || ' estabelecimento(s): ' || coalesce(string_agg(cnpj, ', '), '') from public.estabelecimentos),
         'todo CNPJ com marcação está cadastrado'
  union all
  select 12, 'Identificação do REP-P (desenvolvedor, programa, INPI)',
         exists (select 1 from public.identificacao_rep where coalesce(inpi, '') <> ''),
         coalesce((select 'desenvolvedor tipo ' || desenvolvedor_tipo || ', ' || programa_nome || ' ' || programa_versao
                          || ', INPI ' || coalesce(nullif(inpi, ''), 'VAZIO') from public.identificacao_rep), 'NÃO PREENCHIDA'),
         'INPI preenchido (depende do registro)'
)
select ordem, verificacao, ok, achado, esperado
from verificacoes
order by ordem;
