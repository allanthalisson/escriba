# Regras compartilhadas pelos servidores HTTP (80) e HTTPS (443). Incluído dentro de `server {}`.
# O app é 100% estático (roteamento por hash): não há proxy nem backend.

root /usr/share/nginx/html;
index index.html;

gzip on;
gzip_comp_level 5;
gzip_min_length 512;
gzip_vary on;
gzip_types
    text/plain text/css text/javascript application/javascript application/json
    application/manifest+json application/wasm image/svg+xml;

# Câmera liberada só para o próprio site.
add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header X-Frame-Options "SAMEORIGIN" always;

location = /healthz {
    access_log off;
    default_type text/plain;
    return 200 "ok\n";
}

# Porta pública do HTTPS (gravada na inicialização do contêiner); o app usa para sugerir o link.
location = /runtime.json {
    add_header Cache-Control "no-store";
    add_header X-Content-Type-Options "nosniff" always;
    default_type application/json;
    try_files $uri =404;
}

# Arquivos com hash no nome: cache longo e imutável.
location /assets/ {
    expires 1y;
    add_header Cache-Control "public, immutable";
    add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
    add_header X-Content-Type-Options "nosniff" always;
    try_files $uri =404;
}

# index.html nunca em cache, para o navegador pegar sempre o build novo.
location = /index.html {
    add_header Cache-Control "no-cache";
    add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;
    add_header X-Content-Type-Options "nosniff" always;
}

location / {
    try_files $uri $uri/ /index.html;
}
