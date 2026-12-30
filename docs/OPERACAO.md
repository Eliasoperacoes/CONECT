# Operação do CONECTA

O que fazer quando alguma coisa trava. Escrito para quem tem acesso ao
projeto no Supabase e ao repositório.

---

## Os arquivos SQL

Todos ficam em `supabase/` e **podem ser rodados mais de uma vez**.

| Arquivo | Quando usar |
|---|---|
## Banco novo do zero — A ORDEM IMPORTA

> ⚠️ **`esquema.sql` sozinho NÃO monta o sistema inteiro.**
>
> Ele tem a base, mas as funções que vieram depois moram em arquivos
> próprios. Rodar só ele produz um sistema onde folga, resposta de mensagem
> e jornada da semana ficam **mudas** — sem erro na tela, simplesmente não
> gravam. Descobrimos isso numa varredura, não num incidente; mas seria um
> incidente caro.

Numa base nova, nesta ordem:

| # | Arquivo | O que acrescenta |
|---|---|---|
| 1 | `esquema.sql` | A base: tabelas, regras de segurança, gatilhos de login |
| 2 | `organograma.sql` | Quem responde por quem |
| 3 | `permissoes.sql` | A coluna de permissões por ferramenta |
| 4 | `qr-por-loja.sql` | Os códigos de ponto de cada loja |
| 5 | `escala-turnos.sql` | Os turnos A e B |
| 6 | `ponto-tolerancia-justificativas.sql` | Tolerância e a tabela de **ausências** |
| 7 | `folga-sabado.sql` | A folga de sábado como tipo de ausência |
| 8 | `jornada-por-pessoa.sql` | Carga semanal, sábado e intervalo por pessoa |
| 9 | `mensagem-fixada.sql` | Fixar mensagem |
| 10 | `preferencias-conversa.sql` | Fixar e arquivar conversa |
| 11 | `responder-mensagem.sql` | Responder mensagem |
| 12 | `conversa-removida.sql` | Excluir conversa da lista |
| 13 | `participantes-atualizacao.sql` | **A regra de UPDATE que faltava.** Sem ela, fixar, arquivar e excluir conversa não gravam — e falham em silêncio |
| 14 | `periodo-de-teste.sql` | A faixa de "sistema em teste". Nasce desligada; liga no painel ADM |
| 15 | `rh-holerite-advertencia.sql` | Holerites e advertências. **Leitura apertada:** a pessoa vê só os dela, o RH vê todos, mais ninguém vê nada |
| 16 | `documentos-pessoais-no-balde.sql` | **Protege o ARQUIVO**, não só a linha. Sem ele, o caminho do holerite de um colega era adivinhável |
| 17 | `aprovar-jornada-lider.sql` | **O líder consegue aprovar.** Sem ele a aba mostra "new row violates row-level security policy": a criação da pendência não conhecia líder, só a própria pessoa e o RH. Também deixa o líder decidir a própria jornada |
| 18 | `corrigir-ponto-pelo-lider.sql` | O botão **Editar** na fila de aprovação. Quem responde pela pessoa corrige o horário e reapura o dia. **Apagar marcação continua só do RH.** Depende do 17 |
| 19 | `lider-enxerga-o-ponto.sql` | **A outra metade do 18.** A leitura do ponto só conhecia nível 3+, então o líder de setor aprovava um dia cujas marcações não conseguia ver |
| 20 | `ponto-do-lider-completo.sql` | **Reúne 17, 18 e 19 num arquivo só, na ordem certa** — e é o único que precisa ser rodado. Os três separados abortavam se rodados fora de ordem, e script que aborta deixa tudo como estava. Também TIRA o `meu_nivel() >= 3` da leitura do ponto: qualquer gerente lia o ponto de qualquer pessoa da rede, inclusive de outra loja |
| 21 | `escala-pela-lideranca.sql` | **Férias como tipo** e a liderança montando a escala da equipe sem esperar pedido. O pedido do colaborador continua nascendo pendente. Depende do 20 |
| 22 | `calendario-feriados.sql` | **O calendário de feriados.** Sem ele, todo 7 de setembro vira um dia inteiro de débito para a rede — e o espelho mostra o dia como se a pessoa não tivesse batido. Feriado por loja, porque as 5 unidades ficam em cidades diferentes |
| 23 | `apuracao-que-se-corrige.sql` | **A apuração consegue se corrigir.** Dia dentro da tolerância não gravava no banco (a regra só aceitava "pendente"), e pendência de dia já corrigido não saía — o débito voltava na sincronização seguinte. Depende do 20 |
| 24 | `jornada-vem-do-turno.sql` | **A jornada diária volta a ser opcional.** O cálculo era `ficha ?? turno`, mas a coluna é `not null default 480` e o cadastro gravava 490 em toda ficha nova: ela nunca vinha vazia, então o turno nunca era consultado. A estagiária da tarde devia 3h25 por dia contra uma jornada que ninguém escolheu. Limpa os 480 e 490 automáticos; quem tem 4h00, 6h00 e afins continua intocado |
| 25 | `correcao-nao-pede-aprovacao.sql` | **Quem corrige a batida já decidiu o dia.** Corrigir o espelho pelo RH mandava o resultado para o líder aprovar — pedindo carimbo de terceiro sobre o horário que o RH acabou de afirmar. Libera a origem `correcao_manual` e deixa a liderança decidir o dia que ela mesma corrigiu. **Sem ele a correção é recusada em silêncio**: a recusa da apuração só aparece no console, e o sintoma vira "corrigi e o saldo não mudou". Depende do 20 |
| 27 | `preencher-espelho-pelo-turno.sql` | **O preenchimento automático do espelho.** A coluna `metodo` tinha CHECK com quatro valores e recusava `preenchimento_turno` — o erro aparecia na tela ao usar o botão. Também ajusta a política de criação: ninguém preenche o PRÓPRIO espelho, e a liderança preenche o da equipe como o RH |
| 26 | `atestado-e-do-rh.sql` | **Atestado é do RH; folga é da cadeia.** Uma líder recusou o atestado de outra pessoa porque a regra de decisão era a mesma da hora extra. Atestado é documento — o líder não tem como julgá-lo, e nem deveria lê-lo (dado de saúde). Muda leitura, decisão e criação por **tipo**. Depende do 20 |

> `conferir-ponto-do-lider.sql` não altera nada: só responde se as regras acima estão valendo. **Uma consulta só, de propósito** — o SQL Editor mostra apenas o resultado da última consulta do arquivo, então conferência em vários `select` entrega respostas invisíveis.
>
> `conferir-equipe-da-fernanda.sql` também não altera nada: mostra quem responde a um líder, o setor inteiro e nomes parecidos. Serve quando o banco está correto e a correção ainda falha — aí a causa costuma ser o Organograma, não SQL.
>
> `conferir-carga-horaria.sql` mostra a carga cadastrada de cada pessoa — diária, semanal, sábado e intervalo. Serve quando o saldo do dia não bate com o que a pessoa cumpriu: o cálculo do dia é simples, quem costuma estar errado é o **previsto**, que sai da ficha.
>
> `conferir-preenchimento.sql` não altera nada: mostra a política `ponto_criacao` como o banco a guardou. Serve quando a conferência do preenchimento acusa "NÃO" — o Postgres reescreve `not in (...)` como `<> ALL (ARRAY[...])`, e conferência que procura a frase original dá falso alarme com a política correta no lugar.
>
> `conferir-sem-responsavel.sql` lista quem está solto no organograma, separando **o topo da cadeia** (gerentes, RH, ADM — que não têm ninguém acima porque não existe ninguém acima) de quem **bate ponto e ficou sem aprovador**, que é o caso que precisa de conserto. A terceira consulta mostra o responsável que o banco realmente guardou, para o caso de o gatilho `apenas_rh_move_o_organograma` ter revertido a gravação calada.

Todos são idempotentes: rodar de novo não quebra nada.

## A publicação chegou ao ar?

```bash
bun scripts/conferir-deploy.ts
```

**`git push` não é publicação.** Sete commits seguidos já foram escritos,
testados e empurrados sem nenhum chegar ao ar: o `vercel.json` tinha uma
chave `"//"` usada como comentário, e a Vercel valida esse arquivo
estritamente — propriedade desconhecida derruba o deploy **antes de
compilar**.

Nada acusou. Os testes passavam, o `build` passava, o `push` passava. O
sintoma chegou dias depois como "não atualizou".

JSON não tem comentário: o porquê de cada regra do `vercel.json` está em
[ARQUITETURA.md](ARQUITETURA.md), e há teste recusando chave fora do
esquema.

---

## Quando algo dá errado

