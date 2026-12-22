# Arquitetura do CONECTA

O que sustenta o sistema, e o que quebra se for afrouxado. Não é um índice
de arquivos — para isso, o próprio código, que é comentado.

---

## As três camadas de autorização

São diferentes de propósito. Confundi-las é o erro mais caro possível aqui,
porque ele **parece** funcionar.

```
 FERRAMENTA  →  quais TELAS a pessoa enxerga
               servicos/ferramentas.ts + servicos/permissoes.ts
               configurável pelo ADM, gravado no banco

 ALÇADA      →  sobre QUEM ela decide (aprovar hora, ver saldo, ver ficha)
               servicos/organograma.ts
               NÃO é configurável por painel: vem do organograma

 AÇÃO        →  o que ela pode FAZER lá dentro (corrigir ponto, editar ficha)
               travado no serviço E na RLS do banco
               sobrevive a qualquer configuração de tela
```

**Ligar uma ferramenta abre a porta, nunca a sala.** Dar "Banco de Horas"
ao gerente no painel não faz ele ver a rede inteira: o conteúdo continua
filtrado por `obterColaboradoresVisiveis()`, que é a mesma alçada da
aprovação.

Se um dia isso for fundido "para simplificar", o administrador passará a
liberar folha de ponto da rede inteira marcando uma caixa, e a tela ficará
igual. Ninguém percebe.

### Quem aprova a hora de quem

```
pessoa POSICIONADA no organograma  → só a cadeia acima dela decide
                                     (a regra de setor/loja deixa de valer)
pessoa AINDA NÃO POSICIONADA       → regra automática:
                                       líder → o próprio setor
                                       gerente → a própria loja
RH, Diretoria e TI                 → a rede inteira, sempre
NINGUÉM                            → a própria hora
```

A regra automática é **rede de segurança**, não legado: com 89 pessoas o
organograma é montado loja por loja, e sem ela quem ainda não foi arrastado
ficaria com as horas paradas na fila.

A mesma regra vive em dois lugares porque precisa: `organograma.ts` para a
tela, e `posso_decidir_jornada()` no banco para a RLS. **Mudou uma, mude a
outra** — a do banco é a que vale de verdade.

---

## Fontes únicas

| Fonte | O que define | Quem consome |
|---|---|---|
| `tipos.ts` | Setores, níveis, cargos, lojas | Filtros, cadastro, importação de planilha |
| `fichaColaborador.ts` | O que é a ficha de alguém | Espelho de ponto, CSV, quadro, aba Eu, aprovação |
| `organograma.ts` | Alçada e cadeia | Aprovação, painel de gestão, visibilidade |
| `ferramentas.ts` | Toda tela do sistema | Painel de permissões, barra de navegação |
| `minutosDeDiaUtilDe` (`tipos.ts`) | Quanto é um dia útil desta pessoa — a ficha vence o turno | Previsto do dia, sobra do sábado, carga semanal, cabeçalho do Banco de Horas, ficha |
| `fichaNaData` (`tipos.ts`) | Qual contrato valia NESTE dia — cargo, setor, turno, carga, sábado, intervalo (`contratosAnteriores`, 22/12/2026). Mudar o contrato com data não refaz o passado | `turnoDe`, `minutosDeDiaUtilDe`, `compensacaoDoSabadoDe`, `cargaSemanalDe`, `trabalhaNoSabado`, `temIntervaloNoDia` — e por elas o espelho, a apuração e o banco de horas. Quem conta um dia passa a data |
| `obterJornadaDoDia().saldoMinutos` | Quanto sobrou ou faltou NESTE dia | Espelho, CSV, Banco de Horas, aba Ponto, `apurarSemana`, `apurarDia` |
| `apuracaoDoDia.ts` | As regras do dia — previsto, batidas esperadas, falta, saldo, o que vira pedido. Lê os dados por uma **fonte** trocável | O aplicativo (fonte = cache, ligada em `ponto.ts`) e a função de servidor `apurar-ponto` (fonte = banco, relógio de Brasília). Só importa `tipos` e `toleranciaDoPonto`, para ir inteira ao servidor |
| `mural.ts` | Quem alcança uma publicação, quem devia ler, quem pode editar | Central, painel da publicação, chat, contador de leitura |
| `textoRico.ts` | Como o texto de uma publicação é escapado, e a marcação de citar alguém | Leitura, resumo do cartão, recado do chat, campo ao vivo |

