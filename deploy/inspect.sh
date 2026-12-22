# Lecture seule : décrit le serveur web en place.
set +e
echo "== OS"; lsb_release -ds 2>/dev/null
echo "== Ports 80/443"; ss -ltnp | grep -E ':(80|443)\b'
echo "== Services web"; for s in nginx apache2 caddy traefik; do systemctl is-active --quiet $s && echo "$s actif"; done
echo "== Docker"; command -v docker >/dev/null && docker ps --format '{{.Names}} {{.Image}} {{.Ports}}'
echo "== nginx sites"; ls -la /etc/nginx/sites-enabled 2>/dev/null; grep -rh server_name /etc/nginx/sites-enabled 2>/dev/null
echo "== certbot"; command -v certbot && certbot certificates 2>/dev/null | grep -E 'Domains|Expiry'
echo "== /var/www"; ls /var/www 2>/dev/null
