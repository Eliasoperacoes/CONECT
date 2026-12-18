/**
 * PARA ONDE O TOQUE NUM AVISO LEVA — CONECTA / Malachias Autopeças
 *
 * `conversa` abre a conversa; o resto é seção do sistema. Nenhum abre aba
 * do navegador: o CONECTA roda como aplicativo, e sair dele para voltar
 * ao mesmo lugar é perder o contexto por nada.
 *
 * Arquivo SEM DEPENDÊNCIAS, de propósito: quem traduz o aviso do Android
 * (`pushNativo`) precisa desta lista, e buscá-la na central de
 * notificações puxava junto o ponto, o banco e o organograma — o que
 * quebrava o próprio aviso nos testes e pesava na abertura.
 */

export const SECOES_DESTINO = [
  'aprovar_jornadas',
  'escala_folgas',
  'meu_ponto',
  'meus_holerites',
  'minhas_advertencias',
  'meus_espelhos',
  'encomendas',
  'painel_compras',
] as const;

/**
 * `meu_ponto` é o ponto de quem pediu: é para onde leva o aviso de que
 * o pedido dele foi decidido. `meus_holerites` e `minhas_advertencias`
 * abrem a aba Eu com a folha certa: o holerite publicado, o documento
 * para dar ciência, e os lembretes diários de cada um. `meus_espelhos`
 * abre o espelho de ponto do mês fechado, para conferir e assinar.
 * `encomendas` e `painel_compras` abrem essas abas do cotador: o lembrete
 * do Gerente (peça parada na loja) e o resumo das 9h de Compras.
 */
export type SecaoDestino = (typeof SECOES_DESTINO)[number];

/** A aba do cotador que cada seção das encomendas abre (`IdParteDaFerramenta`). */
export const PARTE_DO_COTADOR_DA_SECAO: Partial<Record<SecaoDestino, 'encomendas' | 'painel'>> = {
  encomendas: 'encomendas',
  painel_compras: 'painel',
};

export const ehSecaoDestino =(valor: unknown): valor is SecaoDestino =>
  (SECOES_DESTINO as readonly unknown[]).includes(valor);

export type DestinoNotificacao =
  | { tipo: 'conversa'; conversaId: string }
  | { tipo: 'secao'; secao: SecaoDestino }
  /* A publicação da Central: leva à Central COM ela aberta, e não só
     à lista — quem toca num aviso quer aquele aviso */
  | { tipo: 'publicacao'; publicacaoId: string }
  /* O comprovante de uma batida: leva ao Ponto com ele aberto */
  | { tipo: 'comprovante'; registroId: string };