**Campo novo entra uma vez.** Acrescentar à ficha em `fichaColaborador.ts`
faz o campo aparecer no espelho, no quadro e na aba Eu sem tocar em nenhuma
tela. Foi assim que o CNPJ deixou de existir só no formulário.

Há testes que leem o código-fonte e reprovam a volta das cópias
(`planilha.test.ts`, `permissoes.test.ts`, `login.test.ts`).

---

## Nuvem e cache

**O banco é a verdade. O navegador é cache de leitura.**

- Gravou: banco primeiro, cache depois. Uma permissão que não subiu não
  pode parecer salva.
- Leu: cache para a tela abrir na hora, com o banco corrigindo em seguida.
- Banco de horas, ponto e mensagens pertencem à **pessoa**, não ao
  aparelho: bater a entrada no celular e a saída no PC é um dia só.

Exceção consciente: fixar e ocultar conversa
(`preferenciasConversa.ts`) ficam **só no navegador**. São preferência de
cada um e não valem entre aparelhos. Está anotado como pendência.

---

## Acesso e identidade

Ninguém cria conta pela tela de login. O colaborador é cadastrado dentro do
sistema (pelo RH ou pela planilha) e só então **ativa** o acesso.

```
1ª entrada  →  não existe conta de autenticação
            →  o gatilho ao_criar_usuario ADOTA a ficha, casando pelo login
            →  nível, loja, CNPJ e organograma da planilha ficam intactos
            →  exige a senha de primeiro acesso da ficha (senhas_de_ativacao:
               sorteada, só o RH lê; não há senha padrão desde 13/10/2026)
            →  obriga a trocar a senha em seguida

login desconhecido  →  recusado. Não vira cadastro novo.
ficha já ativada    →  recusado. Não se adota duas vezes.
```

O login é comparado **sem caixa e sem espaço sobrando**, com índice único em
`lower(trim(login))`. "Fabio" e " fabio " são a mesma pessoa.

Esqueceu a senha? Não há recuperação: a senha vive cifrada na autenticação.
O caminho é `supabase/resetar-acesso.sql` — apaga a conta de autenticação e
**deixa a ficha intacta**, devolvendo a pessoa ao primeiro acesso.

### Colunas que a pessoa não muda em si mesma

A política de UPDATE da tabela deixa cada um gravar na própria linha, e
`responsavel_id`, `nivel`, `loja` e `setor` moram nela. RLS é por LINHA, não
por coluna — então a trava é um **gatilho**
(`apenas_rh_move_o_organograma`), que devolve o valor antigo em vez de
recusar a gravação inteira.

Devolver em vez de recusar porque o aplicativo grava a linha toda ao salvar
qualquer coisa: recusar faria uma troca de foto morrer com erro sobre
organograma, se o cache estivesse velho.

---

## Retenção

O histórico é base de controle da rede. **Ninguém apaga mensagem por
clique**: "excluir conversa" oculta da lista de quem clicou, e o histórico
fica.

Quem apaga é a regra de limpeza, no banco: a cada 3 meses cai o mês mais
antigo, sempre guardando 2 meses. Vale para mensagem, áudio e imagem.
**Ponto, banco de horas e ficha nunca são apagados.**

Conversa oculta guarda o **instante** em que foi ocultada, não um sim/não:
mensagem posterior a ele traz a conversa de volta. Sem isso, alguém seria
chamado numa conversa invisível e nunca saberia.

---

## Sair para o WhatsApp

O atendimento a cliente e a negociação com fornecedor acontecem no
WhatsApp. `compartilharExterno.ts` deixa o conteúdo daqui sair para lá.