| Arquivo | Quando usar |
|---|---|
| `cotador-precificacao.sql` | **Rodado na produção em 27/10/2026** (cotador). Venda = custo × fator da marca, arredondada para cima em ,90; fatores por marca e apelidos; o resultado da cotação para a tela, com custo e fator só para quem vê custo. Depende de `cotador-banco.sql`. Especificação em [cotador/SPEC-precificacao.md](cotador/SPEC-precificacao.md) |
| `cotador-margens-carga.sql` | **Rodado na produção em 27/10/2026**. Os fatores por marca da lista do Elias (20/10/2026), gerados de `docs/cotador/margens-por-marca.csv`. Pode rodar de novo: atualiza os fatores. Depende de `cotador-precificacao.sql` |
| `cotador-margens-markup.sql` | **Rodado na produção em 19/11/2026. Não rode de novo:** voltaria os fatores para a planilha de 17/11. Os fatores por marca recalculados pela Tabela de Markups de Compras (17/11/2026; a planilha não fica no repositório): a média das células de cada marca, ponderada pelas peças de cada subgrupo. 128 marcas atualizadas, 86 novas, padrão 1,80 → 2,07; óleo, lubrificante e bateria ficam. O nome da planilha que difere vira apelido. Depois dele, a planilha da semana entra pela tela (`cotador-margens-pela-planilha.sql`) |
| `cotador-marcas-sem-margem-rapida.sql` | **Uma vez (10/12/2026).** A tela de Margens parou de abrir com "statement timeout": a lista de marcas sem margem perguntava o fator uma vez por linha de `precos_b2b`. Agora pergunta uma vez por marca (no banco local, 30 mil preços: de 42,7 s para 0,74 s), com o mesmo resultado. O mesmo texto está em `cotador-precificacao.sql`. Pode rodar de novo. Conferência: quantos preços, quantas marcas, e `funcao_nova = true` |
| `conferir-atualizacoes-de-margens.sql` | **Não altera nada.** A Tabela de Markups da semana já entrou pela tela? As últimas 10 atualizações (quando, quem, qual planilha, quantas marcas mudaram) e de onde vêm os fatores que valem hoje (planilha, tela ou anteriores à tela) |
| `conferir-feriado-no-saldo.sql` | **Não altera nada.** Quem bateu ponto em feriado da sua loja desde 08/12/2026: se o dia virou pedido, se está aprovado (em dobro ou simples), pendente ou recusado, e o saldo total aprovado da pessoa |
| `conferir-saldos-de-horas.sql` | **Não altera nada.** Nome completo, filial e saldo total do banco de horas de todos os ativos (só o aprovado, a conta da tela). A tela tem o mesmo pronto: Ponto → Espelhos de ponto → "Saldos de todos em Excel" |
| `conferir-marcas-fora-da-planilha.sql` | **Não altera nada.** Depois de gravar a Tabela de Markups: as linhas de margens que a planilha não tocou (lubrificantes, marca por tipo sem regra, marca que não veio no arquivo), uma por marca, com fator, origem e apelidos. Resultado longo: Export → Download CSV |
| `cartoes-responsaveis.sql` | **Conferência de cartões, etapa 1 (11/12/2026). Uma vez, antes de publicar a aba Responsáveis.** Quem confere cada loja: a lista `cartoes_responsaveis` é o acesso da ferramenta inteira (quem está numa loja vê só ela; "Todas as lojas" vê as cinco; fora da lista, nada) e `cartoes_lojas_que_confiro()` é a regra que as próximas etapas usam na RLS. Editam Diretoria, TI e RH, pelo setor, só pelas funções `cartoes_incluir_responsavel` / `cartoes_retirar_responsavel`, que registram cada mudança em `cartoes_responsaveis_historico`. Ficha inativa fica na lista mas não confere. Pode rodar de novo. Conferência: tudo true e `responsaveis` = 0 até alguém incluir |
| `cartoes-parcelas.sql` | **Conferência de cartões, etapa 2 (11/12/2026). Uma vez, antes de publicar `receber-parcelas-cartao`** — ver "As parcelas de cartão do RSYS" abaixo. A tabela `cartoes_parcelas` (as parcelas do RSYS, sem dado de cliente), lida só por quem confere a loja da parcela, e `cartoes_receber_parcelas()`, que grava o lote do Painel pelo `id`, apaga as removidas e só anda o `alterada_em` da parcela que mudou; só a chave de serviço a chama. Depende de `cartoes-responsaveis.sql`. Pode rodar de novo. Conferência: tudo true e `parcelas` = 0 até o Painel mandar |
| `conferir-parcelas-cartao.sql` | **Consulta, quando quiser (11/12/2026).** As parcelas de cartão do RSYS chegaram? Por loja e no total: parcelas, vendas, primeiro e último vencimento (o ano 5202 fica de fora), quantas sem autorização, quantas com aviso do RSYS, e quando chegou a última. O TOTAL tem que bater com o `gravadas` que o Painel contou. Só contagens; não muda nada |
| `cartoes-extratos.sql` | **Conferência de cartões, etapa 3 (11/12/2026). Uma vez, antes de publicar a aba Extratos.** Os extratos que a loja sobe (Concil, Pronto, Credmoura): `cartoes_extratos` (um por arquivo: loja, formato, o que cobre, período, quem subiu) e `cartoes_extrato_linhas`, sem coluna para número de cartão. Lê, grava e apaga só quem confere a loja, pelas funções `cartoes_gravar_extrato` (o extrato da mesma loja, formato e maquininha cujo período cabe no novo é substituído, na mesma transação) e `cartoes_apagar_extrato`. Depende de `cartoes-responsaveis.sql`. Pode rodar de novo. Conferência: tudo true e `extratos` = 0 |
| `cartoes-cruzamento.sql` | **Conferência de cartões, etapa 4 (11/12/2026). Uma vez, antes de publicar as abas Divergências e Maquininhas.** O cruzamento das parcelas do RSYS com as linhas dos extratos (seções 4.1, 5 e 6 da especificação), feito DENTRO do banco: ler as parcelas de fora a cada envio gastaria o tráfego do plano. Roda sozinho, por gatilho, quando mudam as parcelas de uma loja, as linhas de extrato ou as maquininhas; um erro nele não derruba o recebimento, fica em `cartoes_cruzamentos.erro`. Cria `cartoes_maquininhas` (os apelidos extrato × RSYS, com o cadastro inicial da seção 4.1; só "Todas as lojas" mantém), `cartoes_pares`, `cartoes_divergencias` (fecha sozinha quando a causa some; à mão com motivo, e aí não reabre), `cartoes_pares_confirmados` e `cartoes_cruzamentos`; tudo lido só por quem confere a loja. Depende das etapas 1 a 3. Pode rodar de novo. No fim já cruza as cinco lojas. Conferência: tudo true, `maquininhas` = 4 e, por loja, as divergências abertas (zero enquanto não houver extrato) ou o erro |
| `cartoes-avisos-so-na-divergencia.sql` | **Rodado na produção em 12/12/2026.** A divergência sai só da comparação extrato × RSYS: o aviso que o Painel marca na parcela (sem departamento, fora do departamento da loja, parcelas que não somam, maquininha de outra loja, vencimento inválido) deixa de ser divergência por si e aparece dentro da divergência real da mesma venda. Apaga as divergências "aviso do RSYS" (fechar como "corrigida" diria que alguém corrigiu), tira o tipo da lista da tabela e cruza as cinco lojas. Trazia a função do cruzamento sem o aviso; depois de rodado, ela saiu do arquivo, para rodar de novo não voltar a regra velha. Pode rodar de novo. Conferência: as duas primeiras true e, por loja, as abertas ou o erro |
| `cartoes-pagamento-pelo-vencimento.sql` | **Uma vez (12/12/2026), depois dos dois acima.** Duas correções no cruzamento, achadas na venda 30564 de Palmeiras. (1) Regra 2 da seção 5: com a data do pagamento no extrato, só o vencimento decide (até 5 dias); a data da venda vale só quando não há pagamento. Antes, a parcela 3/6 virava "Confirmar par" com a 4/6, a 5/6 e a 6/6 da mesma venda. (2) "Só no extrato" só dentro do que o RSYS mandou: o Painel manda as parcelas que vencem desde 01/11/2026, e o pagamento anterior a isso (com 5 dias de folga) não é divergência. Trocava `cartoes_cruzar`. No fim cruza as cinco lojas. Pode rodar de novo; desde 17/12/2026 sem a função, que mudou de novo (abaixo). Conferência: as duas primeiras true e, por loja, as abertas ou o erro |
| `cartoes-credmoura-valor-liquido.sql` | **ALTERA. Uma vez (16/12/2026), depois dos de cima.** O "Valor" do extrato da Credmoura é o LÍQUIDO (já sem a taxa), e o app o gravava como bruto: toda venda virava "valor diferente" do RSYS, 1,99% abaixo à vista e 4,89% no parcelado (Dani, 16/12). Passa o valor dos extratos já importados para `valor_liquido` e cruza as cinco lojas; o que era só a taxa fecha sozinho como "corrigida", o fechado à mão fica. O app já lê certo os novos. Pode rodar de novo. Conferência: "ainda como bruto" = 0 e, por loja, as abertas da Credmoura por tipo e quantas fecharam agora |
| `cartoes-cancelamentos-pronto-sipag.sql` | **Uma vez (17/12/2026), depois dos de cima.** Três arquivos novos na tela Extratos (Elias, 16/12): o "Relatório de Cancelamentos e Estornos" do Concil Card, pelo botão "Subir cancelados" (o PagSeguro não põe o cancelamento no extrato); o "Relatório de Pagamento Detalhado" do Pronto (com o bruto; o grupo recusado entra marcado); e o "Relatório de vendas recebidas" da Sipag de Pirassununga (o cancelamento vem dentro, como débito). Amplia as listas de formato, cobertura e tipo, e trocava `cartoes_cruzar` (rodado em 17/12/2026; a função saiu do arquivo depois): a divergência nova "Cancelada na maquininha" aponta a venda que a maquininha cancelou e o RSYS ainda tem (só pela autorização); a cancelada e a recusada não casam nem viram "só no extrato". Põe no Pronto 8 o nome inteiro do relatório de pagamento e cadastra a Sipag com os nomes do RSYS que têm "SIPAG". No fim cruza as cinco lojas. Pode rodar de novo. Conferência: as três primeiras true; as maquininhas Pronto 8 e Sipag (RSYS vazio: completar na aba Maquininhas); os nomes "SIPAG" do RSYS; por loja, as abertas ou o erro |
| `cartoes-fechada-cancelada.sql` | **Rodado na produção em 17/12/2026.** A função saiu do arquivo depois de rodado: a atual está no de baixo. A divergência que some porque a maquininha cancelou a venda fechava como "corrigida", como se alguém tivesse corrigido o RSYS (Elias, 17/12): os 10 pagamentos da venda 4V5ECU. Põe "cancelada" na lista de jeitos de fechar e troca `cartoes_cruzar` — o mesmo texto está em `cartoes-cruzamento.sql`, e um teste confere: fecha como "cancelada" quando a linha foi anulada por um cancelamento ou a parcela virou "Cancelada na maquininha". Passa a "cancelada" as "só no extrato" já fechadas como "corrigida" cuja linha tem o cancelamento no banco. No fim cruza as cinco lojas. Pode rodar de novo. Conferência: as duas primeiras true; por loja, quantas fechadas como "cancelada" e de que autorização (Pirassununga: 10, 4V5ECU); as abertas ou o erro |
| `cartoes-autorizacao-divergente.sql` | **Rodado na produção em 17/12/2026.** A mesma venda no RSYS com a autorização digitada errada (um dígito trocado, a letra O no lugar do zero) virava duas divergências soltas, "só no extrato" e "só no RSYS" — 43 das 107 "só no extrato" da PagSeguro de Pirassununga. Pedido do Elias (17/12, opção B): uma divergência só, "Autorização divergente", com as duas autorizações e o lançamento, para corrigir no RSYS. Põe o tipo na lista e troca `cartoes_cruzar` — o mesmo texto está em `cartoes-cruzamento.sql`, e um teste confere: o passo 4 olha só o que sobrou sem par, pela maquininha, parcelas, valor e vencimento, e só com um candidato de cada lado. Cruza as cinco lojas e apaga as "só no extrato" e "só no RSYS" que esta rodada fechou por terem virado "Autorização divergente" (fechadas como "corrigida" diriam que alguém corrigiu). Pode rodar de novo. Conferência: as duas primeiras true; por loja, as abertas por tipo; as abertas ou o erro |
| `conferir-autorizacao-divergente.sql` | **Consulta, depois do de cima.** Só lê. Cada "Autorização divergente" e "É a mesma venda?" aberta, com a loja e a maquininha em toda linha: as duas autorizações, quantos caracteres diferem (ou "tamanho diferente"), a linha do extrato e a parcela do RSYS lado a lado e o lançamento. As mais diferentes primeiro: separa a autorização digitada errada da venda casada só porque valor e vencimento coincidiram |
| `cartoes-mesma-venda.sql` | **Rodado na produção em 17/12/2026** (87 "Autorização divergente" e 6 "É a mesma venda?" em Pirassununga). Das 92 "Autorização divergente" de Pirassununga, 87 têm as autorizações parecidas e 5 não se parecem em nada. Pedido do Elias (17/12): o sistema afirma só o que tem certeza e pergunta o resto. Até 3 caracteres diferentes (`cartoes_distancia`), segue "Autorização divergente"; mais que isso, vira "É a mesma venda?" (`mesma_venda`): "Sim" (`cartoes_confirmar_par`) volta como "Autorização divergente", "Não é" (`cartoes_recusar_par`, nova) fica em `cartoes_pares_recusados` (nova) e a venda não é sugerida de novo. Trocou `cartoes_cruzar`; depois de rodado, as funções saíram do arquivo (a versão atual está no delta mais novo). Cruza as cinco lojas e apaga as "Autorização divergente" que esta rodada fechou por terem virado "É a mesma venda?". Pode rodar de novo. Conferência: as três primeiras true; por loja, as abertas por tipo; as abertas ou o erro |
| `conferir-empresas-pirassununga.sql` | **Consulta, quando quiser.** Só lê. Pirassununga são duas empresas (1, "01 PIRA", e 7, "04 M AUTO PARTS") juntas numa loja do CONECTA. Uma linha por origem, com o lado em toda linha: do RSYS, por empresa, departamento e nome da maquininha, quantas parcelas e de quando; do extrato, por arquivo e estabelecimento. Ao lado, a maquininha do CONECTA ligada ao nome — vazia quer dizer que aquilo não é conferido — e, do RSYS, quantas parcelas casaram e quantas estão numa "só no RSYS" aberta |
| `cartoes-empresa-da-maquininha.sql` | **Rodar uma vez, antes da tela nova.** Pirassununga são duas empresas, e as duas lançaram o PagSeguro como "PAGBANK" até 20/08/2026; o nome estava ligado só à PagSeguro da loja 1, e as vendas da loja 7 viravam "só no RSYS" (75 das 86). A maquininha ganha a empresa (opcional): o mesmo nome do RSYS pode ser de duas maquininhas da loja quando cada uma tem a sua, e a parcela vai para a da empresa dela. `cartoes_salvar_maquininha` ganha `p_empresa` (a assinatura velha sai). A PagSeguro 793499785 fica com a empresa 1 e entra a PagSeguro 793499823 (empresa 7, "PAGBANK" e "793499823 PAG B RT"). Trocava `cartoes_cruzar`; a função saiu do arquivo em 18/12/2026 (a atual está em `cartoes-conferencias.sql`). As outras quatro funções têm o mesmo texto de `cartoes-cruzamento.sql`, e um teste confere. Pode rodar de novo. Conferência: as três primeiras true; as PagSeguro com a empresa; as parcelas em "só no RSYS" por empresa (a 7 cai de 75 para perto de 2); as abertas por tipo; o cruzamento |
| `conferir-sipag.sql` | **Consulta, quando quiser.** Só lê. O extrato da Sipag de Pirassununga (CB-114903170001, novembro) casou zero parcelas em 17/12/2026. Separa as causas, só com contagens e formatos (nenhum número de cartão nem de autorização): linhas do extrato com a mesma autorização em qualquer loja, empresa e maquininha do RSYS; as sem nenhuma; as com parcela de Sipag de mesmo valor, dia e parcela; o formato da autorização nas parcelas de Sipag do RSYS e nas linhas do extrato |
| `cartoes-apagar-fechadas.sql` | **Rodar uma vez, antes da tela nova.** Pedido do Elias (17/12/2026): apagar as divergências fechadas depois de analisar, para não acumularem na aba Fechadas. Cria `cartoes_apagar_fechadas(ids)`: só quem confere todas as lojas, só as fechadas como corrigida, cancelada ou par confirmado. A fechada à mão fica, porque é a linha dela que impede o cruzamento de abri-la de novo. A lista é a mesma de `FECHADAS_QUE_SE_APAGAM` (`divergenciasCartao.ts`), e um teste confere. Não mexe em dado. Pode rodar de novo. Conferência: a função existe; por loja, quantas fechadas podem sair e quantas à mão ficam |
| `cartoes-duas-sipag.sql` | **Rodar uma vez, depois de `cartoes-empresa-da-maquininha.sql`.** O extrato da Sipag CB-114903170001 casou zero parcelas: `conferir-sipag.sql` mostrou 330 das 357 linhas com autorização no RSYS como "CREDICITRUS" da empresa 1 (Credicitrus é cooperativa do Sicoob, dona da Sipag). São duas contas Sipag, uma por CNPJ: a "Sipag" de antes vira "Sipag 114903170001" (empresa 1, RSYS "CREDICITRUS") e entra a "Sipag 106048330001" (empresa 7, RSYS "SIPAG", "1-SIPAG" e "106048330001 SIPAGRT"; no extrato, "SIPAG CB-106048330001", pelo padrão — confirmar quando o arquivo subir). Apaga as divergências da Sipag de antes que esta rodada fechou como "corrigida" (o Elias autorizou; uso ainda é teste). Pode rodar de novo. Conferência, um bloco por linha: quantas apagou, as duas Sipag, as linhas do extrato casadas (perto de 330), as abertas das duas por tipo e o cruzamento |
| `cartoes-apagar-so-rsys-da-loja-7.sql` | **Rodar uma vez, depois de `cartoes-empresa-da-maquininha.sql`.** As vendas da empresa 7 com "PAGBANK" saíram da PagSeguro da loja 1, e as "só no RSYS" delas fecharam como "corrigida" sem ninguém ter corrigido nada. O Elias autorizou apagar em 17/12/2026 (uso ainda é teste). Apaga só as "só no RSYS" de Pirassununga fechadas como "corrigida" desde 17/12 em que todas as parcelas são da empresa 7 com "PAGBANK". Rodar de novo não acha mais nenhuma. Conferência, um bloco por linha: quantas apagou (perto de 73), as que sobraram fechadas hoje como "corrigida", o extrato da Sipag, as parcelas da Sipag por empresa e nome (casadas e em "só no RSYS") e as abertas por tipo e maquininha |
| `cartoes-extratos-cielo.sql` | **Rodar uma vez, antes de subir o extrato da Cielo.** A tela passa a ler o "Recebíveis Detalhado" do portal da Cielo (.xlsx, uma linha por parcela paga, com estabelecimento, máquina, NSU, autorização e parcela). O banco passa a aceitar o formato `cielo`; a lista é a de `NOME_DO_FORMATO` (`extratosCartao.ts`), e um teste confere esta e a de `cartoes-extratos.sql`. O resumo por bandeira (abas VISA, MASTER, OUTROS) não serve: não traz estabelecimento nem parcela. Não mexe em dado. Pode rodar de novo. Conferência: o formato entrou (true); por loja, os nomes do RSYS com "CIELO" e a maquininha ligada a cada um; as maquininhas com "Cielo" e o nome no extrato |
| `cartoes-ciencia.sql` | **Rodar uma vez, ANTES de publicar a tela da ciência** (a tela nova chama `cartoes_dar_ciencia` e fecha sem motivo; com o banco velho, dá erro). Pedido do Elias (17/12/2026): a conferência vai uma a uma, e "Ciente" fecha a divergência sem a obrigação de escrever nada; filtrando, dá ciência a várias de uma vez. Cria `cartoes_dar_ciencia(ids, observação)` (só as abertas das lojas que a pessoa confere; devolve quantas) e tira o motivo obrigatório de `cartoes_fechar_divergencia`. Continua fechando "à mão": dada a ciência, o cruzamento não reabre. As duas funções moram também em `cartoes-cruzamento.sql`, com o mesmo texto (um teste confere). Não mexe em dado. Pode rodar de novo. Conferência: true, true, true; por loja, as abertas e as com ciência |
| `cartoes-maquininhas-cielo.sql` | **Rodar uma vez, depois de `cartoes-extratos-cielo.sql`.** A Cielo estava no RSYS das cinco lojas sem maquininha ligada (7.189 parcelas em Pirassununga). Cria uma por loja: no extrato, "CIELO" + o número do estabelecimento; no RSYS, o nome com o número ("CIELO 3002774881 DES"). O extrato de novembro é todo do 1006601942, o de Pirassununga; nas outras quatro, o nome no extrato segue o padrão — confirmar quando o arquivo subir. Sem empresa (uma Cielo por loja). O "CIELO 3002774563 PAL" lançado em Porto Ferreira (16 parcelas, estabelecimento de Palmeiras) fica de fora. Só cadastra, não cruza. Pode rodar de novo. Conferência: cada nome do RSYS com "CIELO", por loja, com a maquininha ligada e as parcelas |
| `cartoes-conferencias.sql` | **Rodar uma vez, antes de publicar o "Concluir conferência"** (sem ele, a tela nova só não mostra a linha da conferência em cada extrato). Pedido do Elias (17/12/2026): a conferência é o extrato. Com todas as divergências dele fechadas, "Concluir conferência" guarda um relatório que não muda mais (quem deu ciência a cada uma, e quando), para imprimir ou baixar em .xlsx. Cria `cartoes_conferencias` (o cabeçalho do extrato copiado e o relatório; lê quem confere a loja, ninguém grava direto) e, na divergência, `extratos` (de que extratos ela é) e `conferencia_id`. Troca `cartoes_cruzar`, que passa a anotar os extratos: os das linhas; na "só no RSYS", os que cobrem o vencimento. Cria `cartoes_andamento_dos_extratos()` e `cartoes_concluir_conferencia(extrato)` (só com todas fechadas e o cruzamento em dia; uma vez por extrato). As três funções têm o mesmo texto de `cartoes-cruzamento.sql`, e um teste confere. No fim cruza as cinco lojas. Pode rodar de novo. Conferência, um bloco por linha: a estrutura (true); cada extrato com as divergências dele e as abertas; as abertas sem extrato por loja (devem ser zero); o cruzamento por loja |
| `encomendas-sistema-notas.sql` | **Rodado em 23/12/2026** (integração das encomendas com o sistema das notas, parte 1, 18/12/2026) — ver "As encomendas pelo sistema das notas" abaixo. Só acrescenta: na encomenda, a NF, as datas da nota e a `quantidade_recebida`; o interruptor `config_compras.integracao_notas_ligada`, **desligado**; a tabela `encomendas_eventos_notas` (cada evento uma vez; ninguém lê pela API); e `encomendas_receber_das_notas()`, que só a chave de serviço chama e que, desligada, recusa tudo. Separa a regra da chegada (`chegada_do_fornecedor`) e a do problema (`registrar_problema`) dos botões `marcar_em_conferencia` e `marcar_problema`, que continuam iguais; o recado sem login é assinado por quem fez o pedido (`autor_do_recado`). As leituras das telas (`minhas_encomendas`, `encomendas_de_compras`) passam a trazer a NF, quando foi lançada e a quantidade conferida, no fim das colunas. Essas nove funções e o bloco das colunas da nota têm o mesmo texto de `cotador-banco.sql` e `cotador-encomendas.sql`, e um teste confere: rodar um arquivo não desfaz o outro, em qualquer ordem. Pode rodar de novo. Conferência: tudo true (inclusive `integracao_desligada`) |
| `encomendas-envio-notas.sql` | **Rodado em 23/12/2026** (parte 2, o envio, 18/12/2026). Depois de `encomendas-sistema-notas.sql`. Só acrescenta: `fornecedores_b2b.codigo_rsys`, a data de corte `config_compras.integracao_notas_desde`, a tabela `encomendas_envio_notas` (o que foi aceito lá e o que falhou; ninguém lê pela API) e as funções do lote e do resultado, só para a chave de serviço. Para Compras e TI (a porta de sempre, `posso_atender_fila`): `integracao_notas_de_compras()` (a situação do envio, para o Painel) e `alterar_codigo_rsys()`. **Sem gatilho na tabela das encomendas**: os botões de Compras não mudam. Desde 23/12/2026, também o marcador da busca (`config_compras.integracao_notas_marcador`, só anda para a frente) e `encomendas_notas_ha_o_que_fazer()`, a condição do agendamento — só a chave de serviço; e `vendedores_no_sistema_das_notas`, o nome lá de quem a lista de lá chama pelo apelido (ninguém lê pela API). Pode rodar de novo. Conferência: tudo true (inclusive `nada_para_enviar` e `agendamento_parado_enquanto_desligada`, enquanto desligada) |
| `encomendas-envio-agendar.sql` | **Rodado em 23/12/2026, às 16:24, junto com a ligação** (data de corte 23/12/2026 16:24). Rodado só na hora de ligar a integração, depois de publicar `enviar-encomendas-notas` e criar os Secrets: o agendamento de minuto em minuto, que só chama a função quando há o que enviar ou, ligada a integração, para buscar o que aconteceu lá (seg–sáb, 7h–20h). O endereço em maiúsculas é trocado na entrega |
| `conferir-encomendar-do-vendedor.sql` | **Consulta, quando o "Encomendar" não aparecer.** Só lê. O cartão esconde o botão em dois casos: cotação nos B2B de quem é do Callcenter, sem o fator digitado; e resposta do comprador sem opção. Com o nome completo, o setor e a loja de quem cotou em toda linha: quem é (e se monta o preço), as cotações nos B2B dos últimos 3 dias e o que pediu ao comprador nos últimos 7, com quantas opções vieram. Procura pelo começo do nome: trocar o filtro do `with` para outra pessoa |
| `escala-importada.sql` | **Rodado em 21/12/2026** (a escala da Dani). As tabelas `escala_pessoas` (horário e rodízio de cada um) e `escala_dias` (o código de cada dia). Lê quem lê as batidas (a própria pessoa, o RH, a alçada); ninguém grava pela API — só o SQL de importação. O mesmo bloco está no `esquema.sql`. Pode rodar de novo. Conferência: tudo true. Ver "A escala importada" abaixo |
| `conferir-escala-colaboradores.sql` | **Consulta da escala nova (21/12/2026).** Só lê. Os ativos das cinco lojas da escala, com id, nome, loja e o horário da ficha em toda linha: liga os nomes (e apelidos) da planilha da Dani ao cadastro e compara os horários |
| `contrato-com-data.sql` | **Rodado em 22/12/2026** (o contrato com data). A ficha guarda os contratos de antes do atual (`contratos_anteriores`, cada um até o dia `ate`): mudar cargo, setor, turno ou jornada com "vale a partir de" deixa os dias passados contados com o contrato de antes — o Isaac saiu do estágio e o espelho inteiro dele virou de efetivo. Só o RH e o TI mudam o histórico (gatilho `contrato_anterior_so_do_rh`); a leitura é pela função `contratos_anteriores()`, para quem vê a jornada da pessoa, e não pela tabela. **Rode ANTES de colar `apurar-ponto` e `lembrar-pendencias` e de publicar o aplicativo desta versão.** Pode rodar de novo. Conferência: tudo true |
| `escala-editavel.sql` | **Rodado em 21/12/2026** (a escala montada na tela). Depende de `escala-importada.sql`. Períodos na escala (`desde`, `fora`: horário e saída valem de um dia em diante, o passado não muda), o registro `escala_alteracoes` e as funções `salvar_dias_da_escala`, `salvar_pessoa_na_escala` e `tirar_da_escala`, que conferem no banco a alçada (`posso_editar_escala`: RH, ou quem decide a jornada da pessoa, menos ela mesma), o dia (só de hoje em diante) e o código. As tabelas seguem sem escrita pela API. **Rode ANTES de publicar o aplicativo e as funções desta versão**: elas já leem `desde` e `fora`. O importador passa a depender dele. Pode rodar de novo. Conferência: tudo true |
| `conferir-escala-no-ar.sql` | **Consulta da escala no ar (21/12/2026).** Só lê. Uma linha por ativo das cinco lojas: o regime que o sistema usa (rodízio, segunda a sexta ou FORA da escala), o horário da escala e até que dia vai a planilha importada. Rode depois de cada importação |
| `conferir-fora-da-escala.sql` | **Consulta de quem está fora da escala (21/12/2026).** Só lê. Batidas, lançamentos e fila desde 01/12 de cada ativo fora da escala: quem não bate ponto (gerentes, RH, diretoria) tem de dar zero nas três colunas |
| `conferir-divergencias-por-tipo.sql` | **Consulta, quando quiser.** Só lê. As divergências abertas de cada loja por tipo e maquininha, com as que abriram na última hora separadas das de antes, e o primeiro e o último dia |
| `conferir-extratos-novos.sql` | **Consulta, depois de subir extratos.** Só lê. (1) Os extratos subidos hoje; (2) as divergências que abriram ou fecharam nas últimas 3 horas, por tipo; (3) cada "Cancelada na maquininha" aberta, com o lançamento, a duplicata e a autorização |
| `diagnostico-so-extrato-e-so-rsys.sql` | **Consulta, quando as "só no extrato" e "só no RSYS" parecerem demais.** Só lê. Junta cada "só no extrato" aberta com a "só no RSYS" mais parecida da mesma loja e maquininha (valor a até R$ 1, venda a até 10 dias) e diz o que as separa: autorização diferente nos dois lados, um lado sem autorização (parcelas, valor ou pagamento longe do vencimento), ou nenhuma parecida no RSYS. Uma linha por motivo, com até 6 exemplos |
| `diagnostico-so-extrato-no-rsys-inteiro.sql` | **Consulta, depois da de cima.** Só lê. Procura cada "só no extrato" aberta em TODAS as parcelas do RSYS da loja (não só nas divergências), pela autorização ou pelo valor e data, e diz o motivo: não está no RSYS, já casou com outra linha, mesma autorização com outra parcela ou maquininha, autorização diferente, ou um lado sem autorização e o pagamento longe do vencimento. Com o período dos pagamentos e até 4 exemplos, a autorização dos dois lados primeiro |
| `diagnostico-so-extrato-exemplos.sql` | **Consulta, depois da de cima.** Só lê. Uma linha por divergência, em colunas curtas: (A) até 15 "autorização diferente" com a parcela do RSYS ao lado; (B) até 15 "não está no RSYS" procuradas em todas as lojas e com qualquer número de parcelas; (C) a primeira venda e o primeiro vencimento que o RSYS mandou de cada loja |
| `cotador-margens-pela-planilha.sql` | **Uma vez, antes de publicar a tela nova de Margens.** A Tabela de Markups da semana entra pela tela, sem SQL: Compras (ou o Gerente) escolhe o .xlsx em Ferramentas → Cotação de peças → Margens, confere a prévia marca por marca e grava; tudo ou nada. Cria `posso_atualizar_margens()` (Compras e Gerente+), `atualizar_margens_pela_planilha()`, a coluna `margens_por_marca.origem` (tela ou planilha: a planilha vence o ajuste da tela, e a prévia avisa) e `atualizacoes_de_margens` (quem atualizou, quando, com qual planilha). Depende de `cotador-precificacao.sql`. Pode rodar de novo. Conferência: as quatro peças criadas |
| `cotador-fornecedores-carga.sql` | **Rodado na produção em 27/10/2026** (cotador). Os B2Bs novos da tabela do Elias (Barros, Disape, Furacão, Haifer, Lucios, Rolemar, Sky Peças) e a CHG Automotiva, com frete por peça e pedido mínimo, **todos desligados**: cada um é ligado quando o leitor dele for validado. Pode rodar de novo (não mexe no que já existe). Depende de `cotador-banco.sql` e `cotador-encomendas.sql`. Conferência: os fornecedores e quem está ligado |
| `cotador-vespor.sql` | **Uma vez (11/11/2026), ANTES de atualizar a extensão para a 1.1.1 no PC de Compras.** Cadastra a Vespor Pro ligada: frete grátis, pedido mínimo R$ 2.000, entrega só em Pirassununga. Sem ela, a estação com a extensão nova manda um fornecedor que o banco não conhece e o `gravar_cotacao` recusa a cotação inteira. Conferência: a linha da Vespor |
| `cotador-relatorios.sql` | **Rodado na produção em 27/10/2026** (cotador). Relatórios e insights: as cotações e as solicitações ao comprador do período, para Compras e Gerência (com `jornada_das_encomendas`, do `cotador-encomendas.sql`). Depende de `cotador-banco.sql` e `cotador-encomendas.sql`. Especificação em [cotador/SPEC-insights-cotacao.md](cotador/SPEC-insights-cotacao.md). Conferência: as duas funções |
| `cotador-encomendas.sql` | **Rodado na produção em 27/10/2026** (cotador). Encomendas e o painel de pedidos de Compras: o vendedor encomenda pela cotação (custo congelado do banco), cancela até o horário de corte; Compras fecha o pedido, marca a conferência; o vendedor confirma "Recebi". Pedido mínimo por fornecedor, horário de corte, `mensagens.encomenda_id`. Depende de `cotador-banco.sql` e `cotador-precificacao.sql`. Também o caminho até o cliente (transferência das filiais, Entregue, Problema, Cliente desistiu), os recados escritos pelo banco na conversa "Compras · vendedor" (criada pelo `cotador-banco.sql`, que deve rodar antes), o fator do Callcenter, a validade de 24 h do preço e a lista da loja para o Gerente: [cotador/SPEC-comunicacao-recebimento.md](cotador/SPEC-comunicacao-recebimento.md). Especificação em [cotador/SPEC-pedidos-compras.md](cotador/SPEC-pedidos-compras.md). Conferência: o horário de corte e o pedido mínimo da Roles |
| `cotador-cartao-no-chat.sql` | **Não precisa rodar:** a coluna já vem no `cotador-banco.sql` (cotador). A coluna `mensagens.cotacao_codigo`: a resposta do comprador chega ao vendedor como cartão com botão que abre a cotação. Só essa mensagem manda a coluna — sem o script, falha só o cartão, o chat continua. Conferência: a coluna |
| `cotador-banco.sql` | **Rodado na produção em 27/10/2026**, o primeiro do cotador. O banco do cotador B2B: quem cota (Balcão, Callcenter, Gerente+), quem vê custo (Callcenter, Compras, Gerente+) e quem atende a fila (Compras, TI). Especificação em [cotador/SPEC-banco-cotacao.md](cotador/SPEC-banco-cotacao.md). Conferência: as regras criadas |
| `conferir-acesso-cotador.sql` | **Não altera nada.** Quem enxerga o quê no cotador, pessoa a pessoa: cota, vê custo, atende Compras, vê relatórios. Quem fica de fora vem primeiro; o conserto é o setor na ficha |
| `conferir-central.sql` | **Não altera nada.** Publicar na Central falhou — diz se a causa é coluna faltando, política ou nível |
| `aparelhos-para-push.sql` | **Rode uma vez, antes de distribuir o APK.** Cria a tabela dos aparelhos que recebem aviso com o app fechado. Sem ela o aplicativo não consegue guardar o endereço de entrega, e o aviso nativo não chega |
| `aparelho-troca-de-dono.sql` | **Rode uma vez, depois do anterior.** Cria `registrar_aparelho()`, que o aplicativo usa para guardar o endereço de entrega. Sem ela, o celular que troca de dono (o do balcão, de turno em turno) seguiria recebendo o chat de quem saiu — a política de UPDATE esconde a linha do dono anterior, e o update antigo afetava zero linhas calado |
| `foto-de-perfil-no-balde.sql` | **Rode uma vez.** A foto de perfil passou a viver no armazenamento em vez de base64 dentro da ficha — este script acrescenta o prefixo `perfil/` às regras do balde, para ninguém subir foto na pasta de outro. No fim diz quantas fotos ainda faltam converter |
| `auditoria-leve.sql` | **Uma vez (21/10/2026).** Depois de `rls-mais-leve.sql`, a consulta mais cara do banco passou a ser a auditoria (409 ms, 1.327 vezes): a regra perguntava `sou_admin()` e `meu_setor()` em cada linha. Agora uma vez por consulta; e a leitura de `participantes` pergunta a lista `minhas_conversas` uma vez, em vez de `participo_da_conversa` por linha. O que cada um vê não muda. Zera as estatísticas para a próxima medição. Conferência: as três `true` |
| `mensagem-apagada.sql` | **Uma vez (21/10/2026).** Apagar mensagem deixa o lugar, como no WhatsApp: a linha fica e o banco tira o conteúdo (texto, anexo, reações, fixação); os outros veem "Esta mensagem foi apagada". Quem apaga continua sendo o autor ou o TI (`apagar_mensagem`), e a apagada não volta nem ganha reação. Antes de rodar, o aplicativo segue apagando a linha inteira. Conferência: as três `true` |
| `erros-do-app.sql` | **Uma vez (20/10/2026).** O registro de erros do aplicativo: cada erro de tela (que agora não derruba mais o sistema inteiro — `ProtecaoDaTela`) e cada erro solto do navegador vira uma linha em `erros_do_app`. Só o técnico (tela, mensagem, pilha, versão, navegador); quem foi sai da sessão. Qualquer logado grava, só o TI lê, guarda 90 dias. Conferência: as três `true` |
| `diagnostico-erros-do-app.sql` | Só leitura: os erros dos últimos 7 dias, agrupados por tela e mensagem, com quantas vezes, em quantas pessoas e a última vez. O primeiro da lista é o que mais aconteceu |
| `medir-trafego.sql` | Só leitura: quantas vezes cada consulta da API rodou desde a última limpeza das estatísticas. A coluna de linhas não serve (a API devolve tudo numa linha só); as VEZES mostram a carga completa se repetindo — foi assim que o laço dos grupos oficiais apareceu (26/10/2026) |
| `medir-estabilidade.sql` | Só leitura: o banco aguenta todo mundo? Contra a base de 21 a 26/10 (47 pessoas): cargas por pessoa por dia de cada tabela, as 5 consultas que mais rodaram, aparelhos no tempo real e a estimativa das mensagens de tempo real do chat, quanto do banco vai para o tempo real, desde quando ele está ligado, conexões, memória, travamentos, consultas lentas, e por dia pessoas, batidas, mensagens e erros. Feito para a primeira semana com as 89 pessoas (30/10/2026); junto com Organization → Usage do painel |
| `zerar-medicao.sql` | **Não mexe em dado nenhum.** Zera os contadores de consultas do banco para a próxima `medir-estabilidade.sql` contar só o que veio depois de uma mudança. Rode logo depois da mudança e meça dois ou três dias úteis depois. Conferência: a hora da limpeza, que tem de ser agora |
| `medir-peso-das-cargas.sql` | Só leitura: quanto pesa uma carga completa de cada tabela grande, no pior caso (quem enxerga tudo). Junto com as vezes de `medir-trafego.sql`, diz de onde vem o tráfego (Egress) do Supabase |
| `diagnostico-horas-extras.sql` | Só leitura: a hora extra dos últimos 30 dias por estado, origem (fila ou correção de batida) e quem decidiu — confere que ela passa pelo líder antes de entrar no banco de horas |
| `diagnostico-horas-de-uma-pessoa.sql` | Só leitura: cada dia apurado de uma pessoa nos últimos 60 dias, com estado, origem e quem decidiu, com data e hora (troque o nome no `ilike`) |
| `horarios-dos-colaboradores.sql` | Só leitura: o horário de cada pessoa que bate ponto, por loja — turno, entrada, almoço, saída, sábado e quando confirmou. Para as gerentes conferirem (Export → CSV). Horário errado: o RH troca o turno na ficha |
| `diagnostico-entradas-de-hoje.sql` | Só leitura: a entrada de hoje de cada pessoa contra o horário do turno gravado na ficha, com os minutos de diferença — aponta quem está na filial com horário de Pirassununga (A ou B) e quem ainda não confirmou o horário |
| `diagnostico-batidas-seguidas.sql` | Só leitura: as marcações de hoje a menos de 15 min da anterior da mesma pessoa, e o que cada uma virou — a repetida até 2 min fica fora da jornada, na fila do RH (esperado); a que ENTROU NA JORNADA como o passo seguinte estraga o dia e é a que precisa de correção |
| `saude-do-dia.sql` | Só leitura: o retrato de hoje numa tabela — ativos, quem não tem login, quem entrou, batidas, horários não confirmados, mensagens, erros das telas, conexões ao banco, tamanho do banco e celulares com o app. Rode nos dias de entrada de gente nova |
| `diagnostico-nao-lidas.sql` | Só leitura: o balão do chat mostra não lidas que a lista não mostra — em que conversas elas estão, de quem, quantas são de sistema ou apagadas, e se a conversa saiu da lista (troque o id da pessoa) |
| `diagnostico-aviso-do-recado.sql` | Só leitura: o recado de Compras apareceu no chat do vendedor, mas o celular não avisou (troque o nome no `ilike`) — os recados dos últimos 2 dias, quem mandou, os aparelhos do vendedor e se ele segue na conversa |
| `corrigir-falta-fernanda-metzner-30-10.sql` | **Uma vez (09/11/2026).** A falta da sexta 30/10 da Fernanda Metzner, abonada na fila com 0 minutos, vira débito das 8h00 previstas, por decisão do administrador. Só altera a linha ainda aprovada com 0 minutos. Conferência: uma linha, `debito`, 480 |
| `corrigir-falta-mikael-21-11.sql` | **Uma vez (25/11/2026).** A falta do sábado 21/11 do Mikael, combinada para descontar do banco e abonada na fila com 0 minutos, vira débito das 4h00 previstas. Só altera com um único Mikael ativo e a linha ainda aprovada com 0 minutos; pendente, confirma-se na fila. Conferência: `debito`, 240 |
| `corrigir-dia-da-lyvia-15-10.sql` | **Uma vez (25/11/2026).** O débito de 4h14 do 15/10 da Lyvia foi aprovado com o dia fechado às 08:30; as batidas foram corrigidas depois, com o dia aberto, e a decisão ficou com a conta antiga. Por decisão do Elias, vira hora extra de 3h48 já aprovada (Correção administrativa). Só altera com uma única Lyvia ativa e o dia com o débito de 254 min aprovado ou a hora extra de 228 pendente. Conferência: `hora_extra`, 228, `aprovado`, saldo −230 min |
| `corrigir-sabado-da-lyvia-11.sql` | **Uma vez (25/11/2026).** Como o do Mikael: o sábado de novembro que a Lyvia faltou, abonado na fila com 0h00, vira débito das 4h00 previstas. Acha o dia sozinho — sábado de novembro aprovado com 0 min, previsto 240, sem batida e sem ausência aprovada — e só altera se houver exatamente um. Conferência: os sábados de novembro, o da falta com `debito`, 240 |
| `diagnostico-falta-que-volta-a-zero.sql` | Só leitura: os três dias corrigidos à mão para débito (Leigislaine 07/11, Fernanda Metzner 30/10, Mikael 21/11) — como o dia está agora e se há ausência aprovada cobrindo o dia, que faz a apuração da madrugada zerar o débito. Sem observação nem anexo |
| `corrigir-falta-leigislaine-07-11.sql` | **Uma vez (09/11/2026).** A falta do sábado 07/11 da Leigislaine, abonada na fila com 0 minutos, vira débito das 4h00 previstas, por decisão do administrador. Só altera a linha ainda aprovada com 0 minutos. Conferência: uma linha, `debito`, 240 |
| `diagnostico-atestado-da-beatriz.sql` | Só leitura: as ausências de uma pessoa desde 01/10 e cada lançamento do banco, dizendo se o dia está coberto por ausência aprovada (troque o nome no `ilike`). Débito em dia coberto = a regra que derruba o débito não rodou |
| `diagnostico-holerite-no-celular.sql` | Só leitura: para quem o holerite não abre ou não mostra "Assinar" no celular (troque os nomes no `ilike`) — se tem o aplicativo Android, o navegador e os erros registrados nos últimos 14 dias, e quantos holerites estão assinados |
| `diagnostico-holerites-do-mes.sql` | Só leitura, só contagens: por mês e dia de publicação, quantos holerites, assinados e arquivos trocados depois de publicados |
| `diagnostico-holerites-faltando.sql` | Só leitura: os ativos sem a folha do mês (troque o mês no começo) e se receberam o adiantamento dele. Só nomes e loja |
| `holerite-por-tipo.sql` | **Uma vez (03/11/2026), ANTES de subir o sistema novo.** Folha e adiantamento no mesmo mês: um documento por pessoa, mês e tipo. Marca como adiantamento o de outubro/2026 publicado antes de 03/11; o resto fica como folha |
| `holerite-decimo-terceiro.sql` | **Uma vez (10/11/2026), ANTES de publicar o 13º.** O banco passa a aceitar o terceiro tipo de holerite, "13º salário", ao lado do adiantamento e da folha. Não toca em nenhum documento publicado |
| `diagnostico-horario-proprio.sql` | Só leitura: o turno e o horário próprio gravados de quem tem "marc" no nome (troque no `ilike`) — para saber se o horário digitado chegou ao banco antes de mexer em código |
| `dias-abonados-para-a-lideranca.sql` | **Uma vez (06/11/2026), ANTES de subir o sistema novo.** O espelho do líder fecha igual ao do RH: o atestado aprovado não chega ao líder (dado de saúde), e sem ele o dia abonado saía negativo no aparelho dele. A tabela `dias_abonados` guarda só quem e de que dia a que dia — sem tipo, anexo nem observação —, mantida por gatilho a cada aprovação, recusa ou remoção, e no tempo real. Lê a pessoa, quem responde por ela e o RH; ninguém grava direto. Conferência: `gatilho_1` e `tempo_real_1` em 1, e o 04/11 da Beatriz em `da_beatriz` |
| `afastamentos.sql` | **Uma vez (17/10/2026), ANTES de republicar `apurar-ponto` e `lembrar-pendencias`.** O afastamento: o RH registra na ficha (início, fim ou sem data de volta, motivo); o dia afastado vira situação do dia — "Afastado" no espelho, prevê zero, não é falta nem cobrança — e a pessoa não bate ponto (`recusar_batida_de_afastado`, na marcação original). Lê quem é a pessoa, quem responde por ela e o RH; grava só RH e TI. Conferência: as três `true` |
| `reabrir-14-12-com-a-meia-hora.sql` | **Uma vez (15/12/2026), depois de `meia-hora-a-mais-no-horario-proprio.sql` e antes de `apuracao-rodar-agora.sql`.** **ALTERA.** Devolve a pendente as horas extras e débitos de 14/12 já aprovados de quem está em A, B, C, D ou P (fora o estágio), anotando quem tinha decidido e quanto: foram decididos com a saída antiga, e a meia hora a mais os mudou. A apuração refaz a conta — na tolerância, zera e sai da fila; acima, volta ao líder com o valor certo. Com as funções antigas, devolveria os +30 à fila. Pode rodar de novo. Conferência: o que foi reaberto; rode de novo depois da apuração para ver a conta nova |
| `reabrir-14-12-aprovados-antes-da-apuracao.sql` | **Uma vez (15/12/2026), depois de `reabrir-14-12-com-a-meia-hora.sql`, e em seguida `apuracao-rodar-agora.sql`.** **ALTERA.** Entre o primeiro reabrir e a apuração, a fila de 14/12 foi aprovada ainda com o previsto antigo (480), e duas correções de batida gravaram o mesmo — 7 dias com a meia hora contada como extra. Devolve a pendente o que alguém (não a tolerância) decidiu em 14/12 antes da apuração de 15/12 15:41 UTC, anotando quem, quando e quanto. Pode rodar de novo. Conferência: quem foi reaberto agora |
| `reabrir-14-12-8h24-sem-almoco-de-1h36.sql` | **Rodado em 22/12/2026** (6 reabertos: 5 zerados, 1 de volta à fila). **Uma vez (22/12/2026), depois de colar de novo `apurar-ponto` e `lembrar-pendencias`, e em seguida `apuracao-rodar-agora.sql`.** **ALTERA.** A segunda parte do 14/12: a rede inteira fez 8h30 nesse dia (Elias), e quem tem 8h24 na escala sem o almoço de 1h36 (Descalvado e Palmeiras com entrada 08:36 ou saída 17:54; volta do almoço 13:06; Almir de Oliveira Machado e Leigislaine Alves Barbosa) ficou com 504. Devolve a pendente as APROVADAS de 14/12 dessas pessoas, anotando quem decidiu e quanto; a apuração refaz com 510. Rodar de novo não reabre nada. Conferência: ninguém da escala com 504 em 14/12 |
| `reabrir-24-12-dia-inteiro.sql` | **Uma vez, depois de colar de novo `apurar-ponto` e `lembrar-pendencias` (29/12/2026), e em seguida `apuracao-rodar-agora.sql`.** **ALTERA.** Desfaz o de baixo: pela planilha, o 24/12 vale o dia inteiro para quem não faz rodízio (trabalhou de 8h às 12h → deve 4h24; folgou → deve 8h24) e quem faz rodízio é abonado (Elias, 29/12/2026). Devolve a pendente as decisões APROVADAS de 24/12 de quem NÃO fazia rodízio (inclui fora da escala) com 240 ou menos previstos, anotando quem decidiu e quanto; a apuração refaz com o dia inteiro. Rodízio não é tocado. Rodar de novo não reabre nada. Conferência: o 24/12 de todos com lançamento, com a escala em toda linha; rode de novo depois da apuração |
| `reabrir-24-12-meio-periodo.sql` | **Rodado em 28/12/2026 — NÃO RODAR DE NOVO: a regra estava errada** (desfeita pelo de cima). **ALTERA.** O 24/12 foi de 8h às 12h, mas quem não faz rodízio teve o dia inteiro previsto (débito de ~4h24 para quem veio; 8h24 na folga). Regra nova (Elias, 28/12/2026): meio período prevê 4h para todos, a folga desconta 4h, o estagiário fora da escala também tem 4h e a hora extra da véspera conta simples. Devolve a pendente as decisões APROVADAS de 24/12 com mais de 240 previstos, anotando quem decidiu e quanto; a apuração refaz. Rodar de novo não reabre nada. Conferência: o 24/12 de todos com lançamento; rode de novo depois da apuração |
| `reabrir-14-12-almoco-de-1h30-na-escala.sql` | **Rodado em 22/12/2026** (22 reabertos: 16 zerados, 6 de volta à fila). **Uma vez (22/12/2026), depois de colar de novo `apurar-ponto` e `lembrar-pendencias`, e em seguida `apuracao-rodar-agora.sql`.** **ALTERA.** Em 14/12 o almoço ainda era de 1h30 (dia de 8h30), mas a escala contou esse dia com o horário da planilha (1h36, 8h24): 504 de previsto onde eram 510. Devolve a pendente as decisões APROVADAS de 14/12 de quem tinha almoço de 1h36 na escala, anotando quem decidiu e quanto; a apuração refaz com 510 (546 na semana com sábado). Rodar de novo não reabre nada. Conferência: o 14/12 de quem está na escala, pessoa a pessoa; rode de novo depois da apuração |
| `reabrir-desde-14-12-pela-escala.sql` | **Uma vez (21/12/2026), depois de ligar a escala (`escala-importada.sql`, a importação, as funções e o aplicativo publicados) e em seguida `apuracao-rodar-agora.sql`.** **ALTERA.** Devolve a pendente as decisões APROVADAS (hora extra, débito e falta) de 14/12 até ontem de quem está na escala, anotando quem tinha decidido e quanto: foram decididas pelo turno da ficha. A apuração refaz pela escala — na tolerância ou na folga da escala, zera e sai da fila; fora dela, volta ao líder. As recusadas ficam. **Rodado em 21/12/2026** (82 reabertos; 106 zerados e 45 de volta à fila depois da segunda rodada). Rodar de novo não toca nada: só reabre o decidido antes da apuração das 12:56 e sem a anotação. Conferência: por loja e dia, reabertos, na fila e zerados; rode de novo depois da apuração |
| `meia-hora-a-mais-no-horario-proprio.sql` | **Uma vez (15/12/2026), depois de republicar `apurar-ponto` e `lembrar-pendencias`.** **ALTERA.** A meia hora a mais na carga diária, desde 14/12, para quem tem horário próprio (turno P): a saída vai 30 minutos depois, e o horário de antes fica valendo até 13/12. O estágio não muda. A, B, C e D mudam no código (`MEIA_HORA_A_MAIS`). Pode rodar de novo, não soma outra meia hora. Conferência: cada pessoa do turno P com a saída até 13/12 e a de agora; "não mudou: conferir" é quem já tinha horário valendo depois de 14/12 |
| `turnos-das-filiais.sql` | **Uma vez (28/10/2026), ANTES de republicar `apurar-ponto` e `lembrar-pendencias`.** Os horários das filiais: turno C (08:00 às 17:40) e D (08:20 às 18:00), com almoço de 1h30 às 11:00 ou às 12:30, medido pela duração a partir da saída. Na primeira batida cada um escolhe só os da própria loja — Pirassununga e a central A ou B, as filiais C ou D. Conferência: as duas `true` |
| `atestados-anexados-na-batida.sql` | **Uma vez (29/10/2026).** O atestado anexado no motivo da batida ficava preso ao dia de ponto, na fila da líder, e nunca chegava ao RH (Beatriz, 28/10). Leva ao painel de Atestados, como **pendente** e com o mesmo documento, cada dia de ponto com anexo e motivo de saúde; o RH decide e, aprovado, o dia é abonado — o débito cai mesmo que a líder já o tenha aprovado (republique `apurar-ponto` para a madrugada fazer o mesmo). Pode rodar de novo, não duplica. Conferência: cada dia com anexo e se já está com o RH; "não" com motivo de saúde é o que o filtro não reconheceu |
| `sincronizacao-pelo-que-mudou.sql` | **Uma vez (30/10/2026).** Para o aparelho deixar de baixar tabelas inteiras: as oito tabelas que ele guarda (batidas, apurações, ausências, afastamentos, mensagens, leituras, participantes, conversas) ganham `alterado_em`, carimbado pelo próprio banco em toda inserção e alteração, e `resumo_da_sincronizacao`, que diz em poucos bytes quantas linhas a pessoa enxerga, a última alteração e a assinatura dos ids — com a RLS valendo. Sem ele, o aplicativo segue baixando tudo, como antes. Pode rodar de novo. Conferência: uma linha por tabela, "sim / sim" e o total de linhas |
| `horario-proprio.sql` | **Uma vez (17/10/2026), ANTES de republicar `apurar-ponto` e `lembrar-pendencias`.** O horário digitado pelo RH para quem não cabe em A nem B: a coluna `horario_proprio` e o turno `P` (o banco só aceita completo e na ordem), a pessoa não muda o próprio horário, e `fichas_reservadas` passa a trazê-lo a quem vê o turno — senão o líder cobraria pela tolerância do A. Conferência: as três `true` |
| `assinatura-responsavel-so-espelho.sql` | **Uma vez (16/10/2026).** Em produção ficou a primeira versão de `assinar_como_responsavel` (senha, holerites, espelhos), e o sistema chama a de dois parâmetros (senha, espelhos) — a Dani, ao assinar espelhos como responsável, ouvia "ainda não foi ligada no banco". Sai a de três, entra a de dois, com o mesmo texto de `assinatura-responsavel.sql`. Conferência: as duas `true` |
| `rls-mais-leve.sql` | **Uma vez (16/10/2026).** Deixa leve a leitura do ponto: as regras de quem vê batida, apuração, compensação, marcação original e justificativa perguntavam a alçada (`posso_decidir_jornada`, que sobe o organograma) a cada linha — ler o ponto levava 1,4 s. Agora a lista de quem cada um alcança é montada uma vez por consulta (`minha_alcada_de_jornada`). O que cada um vê não muda. Conferência: as duas `true` |
| `medir-plano.sql` | **Não altera nada.** Já é hora do plano Pro? Uma linha por limite do gratuito (banco, Storage, usuários ativos, conexões) com o uso, a fração e o veredito (OK · ATENÇÃO · PAGAR), e em quanto tempo o banco enche no ritmo dos últimos 30 dias. Tráfego, tempo real e funções ficam no painel, em Organization → Usage. Leitura em [LIMITES-SUPABASE.md](LIMITES-SUPABASE.md) |
| `medir-lentidao.sql` | **Não altera nada.** Onde o banco gasta tempo: as consultas que mais somam tempo (pg_stat_statements), tabelas lidas inteiras por falta de índice, conexões abertas e o acerto do cache. Feito quando o sistema ficou lento depois de o ponto entrar para mais gente (16/10/2026) |
| `medir-saude.sql` | **Não altera nada.** O check-up do banco, numa tabela com veredito por item (OK · ATENÇÃO · PROBLEMA): tamanho e maiores tabelas, cache, conexões e transação esquecida aberta, linhas mortas, consultas lentas, índices sem uso, tabela sem RLS, idade das transações, deadlocks, e as tarefas agendadas (pg_cron) com a resposta das funções que elas chamam. Rodar uma vez por mês, ou quando algo parecer estranho (14/11/2026) |
| `medir-consumo.sql` | **Não altera nada.** Quanto o projeto gasta dos limites do Supabase: tamanho de cada tabela, peso das fotos de perfil (que são base64 dentro do banco), arquivos no Storage e o crescimento mês a mês. A leitura dos números está em [LIMITES-SUPABASE.md](LIMITES-SUPABASE.md) |
| `conferir-homologacao.sql` | **Não altera nada. Rode antes do reset de início oficial e sempre que mexerem na batida.** O registrador de ponto (REP-P) na produção, numa tabela só, uma linha por verificação com `ok`: as travas da marcação original, dos eventos do REP e da decisão do RH; nenhuma política de gravação pela API; a versão da `registrar_marcacao`; a recusa da batida de afastado (decisão de 17/10, a rever com o art. 74); o hash de TODA marcação refeito na ordem do NSR, por CNPJ (antes do reset, uma quebra por CNPJ é a passagem para a etapa 2a); NSR sem buraco nem repetição; contador no maior NSR; marcações sem CPF/CNPJ; estabelecimentos; identificação do REP e INPI. Testada no banco local íntegro e adulterado (29/12/2026) |
| `conferir-prontidao.sql` | **Não altera nada. Rode antes de abrir o sistema para mais gente.** Confere se o banco tem TODA coluna que o código manda (é o que teria pego o `publicacao_id` antes de o chat parar), se as tabelas que o sistema escreve têm política de INSERT e UPDATE, e mostra o retrato do que já está lá dentro |
| `apuracao-rodar-agora.sql` | **ALTERA.** Roda a apuração do ponto já, sem esperar as 03:00 — o comando do próprio agendamento (`cron.job`), com o endereço e o segredo do cofre; não há nada para trocar. Use depois de publicar uma regra nova em `apurar-ponto`, ou de corrigir um dia à mão. A resposta chega depois: o `select` comentado no fim mostra o que a função respondeu |
| `conferir-sabado-da-fernanda.sql` | **Não altera nada.** Sábado de folga trabalhado que não foi para o banco de horas: mostra a ficha, as batidas dos sábados, a folga lançada, o que a apuração gerou (e se espera aprovação) e a compensação do sábado. Troque `fernanda%` pelo nome de outra pessoa para o mesmo caso |
| `ficha-propria-protegida.sql` | **ALTERA.** A trava por coluna da própria ficha (`apenas_rh_move_o_organograma`) passa a devolver também nome, login, matrícula, CNPJ, departamento, data de admissão e "ativo" quando quem grava não cuida de pessoas. Necessária desde que o app grava a ficha por UPDATE (e não upsert, que barrava a foto e a presença de todo colaborador). Pode rodar de novo |
| `cpf-e-comprovante.sql` | **ALTERA.** O CPF do colaborador numa tabela própria (só a pessoa e quem cuida de pessoas leem; a pessoa registra o dela uma vez por `registrar_meu_cpf`, o RH corrige por `corrigir_cpf`, os dois conferem os dígitos) e o carimbo do comprovante de cada batida: NSR, hora registrada, CNPJ do empregador e código de verificação (SHA-256), gravados pelo gatilho `carimbar_batida` e devolvidos ao original em toda alteração. Numera as batidas antigas na ordem em que foram gravadas. Pode rodar de novo |
| `corrigir-sabado-do-estagio.sql` | **ALTERA.** O sábado do estagiário de 5h (E2/E3) que entrou como hora extra com previsto zero, antes de o turno passar a prever o sábado (05/10/2026): reescrito com zero minutos, aprovado, quando o trabalhado ficou a até 10 min das 4h. Pode rodar de novo sem efeito |
| `corrigir-saida-de-sabado.sql` | **ALTERA.** A saída do sábado que entrou como "saída para almoço" (estagiário num sábado fora da escala, antes da `sequenciaDoDia`): vira saída. Pode rodar de novo sem efeito. Depois rode a `apuracao-rodar-agora.sql` |
| `conferir-quem-le-o-que.sql` | **Não altera nada.** Para cada tabela: se a RLS está ligada e qual é a regra de LEITURA em produção — "TODOS LEEM" é linha que chega ao aparelho de qualquer pessoa logada. Regra do sistema: o que não é para a pessoa não vai para ela, nem escondido. A última linha conta as fichas com senha de 1º acesso guardada (só o número) |
| `zerar-saldo-sem-ponto.sql` | **ALTERA.** Antes de abrir para a loja: apaga as apurações de quem não tem marcação de ponto nenhuma, para ninguém entrar no sistema vendo um débito de dia que não trabalhou. Não toca em quem já bateu ponto |
| `conferir-sabado.sql` | **Não altera nada.** O sábado de alguém previu zero e o que a pessoa trabalhou virou hora extra — separa as duas causas: `trabalha_sabado` desligado na ficha (cadastro errado) ou folga aprovada naquele dia (previsto zero está certo) |
| `conferir-tolerancia.sql` | **Não altera nada.** Saldo de alguém não bate com o que a pessoa diz ter trabalhado — mostra quanto do saldo dela veio de minutos que a tolerância aprovou sozinha (art. 58 §1º da CLT manda não descontá-los) |
| `conferir-15-12-com-8h24.sql` | **Não altera nada.** O primeiro dia com almoço de 1h36 (15/12/2026) saiu com 504 minutos previstos? Resumo por turno e previsto, e uma linha por pessoa com veredito: OK, CONFERIR (A–D fora do estágio com previsto diferente de 504) ou conta própria (P e estágio) |
| `conferir-faltas-pendentes.sql` | **Não altera nada.** As faltas pendentes dos últimos 35 dias, pessoa a pessoa, com o previsto guardado (o débito que a falta vira se o líder confirmar) e o horário da escala de quem está nela. Desde 22/12/2026 a apuração põe em dia o previsto da falta pendente; antes, ficava o de quando foi levantada (Almir de Oliveira Machado com 530 e Ismael Garcia de Jesus com 480 no 14/12) |
| `conferir-horas-extras-por-dia.sql` | **Não altera nada.** As horas extras desde 24/11/2026, uma linha por dia × previsto gravado × estado, ao lado do previsto que o turno A–D tinha no dia (490 até 30/11, 480 de 01 a 13/12, 510 em 14/12, 504 depois). Mostra se algum dia foi contado com o horário de outra data. Lembrete: o previsto de novembro grava 480, porque os 10 minutos ficam fora dele (compensação) |
| `conferir-24-12-meio-periodo.sql` | **Não altera nada.** O 24/12/2026 (8h às 12h), uma linha por pessoa com nome, loja e rodízio: o código da escala no dia, quantas batidas e a primeira e a última, e o lançamento da apuração (tipo, minutos, previsto, estado). Quem não bateu vem primeiro. Pela regra de 21/12, quem não faz rodízio tem o dia inteiro previsto |
| `conferir-horas-extras-15-12.sql` | **Não altera nada.** As horas extras pendentes de 15/12/2026 (A–D) com as quatro batidas ao lado do horário do turno, e os minutos a mais separados em chegou antes, almoço menor que 1h36 e saiu depois |
| `diagnostico-alerta-sem-bater.sql` | **Não altera nada.** O "Você ainda não bateu o ponto" não chegou: o agendador está ligado, rodou hoje e falhou?, o que a função respondeu, e da pessoa (troque `elias%`) o turno, o nível, a entrada batida hoje e os aparelhos cadastrados para aviso |
| `promover-isaac-para-o-estoque.sql` | **ALTERA. Uma vez (16/12/2026).** Isaac André da Silva Rossoni sai do estágio (E3) para Auxiliar de Estoque, setor Estoque, turno B, desde 16/12. A ficha não deixava: com setor Estágio ela só oferece E1–E3. Pode rodar de novo sem efeito |
| `conferir-banco-de-horas.sql` | **Não altera nada.** Saldo do banco de horas de uma pessoa, com a mesma conta da tela: só o aprovado, débito negativo, dia incompleto zero; o pendente vem à parte. Uma linha por mês dos últimos 3 meses, o total deles e o saldo total do banco. Troque `l_via%` pelo começo do nome |
| `diagnostico-espelho-x-banco.sql` | **Não altera nada.** O topo do espelho e o banco de horas dão números diferentes no mesmo mês: o espelho soma o saldo das batidas, decidido ou não; o banco, só o aprovado. Lista cada dia do mês com as batidas, a apuração, o estado e quanto entrou no banco — o dia que diverge aparece como recusado, pendente ou SEM APURAÇÃO |
| `diagnostico-historia-do-dia.sql` | **Não altera nada.** A linha do tempo de um dia de ponto: batida original, batida corrigida e por quem, apuração criada (trabalhado e previsto) e decidida. Serve quando a decisão da fila não bate com as batidas de hoje — dia decidido não volta à fila, e a correção feita depois deixa a decisão com a conta antiga |
| `aviso-no-chat.sql` | **Rode uma vez.** Dá ao recado do chat o id da publicação, para o botão "Abrir publicação" levar à certa |
| `central-da-direcao.sql` | **Rode uma vez.** Dá à Central da Direção tipo, categoria, destinos e anexo, e põe o filtro de quem vê o quê no banco |
| `central-convite.sql` | **Uma vez (10/12/2026), antes de publicar o convite.** A publicação que pede resposta: botões escritos por quem publica (2 a 4, SIM/NÃO de partida), prazo final, e a lista de quem respondeu o quê em Excel. Cria `opcoes_resposta` e `prazo_resposta` em `avisos_rede`, a tabela `respostas_publicacao` (cada um lê a sua; quem publica na Central e o autor leem todas), `responder_publicacao()` (confere alcance, opção e prazo — a resposta troca até o prazo) e `entregar_convite()` (o recado no chat individual de cada um, de quem publicou). Depende de `central-da-direcao.sql` e `aviso-no-chat.sql`. Pode rodar de novo. Junto: colar de novo a Edge Function `lembrar-pendencias` (lembra na véspera do prazo quem não respondeu) |
| `resetar-senha-inicial.sql` | **Substituído por `senha-de-ativacao-aleatoria.sql`** — tem trava e para se rodado de novo (devolveria o reset ao "123456", que não ativa mais ninguém) |
| `fichas-por-nivel.sql` | **Uma vez (13/10/2026).** Cada um vê da ficha dos colegas só o que precisa. Nível 1 (todos): nome, foto, cargo, setor, loja, nível, ramal, presença, a quem responde. Nível 2 (a pessoa, quem responde por ela e o RH): matrícula, CNPJ, admissão, jornada e turno. Nível 3 (a pessoa e o RH): telefone, e-mail, observações, login. A trava é por coluna, no banco; o canal ao vivo deixa de transmitir a ficha (vai `colaboradores_versao`, só um número). Corrige também a lista dos cupons, que lia o login. Conferência: `le_telefone_direto` false, `le_nome_direto` true, `funcoes_da_ficha` 2, `ficha_no_canal_ao_vivo` false, `sinal_no_canal_ao_vivo` true |
| `diagnostico-colunas-colaboradores.sql` | Só leitura: as colunas reais de `colaboradores`, as regras e se está no canal ao vivo. Usado para desenhar `fichas-por-nivel.sql` |
| `leituras-so-das-minhas-conversas.sql` | **Uma vez (13/10/2026).** Quem leu cada mensagem passa a ser visto só por quem vê a mensagem (a mesma regra das mensagens). Antes qualquer logado via as leituras da rede inteira, e todo aparelho baixava a tabela toda. Conferência: `regra_aberta` false, `segue_a_mensagem` true |
| `funcoes-sem-acesso-anonimo.sql` | **Uma vez (13/10/2026).** Nenhuma função do banco fica ao alcance de quem não fez login (era o caso de 30, entre elas `nomes_em_lista`, que devolvia nomes de funcionários). Quem está logado não perde nada: a permissão é devolvida explicitamente. Funções criadas depois também não nascem abertas. Conferência: `anonimo_executa` 0, `nomes_em_lista_anonimo` false, `logado_bate_ponto` e `logado_le_alcada` true |
| `nivel-ate-o-meu.sql` | **Uma vez (15/10/2026), antes de o RH usar a tela Colaboradores.** O RH cria e altera cadastro, e o banco não olhava o nível gravado: quem cuida de pessoas podia criar uma conta nível 5 (TI). Agora só o TI dá qualquer nível; os demais, até o próprio. Conferência: as duas `true` |
| `volta-do-intervalo.sql` | **Uma vez (15/10/2026).** "Foi intervalo?": quem não tem intervalo (estágio) e saiu e voltou no mesmo dia — a hora extra autorizada com almoço — aparece para o líder em Pendências › Fora da jornada; um toque e `tratar_como_intervalo` corrige o dia em nome dele (a saída vira saída para almoço, a volta e a saída entram). Só com a volta 15 min ou mais depois da saída (CLT, art. 71, §1º): batida repetida não vira almoço. As originais não mudam. Conferência: as duas `true` |
| `ponto-desde.sql` | **Uma vez (15/10/2026), antes do reset de Pirassununga.** Cria o "Ponto vale desde" na ficha: antes dessa data não há falta, dia vazio, "não bateu" nem espelho a assinar (`inicioDoPontoDe`, tipos.ts). Só o RH, a Diretoria e o TI gravam; todos leem, como cargo e setor. Depois dele, **publicar de novo `apurar-ponto` e `lembrar-pendencias`**, que levam a regra embutida. Conferência: as três `true` |
| `diagnostico-reset-pirassununga.sql` | Só leitura: quem de Pirassununga responde ao Fabio ou à Dani, com batidas, pendências e saldo — a lista que decide quem entra no reset |
| `diagnostico-anexos-orfaos.sql` | Só leitura: quantos arquivos de conversa ficaram sem mensagem (apagadas antes de `exclusao-nas-conversas.sql`) e quanto ocupam |
| `exclusao-nas-conversas.sql` | **Uma vez (14/10/2026).** Duas lacunas da auditoria das exclusões: (1) quem apaga a própria foto ou arquivo na conversa passa a apagar também o arquivo do armazenamento — antes só o TI podia, e o arquivo ficava órfão ocupando o plano; (2) `excluir_conversa`: o TI exclui um canal ou grupo para todos (Administração › Canais & Grupos), nunca um canal oficial, e recebe só os caminhos dos arquivos, sem ler as mensagens. Conferência: `dono_apaga_o_arquivo` e `funcao_existe` true; `arquivos_com_dono` perto de `arquivos_de_conversa` |
| `preencher-so-rh-e-ti.sql` | **Uma vez (14/10/2026).** "Preencher dias vazios pelo turno" passa a ser só do RH e do TI (decisão do Elias): a regra ganha nome (`posso_preencher_pelo_turno`, par de `preenchePeloTurno` em tipos.ts) e a política `ponto_batida` deixa de aceitar o preenchimento do líder, do gerente e da Diretoria. Corrigir e lançar batida não muda. Conferência: as três `true` |
| `diagnostico-permissoes.sql` | Só leitura: as permissões de ferramenta gravadas em produção (painel ADM › Permissões). Ferramenta ausente vale pelo padrão do catálogo |
| `escrita-com-ia.sql` | **Uma vez (14/10/2026), antes de publicar `escrever-com-ia`.** A regra de quem publica na Central ganha nome (`posso_publicar_na_central`) e passa a valer para a publicação e para a IA de escrita; a contagem de usos (30 por pessoa por dia) fica numa tabela que ninguém do app lê. Ver "A IA de escrita da Central" abaixo. Conferência: as quatro `true` |
| `diagnostico-aparelhos.sql` | Só leitura: os aparelhos na lista de entrega do aviso, com quando cada um foi registrado e visto. O token muda a cada instalação: aparelho que não aparece com data depois da instalação não recebe aviso |
| `senha-de-ativacao-aleatoria.sql` | **Uma vez (13/10/2026).** Acaba com a senha padrão "123456": cada ficha ainda não ativada recebe uma senha sorteada de 8 caracteres, guardada em `senhas_de_ativacao` (só quem cuida de pessoas lê); quem já ativou não é tocado. Ficha nova e o botão "Gerar nova senha de primeiro acesso" também sorteiam. Os cupons saem em Painel ADM › Colaboradores › "Cupons de primeiro acesso". Conferência: `senha_padrao_aceita` false, `coluna_da_ficha_vazia` 0, `nao_ativadas_sem_senha` 0, `ativadas_com_senha_guardada` 0 |
| `apuracao-pode-zerar.sql` | **Rode uma vez.** Solta a trava que recusava apuração de ZERO minuto — sem ela, "Reapurar período" não consegue desfazer um débito errado, e a tela diz "0 dias mudaram" como se estivesse tudo certo. No fim ele **lista quem tem débito com cara de pausa cobrada**, sem alterar nada |
| `horario-pelo-turno.sql` | **Rode uma vez (29/09/2026).** Tira a carga própria que o Painel ADM gravava ao salvar a ficha, para o previsto e a tolerância saírem do turno; põe a Lyvia no turno de estágio da tarde (E3) |
| `pontos-incompletos.sql` | **Rode uma vez (01/10/2026).** "Pontos incompletos", o aviso de Espelhos de ponto e o cartão do RH passam a perguntar ao banco quais dias têm batida faltando — antes liam o cache do aparelho, que muda com a tela aberta. Sem ele, continuam lendo o cache |
| `grupos-de-todos-2.sql` | **Rode uma vez (03/10/2026), depois de `grupos-de-todos.sql`.** Só o que mudou: quem entra num grupo lê só do momento em que entrou; quem sai e volta não lê o intervalo em que esteve fora; quem é removido vê "Fulano removeu você"; admin desligado não segura o grupo. Conversa individual e canal oficial não mudam. A conferência sai `1 · 1 · 1 · 1` |
| `grupos-de-todos.sql` | **Rode uma vez (03/10/2026).** Qualquer pessoa cria grupo e vira administradora dele; o administrador adiciona, remove, edita e promove; qualquer um sai (fica com o histórico até a saída) e depois apaga o grupo da própria lista; os canais oficiais seguem com o TI. **Fecha uma porta:** a regra de `participantes` deixava qualquer pessoa logada se inscrever em qualquer conversa e ler tudo. Testado num Postgres de verdade (`gruposNoBanco.test.ts`). Sem ele, quem tenta criar grupo ouve "avise o TI" |
| `conferir-funcoes-de-nivel.sql` | **Só leitura (02/10/2026).** Mostra a definição no ar de `sou_admin()` e `cuido_de_pessoas()`, que estavam duplicadas no esquema com regras diferentes. O certo: `>= 5` e `>= 4 or ... 'RH'` |
| `assinatura-holerite.sql` | **Rode uma vez (02/10/2026), depois de `rh-holerite-advertencia.sql`.** A assinatura do holerite: cada pessoa desenha a assinatura uma vez (com o termo de adesão), e assina cada holerite com a senha, conferida no banco. O RH vê quem assinou e baixa os comprovantes carimbados. Holerite assinado não é mais substituído nem removido pelo sistema — só pelo SQL Editor. Sem ele, o botão Assinar responde "avise o TI". A conferência precisa sair `5 · 5 · 1 · true` (com o espelho e o responsável, abaixo): o `true` é a conferência de senha (pgcrypto) funcionando. É a FONTE da assinatura: holerite, espelho e responsável |
| `assinatura-espelho.sql` | **Delta (05/10/2026), depois de `assinatura-holerite.sql`.** O espelho de ponto assinado como o holerite: a mesma assinatura, a mesma senha; um por pessoa e mês fechado. A conferência da senha virou uma função só (`conferir_senha_de_quem_assina`), usada pelos dois. Sem ele, o Assinar do espelho responde "avise o TI". A conferência precisa sair `1 · 3 · true` |
| `assinatura-responsavel.sql` | **Delta (05/10/2026), depois de `assinatura-espelho.sql`.** A assinatura do responsável: o RH assina de uma vez, em RH → Assinaturas, os espelhos de ponto que os colaboradores já assinaram. Só o espelho: o holerite leva só a assinatura do funcionário. Só entra o que o colaborador assinou, e nunca o espelho de quem assina. O colaborador passa a ver a assinatura do RH no próprio espelho. Sem ele, o Assinar do RH responde "avise o TI". A conferência precisa sair `1 · 1 · true` |
| `compensacao-sabado.sql` | **Rode uma vez (01/10/2026).** O saldo de compensação do sábado (os 10 min diários do turno integral, que pagam a folga) passa de um mês ao outro: a apuração da madrugada fecha o mês anterior de cada pessoa nesta tabela, e o espelho mostra o que veio, o que juntou, a folga consumida e o que segue. Sem ele a madrugada segue sem gravar a compensação |
| `lembretes-1-simular.sql`, `lembretes-2-ver-simulacao.sql`, `lembretes-3-agendar.sql` | **Em ordem, uma vez (02/10/2026)**, depois de publicar `lembrar-pendencias` e de publicar de novo `enviar-aviso` — ver "Os lembretes das 9h" abaixo. O endereço em maiúsculas é trocado na entrega |
| `marcacao-original.sql` | **Uma vez (07/10/2026)** — etapa 1 da homologação: a marcação original (REP-P), que não se altera nem se apaga; NSR sem buracos; correção sem NSR; o RH grava só correção; e `registrar_marcacao`, a batida que nunca é recusada. Só acrescenta: o app de hoje segue funcionando. Conferência: as cinco colunas `true` e `contador_nsr` = `maior_nsr_dado`. Ver "A marcação original" abaixo |
| `registrador-por-estabelecimento.sql` | **Uma vez (07/10/2026), depois de `tratamento-da-marcacao.sql`** — homologação, etapa 2a: NSR por CNPJ; o código da marcação passa a ser o hash do AFD (encadeado por CNPJ); CPF e coletor na marcação; eventos do registrador (empregado, tipo 5; estabelecimento, tipo 2), intocáveis; a tabela `estabelecimentos`. Migra sem perder nada (medido sobre o esquema de produção). Conferência: as quatro primeiras colunas `true`, e o que falta no cadastro (estabelecimentos, ativos sem CNPJ, ativos sem CPF). **Depois dele, `marcacao-original.sql`, `tratamento-da-marcacao.sql`, `cpf-e-comprovante.sql` e `ponto-pelo-servidor.sql` param sozinhos se rodados de novo** |
| `identificacao-do-rep.sql` | **Uma vez (07/10/2026)** — a tabela da identificação do próprio sistema (INPI, desenvolvedor, programa), que o AFD e o AEJ pedem. Só o RH lê; só o administrador grava. O preenchimento com o documento do desenvolvedor vai em `entregar/identificacao-do-rep.preenchido.sql`, **fora do git** (CPF). Rode de novo quando sair o INPI |
| `batida-repetida-em-2-minutos.sql` | **Uma vez (08/10/2026), depois de `registrador-por-estabelecimento.sql`** — a marcação que chega menos de 2 minutos depois da anterior da mesma pessoa, no mesmo dia, fica registrada (original, NSR, comprovante) mas entra "repetida", fora da jornada, para o RH tratar: não avança a jornada. Caso do Yan, saída para almoço às 08:23. Conferência: `funcoes_de_batida` 1, `janela_de_2_minutos` true |
| `batida-repetida-so-a-que-entrou.sql` | **Uma vez (26/11/2026), depois do anterior.** A janela de 2 minutos passa a contar só a marcação anterior que ENTROU na jornada. Contando qualquer uma, a tentativa errada do Renan (pediu "entrada" de novo) travou a saída para almoço certa, 37 s depois, e cada nova tentativa reabria os 2 minutos. O Yan continua barrado. Conferência: 1, true, `so_conta_a_que_entrou` true |
| `comprovante-inpi.sql` | **Uma vez (08/10/2026), depois de `identificacao-do-rep.sql`** — homologação, etapa 2d: `inpi_do_rep()` devolve só o número do INPI a qualquer sessão, para o comprovante da batida (art. 79, VII). Conferência: `funcao_criada`, `logado_chama` e `anonimo_nao_chama` true; `inpi` vazio até o registro sair |
| `arquivo-fonte-de-dados.sql` | **Uma vez (07/10/2026), depois de `identificacao-do-rep.sql`** — homologação, etapa 2c: o gerador do AFD (`gerar_afd`) no leiaute "004", por CNPJ e período, com CRC-16/KERMIT. Só quem cuida de pessoas gera. O RH baixa em Gerenciar › Banco de horas, cartão "Arquivo Fonte de Dados". Conferência: `crc_do_exemplo_oficial` true, `gerador` true. **De novo em 30/12/2026, depois de `servico-do-rep.sql`**: o AFD passa a trazer o registro tipo "6" (queda e volta do serviço) e a contá-lo no trailer |
| `servico-do-rep.sql` | **Uma vez (30/12/2026), ANTES de rodar de novo `arquivo-fonte-de-dados.sql`** — Anexo IX, item 6.4: os eventos "08" (indisponibilidade) e "07" (disponibilidade) do serviço do REP-P. Um vigia no cron (`vigiar-servico-rep`, a cada minuto) anota o sinal de vida; se o anterior tem mais de 5 minutos e não houve marcação on-line no meio, o banco esteve fora do ar, e ao voltar grava em cada estabelecimento o "08" (hora do último sinal) e o "07" (hora da volta), cada um com o seu NSR. Um segundo agendamento (`limpar-historico-do-vigia`, 06:20 UTC) apaga o histórico de execução do vigia com mais de 2 dias. **Não desligue o vigia sem motivo**: religado depois de 5 minutos, o intervalo vira queda no AFD. Pode rodar de novo. Conferência: `check_do_tipo` com 2, 5 e 6, `coluna_evento` true, `fechada_a_quem_loga` true, `agendamentos_ativos` 2 |
| `estabelecimentos-malachias.sql` | **Uma vez (07/10/2026), depois de `registrador-por-estabelecimento.sql`** — os 2 CNPJs que registram funcionários (05.041.606/0001-99 e 28.251.342/0001-01), com razão social e endereço da Receita. A partir daí, o CNPJ da ficha é escolha entre eles. Conferência: cada um com 1 evento tipo 2, e quantas fichas ativas estão em "nenhum dos dois" — essas se corrigem pela edição manual do cadastro |
| `estabelecimento-malachias-pavan.sql` | **Uma vez (29/12/2026)** — o terceiro CNPJ, 59.527.572/0001-76 (MALACHIAS & PAVAN AUTOPECAS LTDA, Pirassununga), com razão social e endereço da Receita. Havia ficha nele batendo ponto desde 08/10 sem o estabelecimento cadastrado (AFD e comprovante sem empregador). Vira evento tipo 2 e passa a aparecer na escolha da ficha. Rodar de novo não duplica. Conferência: os três com 1 evento tipo 2, e as fichas ativas em cada um |
| `conferir-cnpjs.sql` | Só leitura — quais CNPJs existem nas fichas, quantas pessoas e em quais lojas, sem dado pessoal. É de onde saem os estabelecimentos |
| `tratamento-da-marcacao.sql` | **Uma vez (07/10/2026), depois de `marcacao-original.sql`** — a fila "Fora da jornada" em Pendências do ponto: incluir a marcação na jornada (vira correção com a hora da original) ou desconsiderar, com justificativa. A decisão não se altera nem se apaga. Conferência: as quatro colunas `true` e quantas esperam decisão |
| `medir-cotador.sql` | Só leitura, quando quiser (cotador). Quanto cada tabela do cotador pesa, quanto entrou nos últimos 7 dias e a projeção para 12 meses; os recados no chat; a estação e a versão da extensão. Compare com os limites de [LIMITES-SUPABASE.md](LIMITES-SUPABASE.md) |
| `conferir-estacao-cotacao.sql` | **Consulta, quando a estação de cotação cair (22/12/2026).** Só lê. A estação guarda só o último sinal; a fila guarda o resto. Uma linha por dia dos últimos 14: pedidos, quantos foram pegos em 1 min, quantos esperaram mais de 3 (a régua de `estacao_online`), a que horas esperaram e os erros que voltaram |
| `conferir-dias-de-contrato-anterior.sql` | **Consulta do contrato com data (23/12/2026).** Só lê. Tudo o que foi gravado desde 22/12 nos dias em que valia um contrato anterior: batida lançada ("Completar dia") e lançamento de jornada criado ou decidido. Nome completo, loja e o contrato do dia em toda linha. Nasceu da cópia das fichas sem os contratos no navegador, que pedia para completar com 4 batidas os dias de estágio |
| `lembretes-encomendas.sql` | **Rodado na produção em 27/10/2026** (cotador). Depois de `cotador-encomendas.sql` e de publicar de novo `lembrar-pendencias`: simula e liga, de hora em hora no horário das lojas, os lembretes das encomendas (Recebi esquecido, peça não entregue, o Gerente da loja, o resumo de Compras às 9h). Em duas vezes, como diz o arquivo. O endereço em maiúsculas é trocado na entrega |
| `alerta-sem-bater-1-simular.sql`, `alerta-sem-bater-2-agendar.sql` | **Em ordem, uma vez (07/10/2026)**, depois de publicar de novo `lembrar-pendencias` e `enviar-aviso` — ver "Não bateu o ponto" abaixo. O endereço em maiúsculas é trocado na entrega |
| `apuracao-1-preparar.sql`, `apuracao-2-ver-simulacao.sql`, `apuracao-3-agendar.sql` | **Em ordem, uma vez (01/10/2026)**, depois de publicar a função `apurar-ponto` — ver "A apuração da madrugada" abaixo. Os valores em maiúsculas são trocados na entrega |
| `dias-com-batida.sql` | **Rode uma vez (01/10/2026).** O espelho incompleto passa a contar também os dias de trabalho sem batida nenhuma, perguntando ao banco em que dias cada pessoa bateu (uma linha por pessoa). Sem ele, a conta alarga o cache do aparelho para o período |
| `ponto-pelo-servidor.sql` | **Rode uma vez (01/10/2026), DEPOIS de a versão nova estar no ar e fora do horário de entrada e saída.** A batida passa a ser carimbada pelo servidor (dia e hora do banco, em Brasília) e o código do cartaz é conferido lá; o aparelho não grava mais batida própria direto na tabela, e só quem cuida do cartaz lê os códigos. Quem estiver com o sistema antigo aberto precisa recarregar. **Não rode de novo `corrigir-ponto-pelo-lider.sql` nem `ponto-do-lider-completo.sql`**: eles recriam a política antiga e reabrem a batida direta |
| `limpar-dias-sem-fechar.sql` | **Rode uma vez (01/10/2026).** Apaga os pedidos PENDENTES de "dia sem fechar" de dias que têm batida — eles viraram "Pontos incompletos" (Equipe e ponto). As faltas ficam. Só dados, sem estrutura |
| `falta-na-fila.sql` | **Rode uma vez (30/09/2026).** O banco passa a aceitar o lançamento de "dia sem fechar" e de FALTA (dia útil sem batida, a partir de 01/10/2026), que vão para Aprovar jornadas. Sem ele a fila recusa esses dias em silêncio |
| `ciencia-da-advertencia.sql` | **Rode uma vez (30/09/2026).** Quem recebeu a advertência só consegue dar ciência nela, uma vez; motivo, tipo e data deixam de ser editáveis pela própria pessoa. Rode depois de `rh-holerite-advertencia.sql` |
| `turno-escolhido-uma-vez.sql` | **Rode uma vez (30/09/2026).** A pessoa confirma o próprio horário na primeira batida, uma vez só; depois só RH e TI mudam. Tira da própria pessoa o poder de mudar turno, cargas e cargo da ficha. Sem ele, a escolha falha e a batida segue com o Turno A |
| `lideres-publicam.sql` | **Rode uma vez.** O banco passa a aceitar publicação na Central do líder de setor para cima, como a tela já mostrava. Sem ele, o líder monta a publicação e é recusado no fim |
| `resetar-acesso.sql` | Pessoa não entra e não lembra a senha, e o botão não está à mão |
| `liberar-acesso.sql` | Contas de autenticação órfãs (sem ficha do outro lado) |
| `conserto-login.sql` | Só se o cadastro duplicado voltar. Já aplicado |
| `conferir-exclusao.sql` | Conversa excluída que volta sozinha |
| `medir-chat.sql` | Chat lento: mede o custo de uma sincronização |
| `testar-cadastro.sql` | Cadastro recusado sem motivo claro |
| `diagnostico-batida-que-nao-entrou.sql` | **Não altera nada.** "Tentei bater e não marcou": separa sistema de aparelho. Linha do tempo de hoje da pessoa — tentativas que chegaram ao servidor (toda batida com QR válido vira marcação original), erros da tela dela, se os colegas da loja bateram e quando o QR da loja foi trocado. Troque `renan%` pelo começo do nome |
| `diagnostico-aviso-de-outra-pessoa.sql` | **Não altera nada.** "Chegou aviso do ponto de outra pessoa": mostra a cadeia acima da pessoa no organograma, se a conta que recebeu cuida de pessoas (nível 4+ ou RH — quem recebe o pedido de quem não tem ninguém acima), em nome de quem está cada aparelho (o mesmo celular com duas contas passa o token para a última que entrou) e os pedidos dos últimos 3 dias. Troque `fernanda%` e `elias%` pelos nomes |
| `diagnostico-sabados-do-isaac.sql` | **Não altera nada.** "A falta do sábado não descontou": para cada sábado da pessoa desde 01/10, mostra o que o banco guarda do dia (tipo, minutos, estado), quem decidiu, quando e com que observação, e a linha da auditoria. Falta com saldo zero = dia abonado na fila ("Abonar dia" grava hora_extra de 0 min com o nome de quem abonou). Troque `isaac%` pelo nome |
| `corrigir-sabados-do-isaac.sql` | **Altera o banco de horas do Isaac.** Os sábados 14/11 e 21/11, abonados por engano na fila por Leigislaine Alves Barbosa, viram falta confirmada (débito de 4h cada), a pedido dela. Mexe só no dia que ainda está abonado: rodar de novo não muda nada. Termina com a conferência das duas linhas |
| `feriado-pirassununga-meio-expediente-08-12.sql` | **Altera o calendário.** 08/12/2026 em Pirassununga vira meio expediente (4h previstas, loja até as 12h, para todos): a batida das 12h passa a ser a saída e o dia fecha em zero; quem não vem conta falta de 4h. Sem isto, o dia era fechado e as 4h trabalhadas ficavam em zero. Termina com a conferência do feriado |
| `feriado-pirassununga-08-12-vira-hora-extra.sql` | **Altera o calendário, batidas e decisões do dia. Rodar DEPOIS que todos de Pirassununga bateram a saída de 08/12.** O dia volta a prever 0h: as horas trabalhadas no feriado viram hora extra na fila do líder, e quem não veio não tem falta. Quem bateu as 12h em "saída para almoço" (só entrada + essa batida) tem a batida trocada para saída, como correção. Apaga o que a apuração gravou para 08/12 em Pirassununga (rodou depois da apuração das 3h de 09/12, que criou faltas e decidiu o dia contra as 4h): a apuração seguinte refaz. Conferência: o feriado com 0 min e, por pessoa, as batidas (têm de terminar em "saida") e "(nada)" na decisão |
| `diagnostico-feriado-pirassununga-08-12.sql` | **Não altera nada.** Como ficou o feriado de 08/12 em Pirassununga depois da apuração das 3h: os minutos previstos do feriado e, para cada pessoa ativa da loja, as batidas do dia e o que a apuração gravou (hora extra, falta na fila ou nada) |
| `conferir-carlos-daniel-08-12.sql` | **Não altera nada.** Carlos Daniel Oliveira Santos em 08/12/2026: a loja da ficha (trocada para Porto Ferreira), as batidas do dia com a loja de cada uma e o que a apuração gravou. Se a troca veio depois da apuração das 09:25 de 09/12, aparece hora extra de feriado que precisa sair |
| `saldo-do-sistema-antigo-11-12.sql` | **Altera o banco de horas.** O saldo que 7 colaboradores tinham no sistema antigo entra como hora extra aprovada em 31/08/2026 (antes do ponto no CONECTA), com a observação "Saldo trazido do sistema antigo". Id fixo `saldo-antigo-<id>`: rodar de novo não duplica. Nome que acha nenhuma ou mais de uma pessoa ativa não grava. **No reset do ponto, preservar os ids `saldo-antigo-%`** — são o saldo de partida, não teste. Conferência: "achou" 1 e "lancado" = "pedido_min" em todas |
| `feriado-em-dobro-aprovados-08-12.sql` | **Altera o banco de horas.** As horas extras de 08/12/2026 em Pirassununga que os líderes aprovaram ANTES da regra do feriado em dobro (b20b922) ficaram simples: dobra só essas (valor aprovado = trabalhado − previsto), com a observação dizendo por quê — a Leigislaine Alves Barbosa inclusive (dia inteiro, terminou em home office; confirmado pelo Elias). Rodar de novo não muda nada. Conferência: "em_dobro" true em todas |
| `apagar-recado-para-si-mesmo.sql` | **Uma vez (03/12/2026).** Apaga o recado "Ainda não vi o seu ponto" que alguém mandou para si mesmo e que, pelo defeito corrigido no 55e1cd7, caiu na conversa com outra pessoa (a Fernanda, 11/11 e 03/12, na conversa com o Elias Camila). Só o recado cujo primeiro nome é o de quem mandou. Conferência: 0 |
| `conferir-batida-pelo-servidor.sql` | Só leitura. Diz, para as batidas das últimas horas, se cada uma passou por `bater_ponto` (hora do servidor) ou veio pronta do aparelho |
| `diagnostico-*.sql`, `verificar-*.sql` | Investigações pontuais, já resolvidas. Servem de modelo |
| `corrigir-turno-maria-clara.sql` | Já aplicado (01/10/2026). Modelo para corrigir o turno de alguém pelo SQL Editor: o gatilho aceita a troca e grava a confirmação |
| `acessos.sql` | **Não rode.** Está vazio de propósito — leia o cabeçalho dele |

