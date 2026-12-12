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

/** O que a tela precisa saber: confere alguma loja? Confere "Todas as lojas" (a aba Maquininhas)? */
export interface AcessoDeQuemConfere {
  confere: boolean;
  todas: boolean;
}

const NENHUM: AcessoDeQuemConfere = { confere: false, todas: false };
const perguntas = new Map<string, Promise<AcessoDeQuemConfere>>();
const respostas = new Map<string, AcessoDeQuemConfere>();

const perguntar = (colaboradorId: string): Promise<AcessoDeQuemConfere> => {
  let p = perguntas.get(colaboradorId);
  if (!p) {
    p = supabase
      ? cartoesPeloSupabase(supabase)
          .meuAcesso()
          .then((a) => ({ confere: a.lojas.length > 0, todas: a.lojas.length > 0 && a.todas }))
          .catch(() => NENHUM)
      : Promise.resolve(NENHUM);
    p.then((r) => respostas.set(colaboradorId, r));
    perguntas.set(colaboradorId, p);
  }
  return p;
};

/** O acesso desta pessoa à conferência de cartões. `null`/vazio: ninguém logado. */
export const useAcessoAosCartoes = (colaboradorId: string | null | undefined): AcessoDeQuemConfere => {
  const [acesso, setAcesso] = useState(() => (colaboradorId ? respostas.get(colaboradorId) ?? NENHUM : NENHUM));
  useEffect(() => {
    if (!colaboradorId) {
      setAcesso(NENHUM);
      return;
    }
    let vivo = true;
    perguntar(colaboradorId).then((r) => vivo && setAcesso(r));
    return () => {
      vivo = false;
    };
  }, [colaboradorId]);
  return acesso;
};

/** Esta pessoa confere os cartões de alguma loja? */
export const useConfereCartoes = (colaboradorId: string | null | undefined): boolean =>
  useAcessoAosCartoes(colaboradorId).confere;
