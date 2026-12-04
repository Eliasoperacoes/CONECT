-- ============================================================
-- OS SÁBADOS 14/11 E 21/11 DO ISAAC VIRAM FALTA CONFIRMADA (04/12/2026)
--
-- Os dois foram abonados na fila por Leigislaine Alves Barbosa (16/11
-- e 23/11, antes de o abono pedir confirmação) e deviam descontar. Ela
-- mesma pediu a correção. A tela não desfaz decisão tomada, então é aqui.
--
-- Faz o que o "Confirmar falta" teria feito (`decidirDiaIncompleto`):
-- tipo débito, com os minutos previstos do dia. A decisão continua
-- sendo dela; a observação diz que foi corrigida e por quê.
--
-- Só mexe no dia que ainda está ABONADO: rodar de novo não muda nada.
-- ============================================================
update public.ajustes_jornada j
   set tipo        = 'debito',
       minutos     = j.minutos_previstos,
       decidido_em = now(),
       observacao  = 'Falta confirmada em 04/12/2026 a pedido de Leigislaine Alves Barbosa: o abono anterior foi por engano.'
  from public.colaboradores c
 where c.id = j.colaborador_id
   and c.nome = 'Isaac André da Silva Rossoni'
   and j.data in (date '2026-11-14', date '2026-11-21')
   and j.tipo = 'hora_extra'
   and j.minutos = 0
   and j.estado = 'aprovado';

-- A mesma linha que o sistema grava na auditoria ao decidir o dia
insert into public.auditoria (id, usuario_nome, acao, categoria, detalhes)
select 'aud-sabados-isaac-' || to_char(j.data, 'YYYY-MM-DD'),
       'Leigislaine Alves Barbosa',
       'Dia sem fechar',
       'usuario',
       'Correção a pedido de Leigislaine Alves Barbosa: o dia ' || to_char(j.data, 'DD/MM/YYYY') ||
       ' de Isaac André da Silva Rossoni deixa de ser abonado e conta como falta (débito de ' ||
       (j.minutos / 60) || 'h' || lpad((j.minutos % 60)::text, 2, '0') || ').'
  from public.ajustes_jornada j
  join public.colaboradores c on c.id = j.colaborador_id
 where c.nome = 'Isaac André da Silva Rossoni'
   and j.data in (date '2026-11-14', date '2026-11-21')
   and j.tipo = 'debito'
on conflict (id) do nothing;

-- ============================================================
-- CONFERÊNCIA — as duas linhas têm de vir "debito · 240 min · aprovado"
-- ============================================================
select c.nome as colaborador,
       to_char(j.data, 'DD/MM/YYYY Dy') as dia,
       j.tipo || ' · ' || j.minutos || ' min · ' || j.estado as o_que_ficou,
       j.aprovador_nome as quem_decidiu,
       to_char(j.decidido_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') as quando,
       j.observacao
  from public.ajustes_jornada j
  join public.colaboradores c on c.id = j.colaborador_id
 where c.nome = 'Isaac André da Silva Rossoni'
   and j.data in (date '2026-11-14', date '2026-11-21')
 order by j.data;
