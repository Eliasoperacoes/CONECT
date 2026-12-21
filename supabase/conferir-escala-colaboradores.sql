-- ============================================================
-- A ESCALA NOVA × O CADASTRO (21/12/2026) — só leitura
--
-- Quem está ativo nas cinco lojas da escala, com o horário que a ficha
-- tem hoje. Serve para ligar cada nome da planilha (que usa apelidos:
-- Marcão, Piauí, Português...) a um colaborador, e comparar o horário da
-- planilha com o da ficha. Cada linha diz de quem é: id, nome e loja.
-- ============================================================

select c.loja,
       c.nome,
       c.id,
       c.setor,
       c.cargo,
       c.turno,
       c.horario_proprio ->> 'entrada'           as entrada,
       c.horario_proprio ->> 'intervalo_saida'   as almoco_sai,
       c.horario_proprio ->> 'intervalo_retorno' as almoco_volta,
       c.horario_proprio ->> 'saida'             as saida,
       c.trabalha_sabado,
       c.carga_horaria_diaria_minutos            as carga_dia_min
  from public.colaboradores c
 where c.ativo
   and c.loja in ('Pirassununga', 'Porto Ferreira', 'Descalvado', 'Palmeiras', 'Santa Rita')
 order by c.loja, c.nome;
