-- ============================================================
-- 08/12/2026 EM PIRASSUNUNGA: MEIO EXPEDIENTE, ATÉ AS 12H
--
-- A tabela de feriados da cidade (`feriadosMunicipais.ts`) trata o dia
-- como FECHADO, com 0h previstas. Hoje a loja abre até o meio-dia, para
-- todos de Pirassununga. Fechado, o dia não tem horário de saída: a
-- batida das 12h caía em "saída para almoço" e as 4h trabalhadas ficavam
-- em zero (medido em 08/12).
--
-- Com 4h previstas (240 min), a batida das 12h é a SAÍDA, quem trabalha
-- das 8 às 12 fecha com saldo zero, e quem não vem conta falta de 4h,
-- que vai para a fila do líder. O feriado cadastrado vence o da tabela
-- do código. Só para a loja de Pirassununga; as outras não mudam.
--
-- Pode rodar mais de uma vez: na segunda, só reafirma o mesmo valor.
-- ============================================================
insert into public.feriados (id, data, nome, loja, minutos_previstos)
values ('fer-2026-12-08-Pirassununga', date '2026-12-08', 'Piracema (meio expediente)', 'Pirassununga', 240)
on conflict (data, loja) do update
   set nome = excluded.nome,
       minutos_previstos = excluded.minutos_previstos;

insert into public.auditoria (id, usuario_nome, acao, categoria, detalhes)
values ('aud-feriado-2026-12-08-Pirassununga', 'TI', 'Feriado cadastrado', 'usuario',
        'Piracema (meio expediente) em 2026-12-08 (Pirassununga): 4h previstas, a loja abre até as 12h para todos.')
on conflict (id) do nothing;

-- ============================================================
-- CONFERÊNCIA — tem de vir UMA linha: Pirassununga, 240 minutos
-- ============================================================
select data, loja, nome, minutos_previstos
  from public.feriados
 where data = date '2026-12-08';