### Como entregar um SQL para o Elias

```powershell
Get-Content -Path "supabase\arquivo.sql" -Encoding utf8 -Raw | Set-Clipboard
```

O `-Encoding utf8` não é opcional: os arquivos têm acento. Confira depois
com `Get-Clipboard -Raw` e diga quantos caracteres foram, para ele saber que
veio inteiro.

Todo script termina com um `select` de conferência. **"Success" no editor
não prova nada** — um arquivo antigo também termina com sucesso. Foi assim
que passamos horas num problema de RLS que já estava resolvido no arquivo
certo e não no rodado.

---

## "Login ou senha incorretos"

A mensagem da tela diz qual é o caso. Em ordem de frequência:

### "Este login já tem acesso ativado, e a senha digitada não é a dele"

A pessoa ativou o acesso algum dia e esqueceu a senha. A senha de primeiro
acesso não vale mais.

**Solução, pelo sistema:** Painel Administrativo → Colaboradores → editar a
pessoa → **Senha Inicial → "Gerar nova senha de primeiro acesso"**. Pede
confirmação, devolve a pessoa ao primeiro acesso e mostra a senha nova,
sorteada, para entregar (ela também sai nos cupons de primeiro acesso).

Depende de `supabase/senha-de-ativacao-aleatoria.sql` ter sido rodado uma
vez. O botão não aparece em cadastro novo nem sobre a sua própria ficha, e o
banco recusa resetar alguém de nível acima do seu.