**Não há integração, e isso é escolha.** Nada fala com a API do WhatsApp.
O sistema monta o conteúdo e entrega ao aparelho; quem escolhe o contato e
aperta enviar é a pessoa. A API oficial exige número dedicado, aprovação da
Meta e mensalidade — e as bibliotecas não oficiais fazem o número da loja
ser banido.

Dois caminhos, um caindo no outro:

| Caminho | Onde | Leva anexo |
|---|---|---|
| `navigator.share` | Android e iPhone | Sim |
| `wa.me` | PC | Não — limite do WhatsApp |

**Nenhum `await` antes do `navigator.share`.** O Safari só abre a bandeja
no mesmo gesto do toque; qualquer espera antes gasta o gesto e no iPhone
nada acontece.

Por isso os anexos são preparados **na abertura do modal**, não no clique.
A primeira versão fez o contrário — exigiu data URL para não esperar — e
com a nuvem ligada `imagemUrl` é endereço assinado do balde, então nenhuma
foto ia: o botão prometia anexo e mandava só texto.

**Vai só a mensagem.** Sem hora, sem nome de quem falou, sem "(imagem)".
Do outro lado está um fornecedor, não a equipe; carimbo interno ali é
ruído, e a foto já vai como arquivo.

O que não foi junto é **contado e dito na tela**. Mandar só o texto
deixando a pessoa achar que a foto da peça seguiu é pior do que não ter o
botão: ela só descobre quando o fornecedor responde "que peça?".

Cancelar a bandeja **não é enviar**. Sem essa distinção a Auditoria
registra saída que não houve.

O envio acontece fora e o sistema não o acompanha. O que ele afirma — e
grava — é **quem** pediu para sair, **quantas** mensagens e **de qual**
conversa.

---

## Cache e publicação

O que o `vercel.json` decide, e por quê:

| Endereço | Regra | Motivo |
|---|---|---|
| `/assets/*` | guardar para sempre | o nome traz o resumo do conteúdo: nome igual, conteúdo igual |
| `/index.html` e `/` | revalidar sempre | é ele que aponta para os pacotes novos — guardado, o navegador serve a versão velha por tempo indeterminado |
| `/versao.json` | nunca guardar | é a comparação que dispara o aviso de versão nova |
| `/manifest.json`, `/sw-avisos.js` | revalidar sempre | mesma razão do index |

**JSON não tem comentário, e a Vercel recusa chave desconhecida.** Uma
chave `"//"` usada como comentário derrubou o deploy de sete commits
seguidos, sem nada acusar — os testes passavam, o `build` passava, o
`push` passava. Por isso o porquê mora aqui, e há teste recusando chave
fora do esquema.

`git push` não é publicação: `bun scripts/conferir-deploy.ts` responde se
o que está no repositório chegou ao ar.

---

## A tolerância do ponto

O art. 58 §1º da CLT traz **dois** limites, e valem juntos:

> variações de horário no registro de ponto não excedentes de **cinco
> minutos**, observado o limite máximo de **dez minutos diários**

O sistema conhecia só o segundo. Era mais permissivo que a lei num caso: uma
única variação de 6 a 10 minutos passava batida — quem saía 8 minutos mais
cedo não gerava nada. Nunca era mais rígido, então não houve cobrança
indevida; deixou de contar o que deveria.

Hoje os dois valem, e o que for atingido primeiro manda.

**Quando o limite por marcação NÃO se aplica:** quando o sistema não sabe o
horário esperado de cada batida. É o caso de quem tem carga própria na ficha
que não fecha com nenhum turno da rede — estágio, ou horário combinado com a
área. Comparar a batida dela com o turno acusaria trinta minutos de variação
todo dia. A verificação é automática: os horários do turno têm de somar
exatamente a carga prevista daquela pessoa, senão o sistema admite que não
sabe e vale só o limite do dia.

Fora da tolerância, o dia vira pendência com o **valor cheio** — não se
desconta a tolerância do excedente (Súmula 366 do TST).

> Os dois números são configuráveis (`toleranciaPontoMinutos` e
> `toleranciaPorMarcacaoMinutos`), mas **não há tela para mudá-los**. O
> padrão é o da lei.

---

## Travas que não podem cair

