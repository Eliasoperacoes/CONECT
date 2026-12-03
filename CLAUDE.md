# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# CONECTA — instruções do projeto

Sistema interno de comunicação e gestão de pessoas da **Malachias Autopeças**:
5 lojas, ~89 colaboradores. Chat, rádio PTT, ponto, banco de horas,
organograma e permissões.

Dono do sistema: Elias (TI/Administrador). Escreve e lê em **português do
Brasil** — código, comentários, commits e conversa, tudo em português.
Vale também para o que comandos e agentes devolvem: revisões
(`/code-review`), relatórios, resumos e achados saem em português do Brasil.

---

## Como rodar

```bash
bun install
bun run dev      # http://localhost:3000
bun run lint     # tsc --noEmit
bun run test     # scripts/testar.ts — um processo POR ARQUIVO (ver abaixo)
bun run build

bun test src/servicos/ponto.test.ts   # um arquivo só
```

Rodando um arquivo direto, as chaves do Supabase **chegam** ao processo: só
a tranca de dentro de `supabase.ts` (não cria cliente em modo de teste)
impede o teste de falar com a produção. O `testar.ts` apaga as chaves antes.

Variáveis em `.env` (modelo em `.env.example`). Sem elas o sistema roda em
**modo local**, com dados só no navegador.

Publicação: Vercel, automática a cada push em `main`. **`git push` não é
publicação** — `bun scripts/conferir-deploy.ts` responde se o que está no
repositório chegou ao ar.

