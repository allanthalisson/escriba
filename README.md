# Escriba

Organize seu acervo de livros: **escaneie o código de barras ou fotografe a capa**, junte tudo no acervo e peça a uma IA (via [OpenRouter](https://openrouter.ai)) **várias propostas de categorias e agrupamentos** — com uma prévia visual em estante, mapa e lista antes de decidir qual usar.

Tudo roda no navegador. Não há backend nem banco de dados: o acervo fica no `localStorage`, então você pode montar a biblioteca aos poucos, ao longo de vários dias, e retomar de onde parou.

## O que tem

- **Adicionar por código de barras** — câmera ao vivo (leitura contínua de EAN-13/ISBN, valida o dígito verificador), foto do código ou ISBN digitado. Busca título, autor, editora, capa e sinopse no Google Books, BrasilAPI e Open Library.
- **Adicionar por foto da capa** — um modelo de visão do OpenRouter identifica o livro (ou vários de uma vez, numa foto de estante) e você confirma antes de entrar no acervo.
- **Adicionar à mão** — busca por título/autor, cadastro manual e colagem de uma lista de ISBNs.
- **Propostas de organização** — a IA gera de 3 a 6 propostas diferentes (por gênero, por uso, estilo biblioteca…), com granularidade e orientação opcional. Você compara, refina por conversa, edita grupos, arrasta livros entre eles e marca qual está **em uso**.
- **Visualização** — estante com capas ou lombadas, mapa (treemap) e lista. Exporta CSV ou copia como texto.
- **Persistência local** — salva a cada alteração, sincroniza entre abas e avisa se o navegador ficar sem espaço. Backup e restauração em JSON.
- **Modo demonstração** — em *Ajustes* há um acervo de exemplo com 3 propostas prontas, para ver o resultado sem gastar créditos de IA.

## Rodando localmente

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # gera ./dist
npm run preview    # serve o build
```

`localhost` já conta como contexto seguro, então a câmera funciona no desenvolvimento.

## Deploy na VPS com Portainer (a partir do GitHub)

A imagem Docker é construída pelo **GitHub Actions** (`.github/workflows/docker.yml`) a cada push na `main` e publicada em `ghcr.io/allanthalisson/escriba:latest`. O Portainer só baixa a imagem pronta — não compila nada no servidor. (Troque `allanthalisson` pelo seu usuário se fizer um fork, tanto no `docker-compose.yml` quanto aqui.)

1. **Suba o projeto para o GitHub** (veja a seção abaixo) e espere a Action da aba *Actions* ficar verde (1–3 min).
2. **Confirme que a imagem está pública.** Em repositório público ela já nasce pública; se o servidor reclamar de `denied`/`unauthorized`, vá em GitHub → seu perfil → **Packages** → `escriba` → **Package settings** → **Change visibility** → **Public**.
3. No Portainer: **Stacks → Add stack → Repository** e preencha:
   - **Repository URL:** `https://github.com/allanthalisson/escriba`
   - **Repository reference:** `refs/heads/main`
   - **Compose path:** `docker-compose.yml`
   - **Environment variables (opcional):** `PORT=8080` — porta publicada no host.
4. **Deploy the stack.**
5. Para atualizar: faça o push, espere a Action terminar e, na stack, use **Pull and redeploy** com **Re-pull image** ligado.

> Prefere não deixar a imagem pública? Crie um token do GitHub com `read:packages` e cadastre em Portainer → **Registries → Custom registry** (`ghcr.io`).
>
> O `docker-compose.yml` também tem um bloco `build:` como plano B: se a imagem não puder ser baixada, o Docker tenta construí-la a partir do Dockerfile.

### HTTPS é obrigatório para a câmera ao vivo

Os navegadores só liberam `getUserMedia` (câmera) em **HTTPS** ou em `localhost`. Abrindo `http://IP-DA-VPS:8080`, o app funciona normalmente, **exceto a câmera ao vivo** — nesse caso ele oferece os caminhos alternativos que funcionam sem HTTPS: *tirar foto do código de barras*, *escolher da galeria* e *digitar o ISBN*. A foto da capa também funciona assim.

Para ter a câmera ao vivo, coloque um domínio com HTTPS na frente:

- **Nginx Proxy Manager** — crie um *Proxy Host* para `escriba:80` (ou `IP:8080`) e ative *Request a new SSL Certificate* + *Force SSL*.
- **Traefik** — descomente o bloco de `labels` no `docker-compose.yml`, ajuste domínio, resolver e rede, e remova o bloco `ports`.
- **Caddy** — `livros.seudominio.com { reverse_proxy escriba:80 }`.
- **Cloudflare Tunnel** — aponte o hostname público para `http://escriba:80`.

O contêiner já envia `Permissions-Policy: camera=(self)`, então o proxy não precisa mexer em cabeçalhos.

## Configurando a IA

Em **Ajustes**:

1. Cole sua chave do OpenRouter (começa com `sk-or-`). O botão *Testar* confirma que ela funciona.
2. Escolha os modelos de **texto** (propostas e classificação) e de **visão** (leitura de capas). O seletor lista os modelos disponíveis no OpenRouter e avisa se o escolhido não existe ou não lê imagens. O padrão é `anthropic/claude-haiku-5.5` para os dois — rápido e barato para esse uso.
3. Opcional: uma chave do Google Books melhora a busca por ISBN (sem ela o app usa só a cota anônima, que costuma estar esgotada, e recorre às outras fontes).

### Sobre a chave de API

O app é 100% client-side: **a chave fica no `localStorage` do seu navegador** e as chamadas ao OpenRouter saem direto dele. Isso é simples e funciona bem para uso pessoal, mas significa que:

- quem abrir o site no seu navegador enxerga a chave em *Ajustes*; quem abrir de outro aparelho não vê nada (nada é enviado ao servidor);
- se o endereço for público, qualquer pessoa pode usar o app — mas só com a chave *dela*;
- defina um **limite de gasto** na chave no painel do OpenRouter.

Se quiser trancar o acesso ao site, coloque autenticação básica no proxy (Nginx Proxy Manager → *Access List*, Traefik → middleware `basicauth`, Caddy → `basic_auth`).

## Seus dados

O acervo vive no `localStorage` **daquele navegador, naquele aparelho** (chave `escriba:data:v1`). Por isso:

- limpar os dados do site apaga o acervo — use **Ajustes → Exportar backup** de tempos em tempos;
- para levar o acervo a outro aparelho, exporte em um e importe no outro (*Somar ao acervo atual*, que não duplica livros nem propostas repetidos, ou *Substituir tudo*);
- o medidor em *Ajustes* mostra quanto do espaço do navegador está em uso (as fotos de capa tiradas por você são as que mais pesam).

## Subindo para o GitHub

```bash
git init -b main
git add .
git commit -m "Escriba: primeira versão"
gh repo create escriba --private --source . --push
```

(ou crie o repositório pelo site do GitHub e use `git remote add origin … && git push -u origin main`).

## Estrutura

```
src/
  store.js            estado (signals), persistência e ações
  lib/                ISBN, busca de livros, OpenRouter, prompts da IA, scanner, demo…
  components/         capa, ficha do livro, câmera, estante, mapa, lista…
  views/              Acervo, Adicionar, Organizar, Ajustes
  styles.css          sistema de design
Dockerfile            build (Node) → Nginx
nginx.conf            cache, gzip, fallback e Permissions-Policy
docker-compose.yml    stack para o Portainer
```

Feito com Vite + Preact. Leitura de código de barras por [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (servido localmente, sem CDN). Fontes (Fraunces e Instrument Sans) também são servidas pelo próprio app.