**Solução, pelo SQL:** `supabase/resetar-acesso.sql`. Troque o login na linha
marcada:

```sql
login_alvo  text := 'Dani';
```

Apaga a conta de autenticação e **deixa a ficha intacta** — nível, loja,
CNPJ, organograma, banco de horas. A pessoa volta ao primeiro acesso com uma
senha nova, sorteada.

A conferência no fim mostra `pronto_para_entrar = true` e a senha a entregar.

### "Login não cadastrado na rede"

Não existe ficha com esse login. Confira a grafia no Quadro de Equipe — o
login é comparado sem caixa e sem espaço, mas `fabio` e `fabio.tavares` são
pessoas diferentes.

### A pessoa tenta e nada acontece

Conta de autenticação **órfã**: existe na autenticação e não tem ficha
ligada. Rode `supabase/liberar-acesso.sql`, que lista e remove as órfãs sem
tocar em quem tem ficha.

---

## Erros do banco e o que significam

### `Could not find the 'X' column of 'Y' in the schema cache`

A coluna existe; quem não sabe dela é o **PostgREST**, que guarda o desenho
das tabelas em memória. Criar coluna não avisa ele.

```sql
notify pgrst, 'reload schema';
```

Já está no fim do `esquema.sql`. Todo script que mexe em estrutura deve
terminar assim.

