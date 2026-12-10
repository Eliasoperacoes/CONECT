/**
 * A LISTA DO CONVITE, para quem publicou e quem publica na Central (a mesma
 * regra de "quem leu"): quantos responderam cada opção, quem falta, e a
 * planilha em Excel (convite.ts).
 */
import React, { useMemo, useState } from 'react';
import { Download, ListChecks } from 'lucide-react';
import type { AvisoRede, Colaborador } from '../tipos';
import { exportarLista, prazoEncerrado, prazoPorExtenso, resumoDasRespostas } from '../servicos/convite';
import { FotoPresenca } from './FotoPresenca';

const SEM_RESPOSTA = '__sem__';

export const RespostasDoConvite: React.FC<{ publicacao: AvisoRede; colaboradores: Colaborador[] }> = ({
  publicacao,
  colaboradores,
}) => {
  const resumo = useMemo(() => resumoDasRespostas(publicacao, colaboradores), [publicacao, colaboradores]);
  const [aba, setAba] = useState<string>(SEM_RESPOSTA);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState('');
  const responderam = resumo.alvo.length - resumo.semResposta.length;
  const pessoas = aba === SEM_RESPOSTA ? resumo.semResposta : resumo.porOpcao.find((o) => o.opcao === aba)?.pessoas ?? [];

  const exportar = async () => {
    setExportando(true);
    setErro('');
    try {
      await exportarLista(publicacao, colaboradores);
    } catch (e) {
      setErro(`Não foi possível gerar a planilha: ${(e as Error).message}`);
    } finally {
      setExportando(false);
    }
  };

  const botaoDaAba = (id: string, rotulo: string, n: number) => (
    <button
      key={id}
      type="button"
      onClick={() => setAba(id)}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
        aba === id
          ? 'bg-[var(--c-acento)] text-[var(--c-sobre-acento)] border-[var(--c-acento)]'
          : 'bg-[var(--c-superficie)] text-[var(--c-texto-2)] border-[var(--c-borda)]'
      }`}
    >
      {rotulo} {n}
    </button>
  );

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--c-texto)]">
          <ListChecks className="w-3.5 h-3.5 text-[var(--c-acento)]" />
          Respostas
        </span>
        <span className="text-xs font-bold text-[var(--c-texto-2)]">
          {responderam} de {resumo.alvo.length}
        </span>
      </div>
      <p className="text-[11px] text-[var(--c-texto-3)]">
        {prazoEncerrado(publicacao) ? 'Encerrado em ' : 'Prazo: '}
        {publicacao.prazoResposta ? prazoPorExtenso(publicacao.prazoResposta) : '—'}
      </p>

      <div className="flex flex-wrap items-center gap-1.5">
        {/* "Sem resposta" primeiro: é a lista sobre a qual se age */}
        {botaoDaAba(SEM_RESPOSTA, 'Sem resposta', resumo.semResposta.length)}
        {resumo.porOpcao.map((o) => botaoDaAba(o.opcao, o.opcao, o.pessoas.length))}
        <span className="flex-1" />
        <button
          type="button"
          onClick={exportar}
          disabled={exportando}
          className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-[var(--c-borda)] bg-[var(--c-superficie)] text-[var(--c-texto-2)] hover:text-[var(--c-texto)] flex items-center gap-1 disabled:opacity-50"
        >
          <Download className="w-3 h-3" /> {exportando ? 'Gerando…' : 'Exportar Excel'}
        </button>
      </div>
      {erro && <p className="text-[11px] font-bold text-[var(--c-erro)]">{erro}</p>}

      <div className="rounded-xl border border-[var(--c-borda)] divide-y divide-[var(--c-borda)] max-h-56 overflow-y-auto">
        {pessoas.length === 0 ? (
          <div className="p-4 text-center text-[11px] text-[var(--c-texto-3)]">
            {aba === SEM_RESPOSTA ? 'Todo mundo já respondeu.' : 'Ninguém respondeu isso ainda.'}
          </div>
        ) : (
          pessoas.map((pessoa) => (
            <div key={pessoa.id} className="px-3 py-2 flex items-center gap-2">
              <FotoPresenca foto={pessoa.foto} nome={pessoa.nome} presenca={pessoa.presenca} tamanho="w-6 h-6" />
              <span className="flex-1 min-w-0 text-xs font-semibold text-[var(--c-texto)] truncate">{pessoa.nome}</span>
              <span className="text-[10px] text-[var(--c-texto-3)] truncate">{pessoa.loja}</span>
            </div>
          ))
        )}
      </div>
    </section>
  );
};