| Trava | Onde | Sem ela |
|---|---|---|
| Quem não responde por ninguém não aprova a própria hora | `temAlcadaSobre` + `posso_decidir_jornada()` | Cada um carimba o próprio dia e a fila deixa de existir |
| TI não se tranca para fora | `sempreParaTI` em `permissoes.ts` | Desligar a tela de Permissões deixa o sistema sem ninguém capaz de religar |
| Migração de permissão só TIRA acesso | `obterPermissoes` | Migração que amplia acesso sozinha ninguém percebe |
| Ciclo no organograma | `podeSerResponsavelDe` (cria) e limite de profundidade (lê) | A tela entra em recursão e o navegador morre |
| Corrigir marcação é do RH | `ajustarMarcacao` | Cinco pessoas alterando registro trabalhista |
| Setor desconhecido na planilha **falha** | `resolverSetorDaPlanilha` | 32 pessoas foram para o Balcão em silêncio — e o setor decide quem aprova a jornada delas |
| Texto escapado **antes** de qualquer marcação | `escapar` em `textoRico.ts`, usado também por `textoAoVivo.ts` | Um `<script>` no corpo de um comunicado roda na sessão de quem abre, com o Supabase em mãos |
| Os sinais da marcação são **escondidos**, nunca apagados | `.tr-sinal { display: none }` no CSS, e `textoAoVivo.ts` | O campo ao vivo grava o `textContent`: sinal apagado é caractere que sai do documento de quem está escrevendo, em silêncio |
| Editar publicação parte do original | `editarAviso` | Quem já leu e quem deu ciência são zerados, e a ciência é a prova de que a publicação existe para guardar |
| Ninguém refaz `trabalhado − previsto` | `saldoMinutos` é a única resposta | Três lugares faziam essa conta com regras diferentes: o espelho dizia 0h00, a aba Ponto −1h15 e o banco de horas GRAVAVA um débito de 15min por dia. São os −47h50 da Lyvia |
| A pausa paga abate o PREVISTO, não o saldo | `minutosPrevistosEfetivos` | Abatendo só o saldo, quem refaz a conta a partir do previsto não vê o abatimento — e volta a cobrar os 15 minutos |
| Dia sem batida é PENDÊNCIA, não débito | `apurarSemana` só soma dia que fechou | A mesma ausência conta duas vezes (como hora e como pendência), o espelho discorda, e o débito some sozinho quando o RH lança o atestado |

**O banco de horas tem uma conta só.** `obterJornadaDoDia().saldoMinutos`
responde "quanto sobrou ou faltou neste dia", e todo o resto soma essa
resposta: `apurarSemana` (aba Ponto, ciclo, saldo da rede), `apurarDia`
(o que grava no banco), o espelho, o CSV e o HTML. Quem precisar do
número por outro caminho está criando a quarta divergência.
`bancoDeHorasUmaConta.test.ts` cobra CONCORDÂNCIA, e não valor esperado —
a suíte tinha 924 testes verdes com as três contas discordando.

**Sobre o campo ao vivo.** A Central mostra o texto formatado enquanto se
digita sem guardar HTML: os sinais (`**`, `## `, `- `) continuam dentro do
campo e o CSS os esconde, então o texto de volta é o `textContent`,
idêntico ao que entrou. Quem desenha para **ler** é `paraHtml` (descarta os
sinais); quem desenha para **escrever** é `textoAoVivo` (preserva). São dois
trabalhos, mas a segurança é uma: `escapar` e `enderecoSeguro` moram em
`textoRico.ts` e os dois importam de lá. `textoAoVivo.test.ts` confere a
igualdade caractere por caractere, com o cursor em cada linha.

---

## Onde o sistema ainda tem dívida

- Fixar/ocultar conversa vive no navegador, não no banco.
- Anexos anteriores à migração para o Storage continuam embutidos na
  mensagem.
- O Quadro de Equipe lista a rede toda para quem o abre; o filtro por loja é
  manual. Limitar por alçada é mudança de escopo de dado, não de permissão.
- A Preview da Vercel não tem as variáveis de ambiente.