### `a nova linha viola a política de segurança em nível de linha`

Quase sempre **upsert numa tabela que só tem política de UPDATE**. O
`upsert` vira `insert ... on conflict`, e um INSERT exige política de
INSERT mesmo quando a linha já existe e o conflito só ia atualizar.

Troque por `.update(...).eq(...)`. Detalhe e o outro sabor desse erro em
[.claude/skills/supabase-rls-e-postgrest](../.claude/skills/supabase-rls-e-postgrest/SKILL.md).

Há teste que lê o esquema e o código e reprova upsert em tabela sem política
de INSERT.

---

## Carga de colaboradores por planilha

Painel ADM → **Subir Planilha Excel**. O modelo sai do próprio painel.

- Marque **"Atualizar funcionários se login já existir"** para corrigir
  fichas já carregadas sem duplicar ninguém.
- **Setor desconhecido é erro e para a linha**, de propósito: antes virava
  "Balcão" em silêncio, e o setor decide quem aprova a jornada da pessoa.
- Nível desconhecido entra como Colaborador **com aviso** — nunca escala.
- O login vira endereço de autenticação: sem acento, sem espaço.

---

## Publicação

Push em `main` → a Vercel publica sozinha. Espere ~1 minuto e recarregue com
**Ctrl+F5** (o navegador segura o pacote antigo).

