# Escriba

Organize seu acervo de livros: **escaneie o código de barras ou fotografe a capa**, junte tudo no acervo e peça a uma IA (via [OpenRouter](https://openrouter.ai)) **várias propostas de categorias e agrupamentos** — com uma prévia visual em estante, mapa e lista antes de decidir qual usar.

Tudo roda no navegador. Não há backend nem banco de dados: o acervo fica no `localStorage`, então você pode montar a biblioteca aos poucos, ao longo de vários dias, e retomar de onde parou.

## O que tem

- **Adicionar por código de barras** — câmera ao vivo (leitura contínua de EAN-13/ISBN, valida o dígito verificador), foto do código ou ISBN digitado. Busca título, autor, editora, capa e sinopse no Google Books, BrasilAPI e Open Library.
- **Adicionar por foto da capa** — um modelo de visão do OpenRouter identifica o livro (ou vários de uma vez, numa foto de estante) e você confirma antes de entrar no acervo.
- **Adicionar à mão** — busca por título/autor, cadastro manual e colagem de uma lista de ISBNs.
- **Propostas de organização** — a IA gera de 3 a 6 propostas diferentes (por gênero, por uso, estilo biblioteca…), com granularidade e orientação opcional. Você compara, refina por conversa, edita grupos, arrasta livros entre eles e marca qual está **em uso**.
- **Visualização** — estante com capas ou lombadas, mapa (treemap) e lista. Arraste os livros para outros grupos e para o lado, na ordem que quiser (no teclado: **Alt + ←/→**). Exporta CSV ou copia como texto.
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

Os navegadores só liberam a câmera (`getUserMedia`) em **HTTPS** ou em `localhost`. Por isso o contêiner atende em **duas portas**:

| Endereço | O que é |
|---|---|
| `http://IP-DA-VPS:8080` | sem HTTPS — tudo funciona, **menos a câmera ao vivo** (ainda dá para *tirar foto do código*, *escolher da galeria* ou *digitar o ISBN*) |
| `https://IP-DA-VPS:8443` | HTTPS com certificado autoassinado, gerado na primeira inicialização — **libera a câmera ao vivo**, sem precisar de domínio |

No endereço HTTPS o navegador mostra um aviso de certificado **uma vez** (*Avançado → Continuar*): é esperado, o certificado é do próprio servidor. O certificado fica no volume `escriba-certs`, então continua o mesmo nas atualizações. Quando o app é aberto por HTTP, a tela de código de barras mostra o botão **Abrir em HTTPS**.

> **Atenção:** o `localStorage` é separado por endereço. O acervo e a chave do OpenRouter que você criou em `http://…:8080` **não aparecem** em `https://…:8443`. Use **Ajustes → Exportar backup** de um lado e **Importar** do outro (e cole a chave de novo). Depois escolha um endereço só.

Variáveis do compose: `HTTPS_PORT` (porta publicada, padrão 8443) e `TLS_HOSTS` (nomes/IPs extras no certificado, ex.: `IP:203.0.113.10,DNS:livros.exemplo.com`).

**Sem aviso de certificado:** use um domínio com certificado válido na frente (e remova as portas do compose):

- **Nginx Proxy Manager** — crie um *Proxy Host* para `escriba:80` (ou `IP:8080`) e ative *Request a new SSL Certificate* + *Force SSL*.
- **Traefik** — descomente o bloco de `labels` no `docker-compose.yml`, ajuste domínio, resolver e rede.
- **Caddy** — `livros.seudominio.com { reverse_proxy escriba:80 }`.
- **Cloudflare Tunnel** — aponte o hostname público para `http://escriba:80`.

O contêiner já envia `Permissions-Policy: camera=(self)`, então o proxy não precisa mexer em cabeçalhos.

## Configurando a IA

Em **Ajustes**:

1. Cole sua chave do OpenRouter (começa com `sk-or-`). O botão *Testar* confirma que ela funciona.
2. Escolha os modelos de **texto** (propostas e classificação) e de **visão** (leitura de capas). O seletor lista os modelos disponíveis no OpenRouter e avisa se o escolhido não existe ou não lê imagens. O padrão é `anthropic/claude-haiku-5.5` para os dois — rápido e barato para esse uso.
3. Opcional: uma chave do Google Books melhora a busca por ISBN (sem ela o app usa só a cota anônima, que costuma estar esgotada, e recorre às outras fontes).

### Acervos grandes (centenas de livros)

A IA nunca recebe o acervo inteiro de uma vez:

- **Propostas:** são desenhadas **uma por requisição**, olhando uma amostra de até ~220 livros (título, autor, ano, assuntos). Cada proposta é salva assim que chega.
- **Classificação:** os livros vão em **lotes pequenos** (20–40), com no máximo 2 requisições em paralelo. Se uma resposta vier cortada ou grande demais, o lote é dividido ao meio automaticamente.
- **Rate limit (429):** o app respeita o `Retry-After` do provedor, espera com intervalos crescentes e **pausa todas as requisições juntas**; a barra de progresso mostra quanto falta para retomar.
- **Créditos baixos (402):** se o OpenRouter avisar que a conta só cobre respostas de N tokens, o app reduz o tamanho das respostas sozinho.
- **Nada se perde:** cada lote concluído já é salvo no navegador. Se algo falhar (ou você cancelar), use **Continuar de onde parou** / **Classificar agora** — só os livros que ainda estão sem grupo são enviados de novo.

Com 200+ livros a classificação leva alguns minutos; deixe a aba aberta. Se o provedor do modelo for muito restritivo, troque o modelo em **Ajustes**.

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
nginx/                configuração do Nginx (HTTP, HTTPS, cache, gzip, fallback)
docker/               script que gera o certificado autoassinado
docker-compose.yml    stack para o Portainer
```

Feito com Vite + Preact. Leitura de código de barras por [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (servido localmente, sem CDN). Fontes (Fraunces e Instrument Sans) também são servidas pelo próprio app.
