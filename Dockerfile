# syntax=docker/dockerfile:1

# ---------- 1) build ----------
# Roda sempre na arquitetura do construtor: o resultado (arquivos estáticos) é o mesmo em qualquer uma.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

COPY . .
RUN npm run build

# ---------- 2) servir ----------
FROM nginx:1.27-alpine

# openssl: gera o certificado autoassinado do HTTPS na primeira inicialização
RUN apk add --no-cache openssl

COPY nginx/http.conf /etc/nginx/conf.d/default.conf
COPY nginx/https.conf /etc/nginx/escriba/https.conf
COPY nginx/app.inc /etc/nginx/escriba/app.inc
COPY --chmod=755 docker/40-escriba-tls.sh /docker-entrypoint.d/40-escriba-tls.sh
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80 443

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/healthz >/dev/null 2>&1 || exit 1