Variáveis de ambiente: Settings → Environment Variables. **A Preview não tem
as variáveis** — só a produção.

---

## Conferências rápidas

```sql
-- Quantas fichas e quantos acessos ativados
select count(*) as fichas,
       count(*) filter (where auth_user_id is not null) as ativados
from public.colaboradores;

-- Quem ainda não ativou o acesso, e com qual senha entra (a mesma lista dos
-- cupons; só quem cuida de pessoas a vê pelo app)
select c.nome, c.login, c.nivel, c.loja, s.senha
from public.colaboradores c
left join public.senhas_de_ativacao s on s.colaborador_id = c.id
where c.auth_user_id is null and c.ativo
order by c.nivel desc, c.nome;

-- O gatilho de primeiro acesso está na versão certa?
select exists (
  select 1 from pg_proc
   where proname = 'criar_colaborador_do_usuario'
     and prosrc ilike '%Login nao cadastrado na rede%'
) as gatilho_correto;
```

---

## Aviso com o aplicativo fechado (Android)

O caminho tem três peças, e as três precisam estar de pé — faltando
qualquer uma, o aviso simplesmente não chega, sem erro em lugar nenhum:

| Peça | Onde | Feito uma vez |
|---|---|---|
| Tabela dos aparelhos | `aparelhos-para-push.sql` e `aparelho-troca-de-dono.sql` | SQL Editor |
| O APK (Capacitor) | pasta `android/`, pacote `br.com.malachiasautopecas.conecta` | Android Studio |
| A função que envia | `supabase/functions/enviar-aviso/index.ts` | painel do Supabase |

