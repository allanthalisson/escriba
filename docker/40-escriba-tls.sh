#!/bin/sh
# Executado pelo entrypoint da imagem do Nginx antes de subir o servidor.
#
# Gera (uma vez) um certificado autoassinado e liga o HTTPS na porta 443. Sem HTTPS o navegador
# não libera a câmera ao vivo quando o app é aberto por IP. Se algo falhar, o HTTP continua
# funcionando normalmente.
#
# Variáveis (todas opcionais):
#   TLS_HOSTS          nomes/IPs extras no certificado, ex.: IP:203.0.113.10,DNS:livros.exemplo.com
#   PUBLIC_HTTPS_PORT  porta publicada no host para a 443 (só para o app sugerir o link; padrão 8443)
set -eu

CERT_DIR=/etc/nginx/certs
CRT="$CERT_DIR/escriba.crt"
KEY="$CERT_DIR/escriba.key"
WEB=/usr/share/nginx/html
CONF=/etc/nginx/conf.d/https.conf

mkdir -p "$CERT_DIR"

if [ ! -s "$CRT" ] || [ ! -s "$KEY" ]; then
  SAN="DNS:localhost,IP:127.0.0.1"
  if [ -n "${TLS_HOSTS:-}" ]; then SAN="$SAN,${TLS_HOSTS}"; fi
  echo "escriba-tls: gerando certificado autoassinado ($SAN)"
  if ! openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
      -keyout "$KEY" -out "$CRT" -subj "/CN=escriba" \
      -addext "subjectAltName=$SAN" >/dev/null 2>&1; then
    echo "escriba-tls: nao foi possivel gerar o certificado (confira TLS_HOSTS); HTTPS desativado"
    rm -f "$CRT" "$KEY"
  fi
fi

if [ -s "$CRT" ] && [ -s "$KEY" ]; then
  cp /etc/nginx/escriba/https.conf "$CONF"
  PORT="${PUBLIC_HTTPS_PORT:-8443}"
  case "$PORT" in ''|*[!0-9]*) PORT=8443 ;; esac
  printf '{"httpsPort":%s}\n' "$PORT" > "$WEB/runtime.json"
  echo "escriba-tls: HTTPS ativo (porta 443 do contêiner, publicada como $PORT)"
else
  rm -f "$CONF" "$WEB/runtime.json"
fi
