/**
 * O CONVITE COM OS BOTÕES DE RESPOSTA (convite.ts, Elias 10/12/2026).
 *
 * O mesmo cartão no chat individual e na publicação da Central: quem
 * recebe toca na resposta (e troca até o prazo); quem publicou vê quantos
 * já responderam. A resposta só aparece marcada depois que o banco gravou.
 */
import React, { useState } from 'react';
import { Check, Clock } from 'lucide-react';
import type { AvisoRede, Colaborador } from '../tipos';
import { bancoDados } from '../servicos/bancoDados';
import { minhaResposta, prazoEncerrado, prazoPorExtenso, resumoDasRespostas } from '../servicos/convite';

interface Props {
  publicacao: AvisoRede;
  colaboradorAtual: Colaborador;
  colaboradores: Colaborador[];
  /** Dentro do balão da própria mensagem: herda a cor do texto do balão. */
  noMeuBalao?: boolean;
}

export const CartaoDoConvite: React.FC<Props> = ({ publicacao, colaboradorAtual, colaboradores, noMeuBalao }) => {
  const [gravando, setGravando] = useState<string | null>(null);
  const [erro, setErro] = useState('');
  const encerrado = prazoEncerrado(publicacao);
  const prazo = publicacao.prazoResposta ? prazoPorExtenso(publicacao.prazoResposta) : '';
  const souAutor = publicacao.autorId === colaboradorAtual.id;
  const texto2 = noMeuBalao ? 'opacity-80' : 'text-[var(--c-texto-3)]';

  // Quem publicou: o placar, não os botões
  if (souAutor) {
    const r = resumoDasRespostas(publicacao, colaboradores);
    const responderam = r.alvo.length - r.semResposta.length;
    return (
      <div className={`mt-2 rounded-xl px-3 py-2 text-xs ${noMeuBalao ? 'bg-black/10' : 'bg-[var(--c-superficie-2)]'}`}>
        <p className="font-bold">
          {responderam} de {r.alvo.length} responderam
        </p>
        <p className={`mt-0.5 ${texto2}`}>
          {r.porOpcao.map((o) => `${o.opcao} ${o.pessoas.length}`).join(' · ')}
          {` · sem resposta ${r.semResposta.length}`}
        </p>
        <p className={`mt-0.5 flex items-center gap-1 ${texto2}`}>
          <Clock className="h-3 w-3" /> {encerrado ? `Encerrado em ${prazo}` : `Prazo: ${prazo}`}
        </p>
      </div>
    );
  }

  const minha = minhaResposta(publicacao, colaboradorAtual.id);

  const responder = async (opcao: string) => {
    if (encerrado || gravando || opcao === minha) return;
    setErro('');
    setGravando(opcao);
    const r = await bancoDados.responderConvite(publicacao.id, opcao);
    setGravando(null);
    if (!r.sucesso) setErro(r.erro || 'Não foi possível responder. Tente de novo.');
  };

  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Responder: ${publicacao.titulo}`}>
        {(publicacao.opcoesResposta || []).map((opcao) => {
          const escolhida = opcao === minha;
          return (
            <button
              key={opcao}
              type="button"
              disabled={encerrado || !!gravando}
              aria-pressed={escolhida}
              onClick={() => responder(opcao)}
              className={`flex min-w-[5.5rem] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                escolhida
                  ? 'border-[var(--c-acento)] bg-[var(--c-acento)] text-[var(--c-sobre-acento)]'
                  : 'border-[var(--c-borda)] bg-[var(--c-superficie)] text-[var(--c-texto)] hover:border-[var(--c-acento)]'
              } ${encerrado && !escolhida ? 'opacity-40' : ''} disabled:cursor-default`}
            >
              {escolhida && <Check className="h-3.5 w-3.5" />}
              {gravando === opcao ? 'Enviando…' : opcao}
            </button>
          );
        })}
      </div>
      <p className={`mt-1.5 flex items-center gap-1 text-[11px] ${texto2}`}>
        <Clock className="h-3 w-3 shrink-0" />
        {encerrado
          ? minha
            ? `Prazo encerrado. Sua resposta: ${minha}.`
            : 'Prazo encerrado. Você não respondeu.'
          : minha
            ? `Respondido. Dá para trocar até ${prazo}.`
            : `Toque numa opção até ${prazo}. Dá para trocar depois.`}
      </p>
      {erro && <p className="mt-1 text-[11px] font-bold text-[var(--c-erro)]">{erro}</p>}
    </div>
  );
};
