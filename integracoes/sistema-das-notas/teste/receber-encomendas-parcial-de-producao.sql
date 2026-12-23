CREATE OR REPLACE FUNCTION public.receber_encomendas_parcial(_itens jsonb, _nota_id uuid)
 RETURNS SETOF encomendas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_nf TEXT;
  v_nome TEXT;
  r jsonb;
  v_id uuid;
  v_qtd numeric;
  v_row public.encomendas;
BEGIN
  SELECT numero_nf INTO v_nf FROM public.notas WHERE id = _nota_id;
  IF v_nf IS NULL THEN
    RAISE EXCEPTION 'Nota não encontrada';
  END IF;
  SELECT coalesce(nome, email, '—') INTO v_nome FROM public.profiles WHERE id = auth.uid();

  FOR r IN SELECT * FROM jsonb_array_elements(_itens) LOOP
    v_id := (r->>'id')::uuid;
    v_qtd := COALESCE((r->>'qtd')::numeric, 0);
    IF v_qtd <= 0 THEN CONTINUE; END IF;

    UPDATE public.encomendas e
    SET quantidade_recebida = LEAST(e.quantidade, e.quantidade_recebida + v_qtd),
        nota_id = COALESCE(e.nota_id, _nota_id),
        nota_numero = CASE
          WHEN e.nota_numero IS NULL THEN v_nf
          WHEN position(v_nf in e.nota_numero) > 0 THEN e.nota_numero
          ELSE e.nota_numero || ' / ' || v_nf
        END,
        status = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN 'concluida' ELSE 'pendente' END,
        confirmada_em = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN now() ELSE e.confirmada_em END,
        confirmada_por = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN auth.uid() ELSE e.confirmada_por END,
        chegada_em = CASE WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN coalesce(e.chegada_em, now()) ELSE e.chegada_em END,
        venda_status = CASE
          WHEN e.venda_status IN ('vendida','cancelada') THEN e.venda_status
          WHEN e.quantidade_recebida + v_qtd >= e.quantidade THEN 'aguardando_confirmacao'
          ELSE e.venda_status END,
        venda_atualizado_em = now(),
        venda_atualizado_por = auth.uid(),
        updated_at = now()
    WHERE e.id = v_id AND e.status = 'pendente'
    RETURNING * INTO v_row;

    IF v_row.id IS NOT NULL THEN
      INSERT INTO public.encomenda_historico(encomenda_id, usuario_id, usuario_nome, status_anterior, status_novo, observacao)
      VALUES (v_row.id, auth.uid(), v_nome, 'pendente', v_row.venda_status,
              'Recebido ' || v_qtd || ' de ' || v_row.quantidade || ' na NF ' || v_nf);
    END IF;
    v_row := NULL;
  END LOOP;

  RETURN QUERY SELECT * FROM public.encomendas WHERE id = ANY(
    SELECT (jsonb_array_elements(_itens)->>'id')::uuid
  );
END;
$function$;
