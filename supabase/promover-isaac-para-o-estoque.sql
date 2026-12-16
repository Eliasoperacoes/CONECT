-- ============================================================
-- CONECTA — ISAAC SAI DO ESTÁGIO PARA O ESTOQUE (16/12/2026) — ALTERA
--
-- Isaac André da Silva Rossoni (Pirassununga) foi promovido de
-- estagiário a Auxiliar de Estoque e passa a fazer 8h24, no turno B
-- (08:30–18:30, almoço 11:00–12:36), desde hoje, 16/12 (Elias).
--
-- Pela ficha não dava: enquanto o setor é "Estágio" ou o cargo tem
-- "estagi", a tela só oferece E1, E2 e E3. Aqui mudam os três juntos.
-- O SQL Editor passa pela trava do turno (`turno_escolhido_uma_vez`),
-- que marca o turno como confirmado agora.
--
-- As cargas da ficha já estavam "do turno" (medido em 16/12), então o
-- turno B passa a valer inteiro. Ele não tinha dia pendente: nenhum dia
-- de estágio é recontado com 8h24. O turno não guarda data — o dia 16/12
-- é apurado na madrugada já como turno B, como o Elias pediu.
--
-- Pode rodar de novo: só muda quem ainda está no estágio.
-- ============================================================

update public.colaboradores c
set setor = 'Estoque',
    cargo = 'Auxiliar de Estoque',
    turno = 'B'
where c.nome = 'Isaac André da Silva Rossoni'
  and c.loja = 'Pirassununga'
  and c.turno = 'E3';

-- Conferência: setor Estoque, cargo Auxiliar de Estoque, turno B,
-- confirmado agora, e as cargas ainda "do turno".
select c.nome,
       c.loja,
       c.setor,
       c.cargo,
       c.turno,
       to_char(c.turno_confirmado_em at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') as turno_confirmado_em,
       coalesce(c.carga_horaria_diaria_minutos::text, 'do turno') as carga_diaria,
       coalesce(c.carga_semanal_minutos::text, 'do turno') as carga_semanal,
       coalesce(c.trabalha_sabado::text, 'do turno') as sabado
from public.colaboradores c
where c.nome = 'Isaac André da Silva Rossoni';
