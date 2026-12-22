# Prépare le serveur web pour $DOMAIN (site statique, SPA). Sans effet si déjà fait.
# Le VPS utilise Caddy (HTTPS automatique) ; nginx est géré en secours.
set -euo pipefail
mkdir -p "$WEB_ROOT"

if systemctl is-active --quiet caddy; then
  CF=/etc/caddy/Caddyfile
  if ! grep -qE "^[[:space:]]*$DOMAIN([[:space:]]|,|\{|$)" "$CF"; then
    cp "$CF" "$CF.bak-$(date +%Y%m%d%H%M%S)"
    BACKUP=$(ls -t "$CF".bak-* | head -1)
    cat >> "$CF" <<CADDY

$DOMAIN {
	root * $WEB_ROOT
	encode zstd gzip
	header /assets/* Cache-Control "public, max-age=31536000, immutable"
	header /index.html Cache-Control "no-cache"
	try_files {path} /index.html
	file_server
}
CADDY
    if ! caddy validate --config "$CF" --adapter caddyfile; then
      cp "$BACKUP" "$CF"
      echo "Configuration Caddy invalide : fichier restauré, aucun changement." >&2
      exit 1
    fi
    systemctl reload caddy
    echo "Site $DOMAIN ajouté à Caddy."
  fi
  exit 0
fi

if systemctl is-active --quiet nginx; then
  CONF=/etc/nginx/sites-available/$DOMAIN
  if [ ! -f "$CONF" ]; then
    cat > "$CONF" <<NGINX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    root $WEB_ROOT;
    index index.html;
    location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; try_files \$uri =404; }
    location / { add_header Cache-Control "no-cache"; try_files \$uri /index.html; }
}
NGINX
    ln -sf "$CONF" /etc/nginx/sites-enabled/$DOMAIN
    nginx -t && systemctl reload nginx
  fi
  if ! [ -d /etc/letsencrypt/live/$DOMAIN ]; then
    command -v certbot >/dev/null || (apt-get update -qq && apt-get install -y -qq certbot python3-certbot-nginx)
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect
  fi
  exit 0
fi

echo "Ni Caddy ni nginx n'est actif sur ce VPS : configuration manuelle nécessaire." >&2
exit 1
