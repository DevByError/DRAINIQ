#!/usr/bin/env bash
# Read-only look at the VPS before deploying. Changes nothing.
echo "== system"; uname -a; . /etc/os-release 2>/dev/null && echo "$PRETTY_NAME"; nproc; free -h | head -2; df -h / | tail -1
echo "== docker"; docker --version 2>&1; docker compose version 2>&1
echo "== containers"; docker ps -a --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}' 2>&1
echo "== compose projects"; docker compose ls -a 2>&1
echo "== listening ports"; ss -tlnp 2>&1
echo "== web servers"; for s in nginx apache2 httpd caddy traefik; do systemctl is-active $s 2>/dev/null | sed "s/^/$s: /"; done
ls /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null
grep -RhoE 'listen[^;]*;|server_name[^;]*;' /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | sort | uniq -c
ls /etc/caddy 2>/dev/null && grep -vE '^\s*#' /etc/caddy/Caddyfile 2>/dev/null | grep -E '^\S.*\{' 
echo "== certificates"; certbot --version 2>&1; ls /etc/letsencrypt/live 2>/dev/null; ls ~/.acme.sh 2>/dev/null | head
echo "== firewall"; ufw status 2>&1 | head -30; firewall-cmd --list-all 2>/dev/null | head -20
echo "== mysql"; systemctl is-active mysql mariadb 2>/dev/null
echo "== target dir"; ls -la /opt/drainguard 2>&1 | head -5
echo "== SURVEY DONE"
