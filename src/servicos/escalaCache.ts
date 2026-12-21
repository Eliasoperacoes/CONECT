/**
 * A ESCALA NO APARELHO — o que veio do banco, guardado para abrir sem rede.
 *
 * A `nuvem` baixa a escala no login e ao abrir o aplicativo (como os
 * feriados) e entrega aqui: fica no aparelho e vira a escala vigente que
 * `turnoDe` e a apuração consultam. Ao abrir, antes de a rede responder, vale
 * a última guardada.
 *
 * O Sair apaga a chave (tudo que começa com `conecta`, limpezaDoAparelho.ts):
 * a escala é dado das pessoas e não sobra para quem usar o aparelho depois.
 *
 * Só importa a escala vigente e tipos — a `nuvem` importa este módulo.
 */
import { registrarEscala } from './escalaVigente';
import type { DiaDaEscala, PessoaNaEscala } from './escala';

export const CHAVE_ESCALA = 'conecta_v4_escala';

/** Chamado pela `nuvem` ao trazer a escala do banco. */
export const aplicarEscalaDaNuvem = (pessoas: PessoaNaEscala[], dias: DiaDaEscala[]): void => {
  try {
    localStorage.setItem(CHAVE_ESCALA, JSON.stringify({ pessoas, dias }));
  } catch {
    // Sem espaço no aparelho: a escala vale nesta sessão, só não fica guardada
  }
  registrarEscala(pessoas, dias);
};

/**
 * O Sair esvazia também a escala da MEMÓRIA da aba. Sem isto, se o login
 * seguinte não alcança o banco, quem entra herda a escala de quem saiu — a
 * do RH é a da rede inteira (revisão de segurança, 21/12/2026).
 */
export const esquecerEscala = (): void => registrarEscala([], []);

/** A última escala guardada vira a vigente (abertura do aplicativo). */
export const carregarEscalaDoAparelho = (armazenamento: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): void => {
  const texto = armazenamento?.getItem(CHAVE_ESCALA);
  if (!texto) return;
  try {
    const { pessoas, dias } = JSON.parse(texto) as { pessoas?: PessoaNaEscala[]; dias?: DiaDaEscala[] };
    registrarEscala(Array.isArray(pessoas) ? pessoas : [], Array.isArray(dias) ? dias : []);
  } catch {
    // Guardada torta: espera a próxima sincronização
  }
};

carregarEscalaDoAparelho();