### Publicar a função (sem instalar nada)

1. **Chave do Firebase.** Firebase → ⚙ Configurações do projeto → *Contas
   de serviço* → *Gerar nova chave privada*. Baixa um `.json`.
2. **Guardar no Supabase.** Edge Functions → *Secrets* → nome
   `FCM_CONTA_SERVICO`, valor = o conteúdo **inteiro** do `.json`.
3. **Criar a função.** Edge Functions → *Deploy a new function* → *Via
   Editor*, nome **`enviar-aviso`** (exatamente esse), colar o
   `index.ts` inteiro, publicar.
4. **Desligar "Verify JWT"** nos detalhes da função. A resposta rápida
   da notificação chega sem sessão (o app está fechado) e se identifica
   pelo vale assinado; com a verificação ligada, o Supabase a recusa
   antes. A função confere a identidade dos dois caminhos por conta
   própria.

Mudou o `index.ts`? Cole de novo em *enviar-aviso → Code* e publique:
o repositório não chega à função sozinho, como chega à Vercel.

### A apuração da madrugada (`apurar-ponto`)

Toda madrugada, às 03:00 de Brasília, o servidor apura os últimos 35
dias da rede com as mesmas regras do aplicativo (`apuracaoDoDia.ts`):
cria a falta do dia sem batida, reapura o dia que se resolveu e
transforma em pedido o dia fechado que nunca chegou à fila. Antes isso
só acontecia quando alguém abria a fila no aparelho.

| Peça | Onde |
|---|---|
| A fonte | `src/servidor/funcaoApurarPonto.ts` (+ `apurarPonto.ts`, testado) |
| O arquivo colado no Supabase | `supabase/functions/apurar-ponto/index.ts` — **gerado**, não edite |
| Gerar de novo | `bun scripts/gerar-funcao-apurar.ts` (há teste cobrando que esteja em dia) |

1. **Gerar e colar.** Edge Functions → *Deploy a new function* → *Via
   Editor*, nome **`apurar-ponto`**, colar o `index.ts` gerado, publicar.
   **Desligar "Verify JWT"**: quem chama é o agendador do banco, que se
   identifica pelo segredo, e não por sessão.
2. **Segredo.** Edge Functions → *Secrets* → `APURAR_SEGREDO` = um valor
   aleatório. O mesmo valor vai no passo seguinte.
3. **`apuracao-1-preparar.sql`** — liga `pg_cron`/`pg_net`, guarda o
   segredo no cofre e chama a função em **simulação** (não grava).
4. **`apuracao-2-ver-simulacao.sql`** — ~20 s depois: o que ela gravaria.
5. **`apuracao-3-agendar.sql`** — conferida a simulação, liga a madrugada.

Nos SQLs do repositório o segredo e o endereço são marcadores
(`COLE_O_SEGREDO`, `URL_DO_PROJETO`); os valores entram só na cópia
entregue. Mudou alguma regra do ponto? Gere de novo e cole: o
repositório não chega à função sozinho.

### Os lembretes das 9h (`lembrar-pendencias`)

Todo dia às 09:00 de Brasília o servidor lembra, até resolver (pedido do
Elias, 02/10/2026): o **holerite não assinado**, o **documento do RH sem
ciência** e a **publicação que pede confirmação** (das últimas duas
semanas). Um aviso por assunto por pessoa; o primeiro só 20 horas depois
do documento. Quem a publicação alcança é `publicoAlvo` (`mural.ts`),
embutido na função.

| Peça | Onde |
|---|---|
| A regra | `src/servidor/lembretes.ts` (testado) |
| A fonte da função | `src/servidor/funcaoLembrarPendencias.ts` |
| O arquivo colado no Supabase | `supabase/functions/lembrar-pendencias/index.ts` — **gerado**, não edite |
| Gerar de novo | `bun scripts/gerar-funcao-apurar.ts` (gera as duas funções) |

A função não fala com o Firebase: ela decide e entrega pela
`enviar-aviso` (caminho "entrega agendada"), com o mesmo segredo da
madrugada (`APURAR_SEGREDO`), que já está nos Secrets e no cofre.

1. **Publicar de novo a `enviar-aviso`** (ela ganhou a entrega agendada
   e o aviso de documento do RH).
2. **Publicar `lembrar-pendencias`**: Deploy via Editor, colar o
   `index.ts` gerado, **"Verify JWT" desligado**.
3. **`lembretes-1-simular.sql`** e, ~10 s depois,
   **`lembretes-2-ver-simulacao.sql`**: quem seria lembrado de quê.
4. **`lembretes-3-agendar.sql`** — conferida a simulação, liga as 9h.

Desde 07/10/2026 as 9h lembram também o **espelho de ponto** do mês
fechado ainda não assinado — do dia 1 em diante, pela mesma regra do Meu
RH (`mesesDoEspelho.ts`), só para quem bate ponto.

### "Não bateu o ponto" (`lembrar-pendencias?semBater=1`)

Passados os 5 minutos da CLT do horário previsto, a pessoa recebe "Você
ainda não bateu o ponto" — nas quatro marcações, uma de cada vez (a
próxima que o aplicativo espera). Só ela: quem responde por ela segue
vendo em Pendências › Sem bater hoje. Folga, atestado, férias, feriado
e o sábado de quem não trabalha no sábado não cobram nada — as regras
são as da madrugada (`apuracaoDoDia`).

| Peça | Onde |
|---|---|
| A regra | `src/servidor/semBater.ts` (testado) |
| Onde roda | a mesma `lembrar-pendencias`, com `?semBater=1` |
| O agendamento | `alertar-sem-bater`: de 5 em 5 min, 06:00–19:55 de Brasília, seg a sáb |

Não guarda "já avisado": cada marcação tem uma janela de 5 minutos, e
só a chamada que cai nela avisa. Mudou o intervalo do agendamento? Mude
`JANELA_DO_ALERTA_MIN` junto.

1. **Publicar de novo a `lembrar-pendencias`** (o `index.ts` gerado).
2. **`alerta-sem-bater-1-simular.sql`** e, ~10 s depois,
   **`alerta-sem-bater-2-agendar.sql`**: mostra a resposta da simulação
   e liga o agendamento.

### As parcelas de cartão do RSYS (`receber-parcelas-cartao`, 11/12/2026)

O Painel de compras lê o RSYS na rede interna e manda as parcelas de
cartão para cá, de 5 em 5 minutos (Conferência de cartões, etapa 2). O
CONECTA não acessa o RSYS: só recebe. **Não ligar antes da revisão de
segurança e do ok da dupla** (especificação, seção 11): é dado financeiro
saindo da rede interna.

| Peça | Onde |
|---|---|
| A fonte | `src/servidor/funcaoReceberParcelasCartao.ts` (+ `parcelasDoRsys.ts`, que confere cada parcela) |
| O arquivo colado no Supabase | `supabase/functions/receber-parcelas-cartao/index.ts` — **gerado**, não edite |
| O banco | `cartoes-parcelas.sql`: a tabela, a leitura pela lista de responsáveis e `cartoes_receber_parcelas` (só a chave de serviço chama) |

O contrato: `POST` com `x-chave: <CARTOES_API_CHAVE>` e
`{ "parcelas": [...até 500], "removidas": ["id", ...] }`; responde
`{ "gravadas", "removidas", "recusadas": [{ id, motivo }] }`. Grava ou
atualiza pelo `id` (o mesmo lote duas vezes não duplica); o lote vai ao
banco inteiro ou nada; a parcela torta volta em `recusadas` sem derrubar
as outras; o que vier a mais no envio (dado de cliente) é descartado.

1. **`cartoes-parcelas.sql`** (depois de `cartoes-responsaveis.sql`).
2. **Segredo.** Edge Functions → *Secrets* → `CARTOES_API_CHAVE` = um
   valor aleatório longo. O mesmo valor vai no `.env.local` do Painel, e
   em nenhum outro lugar. Sem ele configurado, a função recusa todos (401).
3. **Publicar.** *Deploy a new function* → *Via Editor*, nome
   **`receber-parcelas-cartao`**, colar o `index.ts` gerado. **Desligar
   "Verify JWT"**: quem chama é o Painel, pela chave, não por sessão.
4. **Primeiro envio**: o Painel manda tudo desde 01/11 e confere
   `gravadas` = parcelas lidas. Depois, só o que mudou: mandar tudo a
   cada 5 minutos seriam ~57 chamadas por vez, e as chamadas de função
   contam no plano.

### A escala importada (5x2 e rodízio de sábado, 21/12/2026)

Desde 14/12/2026 o horário e o previsto de quem está na escala da Dani saem
dela: o dia de 9h na semana com sábado, o sábado de 8h às 12h, a folga do
rodízio, 24 e 31/12. Quem faz rodízio tem o que faltar para a semana
ABONADO; quem não faz (e a 5x2) leva a diferença ao banco. Feriado de loja
fechada vence a escala. Fora da escala vale a ficha, como sempre.

