# Prépare nginx pour $DOMAIN (site statique, SPA) et le certificat HTTPS. Sans effet si déjà fait.
set -euo pipefail
if ! systemctl is-active --quiet nginx; then
  echo "nginx n'est pas le serveur web actif sur ce VPS : arrêt, configuration manuelle nécessaire." >&2
  exit 1
fi
mkdir -p "$WEB_ROOT"
CONF=/etc/nginx/sites-available/$DOMAIN
if [ ! -f "$CONF" ]; then
  cat > "$CONF" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    root $WEB_ROOT;
    index index.html;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files \$uri =404;
    }
    location / {
        add_header Cache-Control "no-cache";
        try_files \$uri /index.html;
    }
}
NGINX
  ln -sf "$CONF" /etc/nginx/sites-enabled/$DOMAIN
  nginx -t && systemctl reload nginx
fi
if ! [ -d /etc/letsencrypt/live/$DOMAIN ]; then
  command -v certbot >/dev/null || (apt-get update -qq && apt-get install -y -qq certbot python3-certbot-nginx)
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect
fi
