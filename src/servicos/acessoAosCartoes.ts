/**
 * QUEM CONFERE CARTÕES — a pergunta ao banco que abre a Conferência de
 * cartões para quem está na lista de responsáveis (cartoes-responsaveis.sql).
 *
 * O resto das Ferramentas se decide pela ficha (setor, nível). Esta não: a
 * lista mora no banco, e a resposta chega depois do login. Até chegar, e
 * sem o banco (modo local, ou antes do SQL), a pessoa não confere nada — a
 * porta fica fechada, nunca aberta por engano.
 *
 * Uma pergunta por pessoa por sessão: o App e a tela das Ferramentas
 * perguntam juntos e recebem a mesma resposta. Mudou a lista? Vale no
 * próximo login — e o banco continua sendo a trava de cada linha.
 */
import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { cartoesPeloSupabase } from './conferenciaCartoes';

const perguntas = new Map<string, Promise<boolean>>();
const respostas = new Map<string, boolean>();

const perguntar = (colaboradorId: string): Promise<boolean> => {
  let p = perguntas.get(colaboradorId);
  if (!p) {
    p = supabase
      ? cartoesPeloSupabase(supabase)
          .meuAcesso()
          .then((a) => a.lojas.length > 0)
          .catch(() => false)
      : Promise.resolve(false);
    p.then((r) => respostas.set(colaboradorId, r));
    perguntas.set(colaboradorId, p);
  }
  return p;
};

/** Esta pessoa confere os cartões de alguma loja? `null`/vazio: ninguém logado. */
export const useConfereCartoes = (colaboradorId: string | null | undefined): boolean => {
  const [confere, setConfere] = useState(() => (colaboradorId ? respostas.get(colaboradorId) ?? false : false));
  useEffect(() => {
    if (!colaboradorId) {
      setConfere(false);
      return;
    }
    let vivo = true;
    perguntar(colaboradorId).then((r) => vivo && setConfere(r));
    return () => {
      vivo = false;
    };
  }, [colaboradorId]);
  return confere;
};