**24 e 31/12 (regra da planilha, confirmada em 29/12/2026):** a loja abre
de 8h às 12h, mas o dia vale **8h24** para quem não faz rodízio: quem
trabalha fica devendo 4h24 e quem folga fica devendo 8h24 ("trabalha 24 ou
31 e folga no outro: −12h48 no banco", aba Horas). Quem está fora da escala
(estagiários) tem o dia normal dele. Quem faz rodízio tem 4h previstas e o
resto da semana **abonado**, por acordo interno. Não é feriado: a hora extra
conta simples. Em 28/12 o dia chegou a valer 4h para todos (commit f72f801);
estava errado e foi desfeito em 29/12 — ver `reabrir-24-12-dia-inteiro.sql`.

**Quem não faz rodízio tem padrão** (a 5x2 inteira e quem não faz rodízio em
Pirassununga): no dia que a planilha não traz, de segunda a sexta trabalha no
horário da escala, sábado folga. As lojas da 5x2 não abrem no sábado, então
**não há planilha mensal da 5x2**. Ela só é precisa para exceção (24 e 31/12
de 8h às 12h, uma folga avulsa), e o dia importado vence o padrão. Férias e
atestado continuam vindo do sistema, antes da escala.

| Peça | Onde |
|---|---|
| A regra | `src/servicos/escala.ts` (o dia e o abono), `escalaVigente.ts` (o que `turnoDe` e a apuração consultam) |
| O banco | `escala-importada.sql` |
| O importador | `scripts/importar-escala.ts` |

**Importar (todo mês, a planilha do rodízio — Pirassununga e Porto Ferreira):**

1. As planilhas e a ligação (`ligacao.json`: quem da planilha é qual
   colaborador, com o horário e o rodízio trocados quando o Elias decidiu)
   ficam numa pasta FORA do repositório — têm nome de gente.
2. `bun scripts/importar-escala.ts <pasta> <pasta>/ligacao.json <saida.sql> <ano do 1º mês>`
   gera o SQL; ele troca, numa transação, a escala das pessoas da ligação no
   período da planilha, e termina com a conferência.
3. Rodar o SQL no editor do Supabase.

**Ligar pela primeira vez:** `escala-importada.sql`; o SQL da importação;
colar de novo `apurar-ponto` e `lembrar-pendencias`; publicar o aplicativo;
reabrir e reapurar desde 14/12, em seguida, como na meia hora a mais.

### As encomendas pelo sistema das notas (`enviar-encomendas-notas`, 18/12 e 23/12/2026)

A conversa nos dois sentidos, numa Edge Function só (`enviar-encomendas-notas`),
chamada pelo agendamento de minuto em minuto. **Desde 23/12/2026 o CONECTA
busca** o que aconteceu lá (decisão do Elias): o sistema das notas não tem
agendamento, então guarda cada evento numa fila, e o CONECTA vem buscar. Com
isso o CONECTA **não tem rota pública** — a `receber-situacao-encomendas`, que
recebia, saiu sem nunca ter sido publicada. **Ligada em 23/12/2026, às 16:24**
(data de corte), com o OK do Elias em cada passo: o Lovable recebeu o texto
(rotas `https://compras-estoque.lovable.app/api/public/conecta/encomendas` e
`.../eventos`; `CONECTA_USUARIO_ID` = a Juliana Zanon, de Compras), os três
SQL rodaram, os Secrets foram criados e as três funções publicadas.

| Peça | Onde |
|---|---|
| A fonte | `src/servidor/funcaoEnviarEncomendasNotas.ts` (+ `recadosNoCelular.ts`, `chaveDeFora.ts`) |
| O arquivo colado no Supabase | `supabase/functions/enviar-encomendas-notas/index.ts` — **gerado**, não edite |
| O banco do CONECTA | `encomendas-sistema-notas.sql`, `encomendas-envio-notas.sql`; o agendamento, `encomendas-envio-agendar.sql` |
| O lado do Lovable | `integracoes/sistema-das-notas/`: `conecta-encomendas.sql` e `rota-do-app/`. O texto para colar lá, `COLAR-NO-LOVABLE.txt`, é **montado** deles (`bun scripts/montar-texto-lovable.ts`) |
| A prova de que os dois casam | `src/servicos/conversaComSistemaDasNotas.test.ts`: os dois bancos de verdade, trocando as mensagens |

**A ida (o envio).** `POST <NOTAS_RECEBER_URL>` (…`/api/public/conecta/encomendas`)
com `x-chave: <NOTAS_ENVIO_CHAVE>` e `{ "encomendas": [{ conecta_id, codigo,
descricao, marca, fornecedor_codigo, fornecedor_nome, fornecedor_sigla,
quantidade, custo, loja, vendedor_nome, observacao, situacao, pedido_em,
prazo_texto, previsao_chegada }], "canceladas": [{ conecta_id, destino }] }`,
até 200 por vez. **O custo e a observação vão** desde 23/12/2026 (Elias: a encomenda tem
de chegar preenchida como a digitada lá, que tem "Valor de custo" e o nome do
cliente na observação); nenhum dos dois vai para o chat. Lá responde `{ recebidas, atualizadas, canceladas,
recusadas: [{ conecta_id, motivo }] }`, e reenviar não duplica (pelo
`conecta_id`). O que falhou espera 1 minuto por tentativa, até 30, e vai de novo.

Lá, a encomenda entra preenchida como as digitadas: data, **código cotado**,
descrição, fornecedor curto e em maiúsculas ("CHG", a sigla do B2B; fora do
B2B, o nome), quantidade, valor de custo, o **vendedor da lista de lá** (a do
campo "Vendedor": na mesma loja, o primeiro nome de lá é o primeiro do nome
completo e as outras palavras de lá aparecem nele, na ordem — "Renan", "Carlos
Daniel", "Marco Perna" para "Marco Antonio Perna"; o apelido de lá
("Marcão") vem da tabela `vendedores_no_sistema_das_notas` do CONECTA e só vale
se estiver na lista da mesma loja; sem par ou com dois, fica o nome completo), a observação do vendedor seguida
de marca, prazo, previsão e "via CONECTA", pedido enviado e cadastro
"verificar" (o CONECTA não sabe se a peça está cadastrada no RSYS). A loja vai
do jeito de lá ("Santa Rita" vira "Sta Rita"), e tudo em nome do usuário de
Compras `CONECTA_USUARIO_ID` — que pode corrigir o que precisar, como hoje
(lá só o administrador ou quem criou altera). A **cancelada** sai da lista das
pendentes: concluída, com a venda "cancelada" e "Cancelada no CONECTA".
**O cliente desistiu** e Compras decidiu a peça: o `destino` vai junto —
`devolver` (lá, a venda "cancelada", que é como a tela de lá registra a
devolução) ou `estoque` (a venda "estoque"); a encomenda deixa de esperar a
peça lá, e a já vendida não muda.

**A volta (a busca).** `GET <NOTAS_EVENTOS_URL>?depois=<n>&limite=500`
(…`/api/public/conecta/eventos`), mesma chave → `{ "eventos": [...], "ultimo" }`.
Cada evento: `{ evento_id, conecta_id, situacao, quantidade_recebida,
problema: null, problema_detalhe: null, ocorrido_em, nota: { numero_nf,
controle, loja, fornecedor_codigo, lancada_em, conferencia_iniciada_em,
conferencia_concluida_em } }`. Os eventos vão para
`encomendas_receber_das_notas`; **só depois** o marcador
(`config_compras.integracao_notas_marcador`) avança. Falhou, a fila espera.

Lá, a fila (`conecta_eventos`) se enche sozinha, por gatilho: ao lançar a nota
com a encomenda (a tela de sempre, `receber_encomendas_parcial`, que passou a
guardar cada nota em `encomenda_notas` — a segunda NF de uma entrega parcial
também conta), ao assumir a conferência e ao concluir. Encomenda digitada lá,
sem `conecta_id`, não gera evento.

| `situacao` | O que muda no CONECTA |
|---|---|
| `nota_lancada` | Só grava a NF e a data. A peça não "chega" por ela |
| `em_conferencia` | A peça chegou: a mesma regra do botão de Compras (em conferência em Pirassununga, em transferência nas filiais), com o recado ao vendedor assinado por quem fez o pedido |
| `conferida` | Grava a quantidade recebida — a soma do que veio nas notas **já conferidas** — e, se ainda não tinha chegado, chega. **Não marca "Recebida"**: o "Recebi" continua do vendedor |
| `vendida` | A venda confirmada lá pela importação do RSYS (ou pela tela de lá): a encomenda vai para **entregue** e os lembretes param. Cancelada ou já entregue não muda. Sem recado |

**Os passos que o vendedor ouve** (Elias, 23/12/2026: "todos os passos"):
pedido realizado (o botão de Compras) → **NF lançada** (com o número da NF)
→ chegou / em conferência → **conferência concluída** ("Veio 2 de 2", ou "Veio
1 de 2 — o restante ainda vem"; quem já marcou "Recebi" não ouve) → ele
confirma o recebimento ("Recebi"). A venda **não** é do vendedor: vem do RSYS.
**NF lançada há 4 dias corridos sem a venda confirmada** (e sem desistência):
o lembrete diário "Peça sem venda" pede que fale com o cliente e, se ele
desistiu, toque "Cliente desistiu" — Compras decide devolver ou estoque, e o
destino vai para lá. A peça que veio pelo sistema das notas não ouve também o
lembrete dos 7 dias. Os avisos novos nascem como os outros recados de
encomenda (assinados por quem fez o pedido) e tocam no celular pelo mesmo
caminho. O lembrete das encomendas lê a NF lançada só quando a coluna existe:
publicado antes do SQL, ele segue lendo como antes.

**Problema (faltou, avariada, errada) não vem de lá** (decisão do Elias,
23/12): lá a divergência é da nota inteira, em texto livre. O CONECTA mostra
"Veio 1 de 2" pela quantidade; avariada ou errada, Compras abre à mão.

A situação nunca volta atrás: só sai de "pedido realizado". O mesmo
`evento_id` duas vezes é "repetida". Com a integração desligada, a busca não
aplica nada e o marcador não anda: a fila fica lá, para quando ligar.

**O aviso no celular.** Depois de gravar, a função pede à `enviar-aviso`
(caminho "recados do servidor", com o `APURAR_SEGREDO`) o aviso de cada recado
que nasceu. Só ids: o texto, quem assina e a conversa saem do banco, e só vale
recado de encomenda criado há menos de 10 minutos.

**Para ligar**, na ordem, cada passo com o OK do Elias:
1. **No Lovable:** colar `integracoes/sistema-das-notas/COLAR-NO-LOVABLE.txt`.
   Ele pede dois segredos: `CONECTA_CHAVE` (um valor aleatório longo, o mesmo
   da `NOTAS_ENVIO_CHAVE` daqui) e `CONECTA_USUARIO_ID` (o id do usuário de
   Compras de lá). Anotar os dois endereços que ele devolver.
2. **`encomendas-sistema-notas.sql`** e **`encomendas-envio-notas.sql`**
   (depois de `cotador-encomendas.sql`). Nascem desligados. Em seguida, o SQL
   que liga os apelidos (`vendedores_no_sistema_das_notas`; Marcão e Fernando
   em 23/12/2026) — fica fora do repositório, porque tem nome de gente.
3. **Secrets** (Edge Functions): `NOTAS_RECEBER_URL` e `NOTAS_EVENTOS_URL`
   (os endereços `https://` do passo 1) e `NOTAS_ENVIO_CHAVE`.
4. **Publicar de novo a `enviar-aviso`** (caminho "recados do servidor") e
   **publicar a `enviar-encomendas-notas`**, com "Verify JWT" desligado (quem
   chama é o agendamento, pelo segredo).
5. **Ligar com a data de corte:** `update public.config_compras set
   integracao_notas_ligada = true, integracao_notas_desde =
   coalesce(integracao_notas_desde, now());` — só as pedidas daí em diante
   vão; as de antes seguem digitadas lá. Desligar é o `update` com `false`.
6. **`encomendas-envio-agendar.sql`**: de minuto em minuto, com o que
   enviar (a qualquer hora) ou, ligada, para buscar (seg–sáb, 7h–20h).

O código RSYS do fornecedor B2B (`fornecedores_b2b.codigo_rsys`) vai em
`fornecedor_codigo`; Compras preenche em Pedidos → Configurações → "Sistema
das notas".

**Nas telas** (só depois dos SQL; antes, nada aparece): a NF na linha de
cada encomenda, para o vendedor e para Compras, e "Veio 1 de 2" quando a
conferência contou menos; no Painel de Compras, ao lado da estação, "Sistema
das notas em dia" ou quantas encomendas estão paradas há mais de 15 minutos,
com o último erro (tocar leva às Configurações).

Ainda não faz: o quadro de tempo e conclusão por fornecedor.

**Os lembretes das encomendas não chegavam (achado em 18/12/2026).** De
27/10 a 18/12, os lembretes de hora em hora (vendedor sem o "Recebi",
peça recebida sem "Entregue", gerente, resumo das 9h de Compras) iam à
`enviar-aviso` com um destino que ela recusava, e a contagem só mostrava
os entregues. A `conferir-lembretes-encomendas.sql` mostrou 1 planejado e
0 entregue às 11h de 18/12. Agora o vendedor vai à conversa dele com
Compras (a única conversa que um lembrete abre), o Gerente à aba
Encomendas e Compras ao Painel; a resposta da `lembrar-pendencias` traz
`recusados`, e recusa vira erro em *Logs*. Pede publicar de novo a
`enviar-aviso` e a `lembrar-pendencias`.

### A marcação original (`marcacao-original.sql`, 07/10/2026)

Etapa 1 da homologação (Portaria MTP 671/2021). Duas tabelas, dois papéis:

| Tabela | O que é | Quem grava | Muda? |
|---|---|---|---|
| `marcacoes_originais` | A marcação como foi feita (REP-P): NSR, hora do servidor, loja, código | Só o banco, junto da batida | **Nunca** — nem pela chave de serviço |
| `registros_ponto` | O tratamento: a jornada que telas, apuração e espelho usam | A batida, e o RH/líder corrigindo com justificativa | Sim, como sempre |

- **Colaborador com marcação não se exclui** — se desativa. Quem nunca
  bateu ponto ainda pode ser excluído.
- **A batida não é recusada** (`registrar_marcacao`): domingo, quinta
  batida, fora de ordem e repetida viram original com `fora_da_jornada`
  preenchido, para o RH tratar.
- **NSR só para marcação**, sem buracos (`contador_nsr`). Correção,
  lançamento e preenchimento pelo turno não ganham NSR.
- **Não rode de novo** `ponto-pelo-servidor.sql` nem `cpf-e-comprovante.sql`:
  eles trazem a versão antiga da `bater_ponto` e da trava `carimbar_batida`.
  O ponto continuaria funcionando, mas `cpf-e-comprovante.sql` voltaria a
  dar NSR a correções. Na dúvida, rode `marcacao-original.sql` por último.
- A prova roda na suíte: `src/servicos/marcacaoOriginal.test.ts` monta um
  Postgres local com o `esquema.sql` inteiro (`scripts/bancoLocal.ts`).
- **A fila do RH** (`tratamento-da-marcacao.sql`): Gerenciar › Pendências
  do ponto › **Fora da jornada**. Decide quem a alçada do banco deixa
  (`posso_decidir_jornada`). Incluir cria a correção com a hora da
  original e reapura o dia — domingo trabalhado vira hora extra para
  aprovar. A decisão fica em `tratamento_marcacao`, de onde o AEJ lê.
  Provas: `src/servicos/tratamentoDaMarcacao.test.ts`.

### O registrador por estabelecimento (`registrador-por-estabelecimento.sql`, 07/10/2026)

Homologação, etapa 2a. Fontes: leiaute do AFD vigente (gov.br,
31/07/2026), Anexo IX e a pergunta 41 do Ministério.

- **NSR por CNPJ**, começando em 1 no reset de início oficial
  (`contador_nsr_estabelecimento`). Numera as marcações (tipo 7) e os
  eventos do registrador (`eventos_rep`: tipo 2, estabelecimento; tipo 5,
  empregado — inclusão quando o CPF é cadastrado, alteração de nome,
  exclusão na desativação, troca de CNPJ).
- **O código da marcação é o hash do AFD**: SHA-256 das posições 001 a 073
  do registro tipo 7 + o hash da marcação anterior do mesmo CNPJ. Toda a
  formatação mora nas funções `afd_*` — **ponto a confirmar com quem
  homologar**: a junção exata dos campos e o "registro anterior" (do CNPJ)
  não estão escritos de forma inequívoca no leiaute. Trocar a leitura é
  trocar essas funções, antes do reset.
- **Coletor**: "01" no aplicativo, "02" no navegador, "05" quando a batida
  vem pela `bater_ponto` antiga.
- **`estabelecimentos`**: CNPJ, razão social e local de cada empregador.
  Só o administrador grava; cada mudança vira evento tipo 2. Preencher
  com os dados das lojas antes do AFD.
- Provas: `src/servicos/registradorPorEstabelecimento.test.ts` (o hash é
  refeito fora do banco, pelo texto do leiaute).

### Comprovante de batida e foto no aviso (07/10/2026)

- **Comprovante**: depois de cada batida pelo servidor (com NSR), o
  aplicativo pede à `enviar-aviso` (caminho "comprovante") o aviso para
  o celular da própria pessoa; o toque abre aquele comprovante. No APK
  1.2 ele aparece calado, mesmo com o CONECTA na tela (canal
  "Comprovantes de batida").
- **Foto de quem mandou**: o aviso de mensagem leva um endereço assinado
  (`enviar-aviso?foto=`, vence em 48 h); ele assina o caminho da foto no
  balde `anexos` (`perfil/<id>/…`) e redireciona, e o APK 1.2 baixa a
  foto ao desenhar o aviso. O APK antigo ignora o campo. No computador, o aviso
  do navegador usa a foto direto.
- As duas pedem **publicar de novo a `enviar-aviso`**.

### A resposta rápida

O aviso chega com o campo **Responder** em conversas individuais e
grupos abertos. No grupo de avisos da rede e nos grupos só de gestores
ele vem sem o campo: quem publica ali depende do nível da pessoa, e essa
regra mora no aplicativo — o servidor não a copia, só não oferece.

Quem responde se identifica por um **vale** que a função assina para
cada destinatário (quem, qual conversa, até quando — 48 horas). Um vale
adulterado ou vencido é recusado; quem saiu da conversa ou foi desligado
depois do aviso também. Os testes que executam a função estão em
`src/servicos/respostaRapida.test.ts`.

Essa chave envia aviso para qualquer aparelho do projeto: **não vai para o
repositório**, nem para conversa, nem para e-mail. O `google-services.json`
que está no `android/` é outra coisa — é do aplicativo e não envia nada.

### O que dispara o aviso

Toda mensagem gravada — chat, o recado de publicação no grupo de avisos e
o aviso de citação. Quem recebe é quem participa da conversa, menos o
remetente, quem **removeu** a conversa e quem está inativo. Várias
mensagens da mesma conversa viram **um** aviso só na tela de bloqueio,
atualizado.

Cada mensagem é uma chamada à função. O plano gratuito dá 500 mil por mês.

### Conferir

Na tabela `aparelhos` tem de aparecer uma linha por celular com o app
aberto e logado. Sem linha, o problema está no aparelho (permissão de
notificação negada, ou o app não chegou a registrar). Com linha e sem
aviso, o problema está na função: *Edge Functions → enviar-aviso → Logs*.

---

## A IA de escrita da Central (`escrever-com-ia`, 14/10/2026)

O botão **Escrever com IA** do editor da Central: criar a partir de
tópicos, melhorar, encurtar, mudar o tom e sugerir título. Pedido do
Elias: só para essa tarefa, "sem acesso a código, informações e etc".

| Peça | Onde |
|---|---|
| O que a IA recebe e devolve (instrução fixa, cinco ações, limpeza) | `src/servidor/escritaComIa.ts` (testado) |
| O que não sai do aparelho (imagens, links, pessoas citadas viram ⟦1⟧) | `src/servicos/assistenteDeEscrita.ts` (testado) |
| Quem pode (quem publica na Central) e quanto (30/dia) | `escrita-com-ia.sql` — a trava que vale |
| A fonte da função | `src/servidor/funcaoEscreverComIa.ts` |
| O arquivo colado no Supabase | `supabase/functions/escrever-com-ia/index.ts` — **gerado**, não edite |

A IA é o **Gemini**, do Google, pela chave do AI Studio. Ela recebe só a
instrução fixa e o texto da pessoa: nenhuma linha do banco, nenhuma
ferramenta. No plano gratuito o Google pode usar o texto para melhorar
os produtos dele — por isso o aviso fixo no painel: nada de CPF,
salário, atestado. Ativar a cobrança na mesma chave tira isso e sobe o
limite; o custo, no volume da rede, é de centavos.

1. **`escrita-com-ia.sql`** no SQL Editor (conferência: as quatro `true`).
2. **A chave.** aistudio.google.com → *Get API key* → *Create API key*,
   com a conta Google da empresa. **Não mande a chave por mensagem.**
3. **Guardar no Supabase.** Edge Functions → *Secrets* → nome
   `GEMINI_CHAVE`, valor = a chave.
4. **Criar a função.** Edge Functions → *Deploy a new function* → *Via
   Editor*, nome **`escrever-com-ia`**, colar o `index.ts` gerado inteiro.
   **"Verify JWT" fica LIGADO** (o padrão): só quem está logado chega.
5. **Testar** na Central → Nova publicação → Escrever com IA.

Trocar de modelo sem gerar a função de novo: segredo `IA_MODELO` (o
padrão é `gemini-flash-lite-latest`). Não use o Flash comum: ele
"pensa" antes de responder e a espera ficou grande no uso real (14/10/2026);
o Lite é muito mais rápido com texto equivalente. Os erros do Google
aparecem nos *Logs* da função como "Gemini respondeu …".

## Gerar o APK no PWABuilder

> **Substituído pela casca Capacitor** (seção acima). O PWABuilder não
> recebe aviso com o app fechado. Fica aqui só como registro.

O CONECTA é um site instalável. O [pwabuilder.com](https://pwabuilder.com)
lê o endereço publicado e devolve um APK nativo — uma casca Android que abre
o site em tela cheia, sem barra de navegador.

### Antes de subir o endereço

```bash
bun scripts/conferir-pwa.ts https://SEU-ENDERECO.vercel.app
```

Ele confere **o que está no ar**, e não o repositório — que é o que o
PWABuilder vê. O defeito que ele pega antes de todos: o `vercel.json`
reescreve `/(.*)` para `/index.html`, então um arquivo que não esteja no
pacote publicado responde **a página, com status 200**. Um `manifest.json`
que devolve HTML e não dá erro é o tipo de coisa que se procura por uma
tarde inteira.

Dá para pôr `CONECTA_URL` no `.env` para não repetir o endereço.

### Os passos

1. **Gerar o pacote.** No PWABuilder, cole o endereço → *Package for stores*
   → *Android*. Anote o **Package ID** que ele mostrar.
2. **Conferir o Package ID.** Ele precisa bater com o
   `public/.well-known/assetlinks.json`, que hoje está como
   `br.com.malachias.conecta`. Se você mudar num lado, mude no outro.
3. **Pegar o fingerprint.** O zip do PWABuilder vem com `assetlinks.json`
   pronto, contendo o SHA-256 da chave de assinatura.
4. **Colar o fingerprint** em `public/.well-known/assetlinks.json`, no lugar
   de `SUBSTITUA_PELO_FINGERPRINT_DO_PWABUILDER`, e publicar.
5. **Conferir de novo:** `bun scripts/conferir-pwa.ts <endereço>` tem que
   dizer "servido e preenchido".

### Por que o passo 4 não é opcional

Sem o `assetlinks.json` respondendo certo, o Android **abre o aplicativo com
a barra do navegador por cima** — parece um atalho, não um aplicativo. E o
erro é silencioso: nada avisa, nem no celular nem no PWABuilder.

Guarde a chave de assinatura (`signing.keystore` e a senha) que o PWABuilder
gera. **Sem ela não dá para publicar atualização do APK** — só um aplicativo
novo, e quem já instalou não recebe.

### O que o aplicativo faz sem sinal

O trabalhador de segundo plano (`public/sw-avisos.js`) guarda a casca do
sistema com estratégia **rede primeiro**: com sinal, a resposta vem sempre do
servidor; sem sinal, abre com o que já tinha em vez da página de erro. Foi
pensado para o corredor dos fundos e o galpão, onde o celular perde sinal.

Dado do Supabase **não** é guardado: ponto e conversa servidos do cache
seriam informação errada apresentada como certa.

### Os prints da caixa de instalação

`screenshots` é o que o Android mostra ao perguntar se a pessoa quer
instalar, e o que a Play Store exibe na ficha. É a única coisa que ela vê
antes de decidir.

Não é gerado por script: seria propaganda de uma tela que não existe. Tire
dois prints do sistema rodando, salve em `public/` e rode:

```bash
bun scripts/registrar-screenshots.ts
```

| Arquivo | Como | Sugestão de tela |
|---|---|---|
| `public/print-celular.png` | em pé (~390x844) | a aba Ponto |
| `public/print-computador.png` | deitado (~1280x800) | o painel de gestão |

O script lê o tamanho **do arquivo** e recusa print na orientação errada.
`sizes` digitado à mão e errado faz o Android descartar o print em silêncio.