O `README.md` está desatualizado (fala em npm, "nenhuma variável de
ambiente" e senha padrão). Vale este arquivo e a pasta `docs/`.

---

## Onde as coisas moram

- `src/servicos/` — toda regra de negócio, e os testes ao lado
  (`*.test.ts`). As telas não calculam: consomem daqui.
- `src/componentes/` — as telas; `App.tsx` monta a navegação.
- `supabase/esquema.sql` — o esquema inteiro. Os demais `.sql` são deltas
  já aplicados ou consultas avulsas (`conferir-*`, `diagnostico-*`,
  `medir-*`). Mudou estrutura? Atualize o `esquema.sql` **e** gere o delta.
- `android/` + `capacitor.config.ts` — casca nativa só para o aviso com o
  app fechado (FCM). Ela **aponta** para a produção (`server.url`), não
  embute o sistema: mudança na tela não exige APK novo. iPhone fica no PWA.

As fontes únicas e as travas que não podem cair estão tabeladas em
[docs/ARQUITETURA.md](docs/ARQUITETURA.md) — não copie a tabela para cá.
Uma regra vive em dois lugares **de propósito**: a alçada, em
`organograma.ts` (tela) e em `posso_decidir_jornada()` (RLS). Mudou uma,
mude a outra; a do banco é a que vale.

---

## Leia antes de mexer

- [docs/ARQUITETURA.md](docs/ARQUITETURA.md) — as regras que sustentam o
  sistema e o que quebra ao afrouxá-las.
- [docs/OPERACAO.md](docs/OPERACAO.md) — o que rodar no Supabase, como
  liberar o acesso de alguém, o que fazer quando o login trava.
- [docs/APRENDIZADOS.md](docs/APRENDIZADOS.md) — os erros que já custaram
  caro aqui, com o sintoma de cada um. Vale a leitura antes de depurar.
- [docs/LIMITES-SUPABASE.md](docs/LIMITES-SUPABASE.md) — até onde o plano
  aguenta, o que consome cada limite e em que ordem eles chegam. Leia
  antes de guardar coisa nova no banco ou de baixar tabela inteira.
- [docs/PROCESSO-HORAS.md](docs/PROCESSO-HORAS.md) — como ponto, jornada
  e banco de horas funcionam hoje, lido do código. Antes de mexer em hora.

---

## Regras deste projeto

### Commits

Commitar e empurrar para `main` **sem perguntar**. A exceção é mudança de
possível grande impacto — aí pergunte antes. Mensagem em português,
explicando **por que**, não o que o diff já mostra.

### Uma regra, um lugar

Este sistema já foi mordido quatro vezes pela mesma coisa: a mesma decisão
escrita em dois lugares, divergindo depois.

| O que duplicou | O que aconteceu |
|---|---|
| Lista de setores copiada em 2 telas | Setores novos não apareciam no filtro; pessoas cadastradas certo sumiam da busca |
| Campos da ficha montados por tela | CNPJ entrou no cadastro e não apareceu no espelho de ponto |
| Regra de alçada em 2 funções | Gerente aprovava pela cadeia mas enxergava a loja inteira |
| `criar_colaborador_do_usuario()` em 2 arquivos `.sql` | Login criava cadastro duplicado — venceu a versão do arquivo rodado por último |

Antes de escrever uma lista ou uma regra, procure se ela já existe.
Fontes únicas atuais: `tipos.ts` (setores, níveis, cargos),
`fichaColaborador.ts` (dados individuais), `organograma.ts` (alçada),
`ferramentas.ts` (telas do sistema).

### Antes de afirmar que algo funciona

**Meça.** Rode o teste, leia o CSS gerado, consulte o banco. Já afirmei
aqui que a aba Ponto tinha sumido para o gerente quando eu só havia mudado
o catálogo e nenhuma tela o consultava. E afirmei que a ficha do Fabio
estava corrigida quando os próprios números diziam o contrário.

Quando o dado estiver do lado do Elias (banco em produção), peça a consulta
e espere a resposta em vez de deduzir em rodadas.

### Antes de responder: nada de confusão

Regra do Elias (03/12/2026): "se erra em coisas simples, imagina nas
complexas". Troquei as duas Fernandas: a consulta mostrava o Rian acima
de "uma Fernanda", sem dizer qual, e eu afirmei que era a Metzner — e
ainda pedi a ele que corrigisse um organograma que estava certo.

1. **Cada afirmação tem fonte** lida nesta conversa: resultado de
   consulta, código, mensagem do Elias. O que o dado não diz, eu não
   completo — digo que não sei, ou refaço a consulta.
2. **Nome repetido** (duas Fernandas, dois Elias): sempre o nome
   completo, e a consulta traz em cada linha de quem ela é.
3. **Consulta que eu escrevo** identifica a pessoa em toda linha — não
   só na primeira — para o resultado não depender de ordem nem de
   suposição.
4. **Antes de enviar**, releia o pedido e confira cada fato da resposta
   contra a fonte. Pedido de mudança (organograma, ficha, cadastro) só
   sai quando o dado provar que está errado.

### Testes

Todo teste novo precisa **morder**: quebre a regra de propósito e confirme
que ele falha. Detalhe em
[.claude/skills/testes-que-mordem](.claude/skills/testes-que-mordem/SKILL.md).

`bun run test` roda **um processo por arquivo** de propósito — `mock.module`
do Bun é global ao processo, e arquivos juntos contaminavam uns aos outros,
fazendo testes passarem por engano.

### Editar arquivos

Para TypeScript, JSX e SQL com várias linhas, use a ferramenta de edição —
não `sed`/`perl`. Já corromperam `tipos.ts`, `nuvem.ts`, `App.tsx` e o
`esquema.sql` (comeram um `$` de `$$`, o que invalida o arquivo SQL
inteiro). Há teste conferindo os delimitadores dos `.sql`.

### SQL para o Elias rodar

Ele cola no SQL Editor do Supabase e responde "Rodei". Então:

1. Gere um arquivo **só com o delta**, não o esquema de 1200 linhas.
2. Jogue na área de transferência dele:
   `Get-Content -Path "supabase\arquivo.sql" -Encoding utf8 -Raw | Set-Clipboard`
   (o `-Encoding utf8` não é opcional: os arquivos têm acento).
3. Termine o script com um `select` de conferência. "Success" no editor
   aparece igual quando se roda um arquivo antigo.
4. Todo script que mexe em estrutura termina com `notify pgrst, 'reload schema'`.

---

## Vocabulário

Nomes em português, inclusive no código. Alguns que se repetem:

| Termo | O que é |
|---|---|
| **Colaborador** | Pessoa cadastrada. Nunca "usuário" |
| **Ficha** | Os dados individuais de um colaborador |
| **Alçada** | Sobre quem alguém pode decidir (aprovar hora, ver saldo) |
| **Cadeia / organograma** | Quem responde a quem |
| **Ferramenta** | Uma tela do sistema, no catálogo de permissões |
| **Espelho de ponto** | O documento com as marcações do período |
| **Jornada** | O dia de trabalho apurado |
