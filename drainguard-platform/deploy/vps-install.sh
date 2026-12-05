#!/usr/bin/env bash
# DrainGuard AI - install on the shared AlmaLinux VPS without Docker.
# Uses the existing MySQL (new database + user only), pm2 (like the other apps),
# localhost-only ports 8110 (API) and 3110 (dashboard), and Caddy on 80/443 for
# https://175.145.235.188 with a Let's Encrypt IP certificate.
# Expects /root/drainguard.env (copied from the laptop). Safe to re-run.
set -uo pipefail
LOG=/root/drainguard-install.log
exec > >(tee -a "$LOG") 2>&1
echo "=== DrainGuard install $(date -Is)"
IP=175.145.235.188; API_PORT=8110; WEB_PORT=3110; APP=/opt/drainguard; P=$APP/drainguard-platform
die() { echo "STOP: $*"; echo "=== INSTALL FAILED"; exit 1; }
[ -f /root/drainguard.env ] || die "/root/drainguard.env missing (run the scp step first)"
tr -d '\r' < /root/drainguard.env > /root/drainguard.env.lf && mv -f /root/drainguard.env.lf /root/drainguard.env
while IFS= read -r line; do   # read KEY=value lines literally (values may contain spaces and < >)
  [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
  export "${line%%=*}=${line#*=}"
done < /root/drainguard.env
export NVM_DIR=/root/.nvm; [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null
command -v node >/dev/null && command -v pm2 >/dev/null || die "node/pm2 not found"

echo "--- 1. ports"
for p in $API_PORT $WEB_PORT; do
  if ss -tln "( sport = :$p )" | tail -n +2 | grep -q . && ! pm2 jlist 2>/dev/null | grep -q "drainguard"; then die "port $p is in use"; fi
done
for p in 80 443; do ss -tlnp "( sport = :$p )" | tail -n +2 | grep -v caddy | grep -q . && die "port $p is used by another program"; done
echo "ports ok"

echo "--- 2. packages (python3.12, caddy)"
dnf install -y -q python3.12 python3.12-pip git >/dev/null || die "dnf python3.12 failed"
if ! command -v caddy >/dev/null; then
  dnf install -y -q 'dnf-command(copr)' >/dev/null && dnf copr enable -y @caddy/caddy epel-9-x86_64 >/dev/null && dnf install -y -q caddy >/dev/null || die "caddy install failed"
fi
caddy version

echo "--- 3. code"
if [ -d $APP/.git ]; then git -C $APP pull --ff-only || die "git pull failed"; else git clone -q https://github.com/DevByError/drainguard $APP || die "git clone failed"; fi
git -C $APP log --oneline -1
install -m 600 /root/drainguard.env $P/.env

echo "--- 4. MySQL database and user"
if [ -z "${MYSQL_ADMIN:-}" ]; then printf "MySQL admin user [root]: " > /dev/tty; read -r MYSQL_ADMIN < /dev/tty; fi; MYSQL_ADMIN=${MYSQL_ADMIN:-root}
if [ -z "${MYSQL_ROOT_PW:-}" ]; then printf "Password for MySQL user $MYSQL_ADMIN (typing is hidden): " > /dev/tty; read -rs MYSQL_ROOT_PW < /dev/tty; echo > /dev/tty; fi
export MYSQL_PWD="$MYSQL_ROOT_PW"
mysql -u"$MYSQL_ADMIN" -h127.0.0.1 -e "select 1" >/dev/null || die "MySQL login for $MYSQL_ADMIN not accepted"
mysql -u"$MYSQL_ADMIN" -h127.0.0.1 <<SQL || die "creating database failed (this MySQL user may lack CREATE USER / GRANT rights)"
CREATE DATABASE IF NOT EXISTS drainguard CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'drainguard'@'localhost' IDENTIFIED BY '${MYSQL_PASSWORD}';
CREATE USER IF NOT EXISTS 'drainguard'@'127.0.0.1' IDENTIFIED BY '${MYSQL_PASSWORD}';
ALTER USER 'drainguard'@'localhost' IDENTIFIED BY '${MYSQL_PASSWORD}';
ALTER USER 'drainguard'@'127.0.0.1' IDENTIFIED BY '${MYSQL_PASSWORD}';
GRANT ALL PRIVILEGES ON drainguard.* TO 'drainguard'@'localhost';
GRANT ALL PRIVILEGES ON drainguard.* TO 'drainguard'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL
unset MYSQL_PWD MYSQL_ROOT_PW
sed -i "/^MYSQL_ROOT_PW=/d;/^MYSQL_ADMIN=/d" /root/drainguard.env $P/.env   # do not keep the admin password on disk
echo "database drainguard ready (user drainguard, only this database)"

echo "--- 5. backend (port $API_PORT, localhost only)"
cd $P/backend
[ -x venv/bin/python ] || python3.12 -m venv venv || die "venv failed"
venv/bin/pip install -q --upgrade pip >/dev/null; venv/bin/pip install -q -r requirements.txt || die "pip install failed"
umask 077
cat > .env <<ENV
DATABASE_URL=mysql+pymysql://drainguard:${MYSQL_PASSWORD}@127.0.0.1:3306/drainguard
DEVICE_KEY=${DEVICE_KEY}
PUBLIC_URL=${PUBLIC_URL}
SITE_NAME=${SITE_NAME}
SITE_REGION=${SITE_REGION}
SITE_LAT=${SITE_LAT}
SITE_LON=${SITE_LON}
TELEGRAM_BOT_TOKEN=${TELEGRAM_BOT_TOKEN:-}
TELEGRAM_CHAT_ID=${TELEGRAM_CHAT_ID:-}
SMTP_HOST=${SMTP_HOST:-}
SMTP_PORT=${SMTP_PORT:-587}
SMTP_USER=${SMTP_USER:-}
SMTP_PASSWORD=${SMTP_PASSWORD:-}
SMTP_FROM=${SMTP_FROM:-}
ALERT_EMAIL_TO=${ALERT_EMAIL_TO:-}
WHATSAPP_PHONE=${WHATSAPP_PHONE:-}
WHATSAPP_APIKEY=${WHATSAPP_APIKEY:-}
ENV
umask 022
pm2 delete drainguard-api >/dev/null 2>&1
pm2 start $P/backend/venv/bin/uvicorn --name drainguard-api --cwd $P/backend --interpreter none -- app.main:app --host 127.0.0.1 --port $API_PORT --proxy-headers >/dev/null || die "pm2 start api failed"

echo "--- 6. dashboard (port $WEB_PORT, localhost only)"
cd $P/frontend
npm ci --no-audit --no-fund --loglevel=error || die "npm ci failed"
BACKEND_URL=http://127.0.0.1:$API_PORT npm run build > /root/drainguard-build.log 2>&1 || { tail -30 /root/drainguard-build.log; die "next build failed"; }
rm -rf .next/standalone/.next/static .next/standalone/public
cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
pm2 delete drainguard-web >/dev/null 2>&1
PORT=$WEB_PORT HOSTNAME=127.0.0.1 pm2 start $P/frontend/.next/standalone/server.js --name drainguard-web --cwd $P/frontend/.next/standalone >/dev/null || die "pm2 start web failed"
pm2 save >/dev/null
sleep 6
curl -fsS http://127.0.0.1:$API_PORT/api/overview | head -c 200 && echo || die "API not answering"
curl -fsS -o /dev/null -w "dashboard HTTP %{http_code}\n" http://127.0.0.1:$WEB_PORT/ || die "dashboard not answering"

echo "--- 7. Caddy HTTPS for $IP"
[ -f /etc/caddy/Caddyfile ] && [ ! -f /etc/caddy/Caddyfile.before-drainguard ] && cp /etc/caddy/Caddyfile /etc/caddy/Caddyfile.before-drainguard
cat > /etc/caddy/Caddyfile <<CADDY
# DrainGuard AI on the bare IP. Certificate: Let's Encrypt IP cert (6-day, auto-renewed).
{
	# Browsers send no SNI for an IP address and the server sits behind NAT, so
	# tell Caddy which certificate to use for SNI-less connections.
	default_sni $IP
}
$IP {
	tls {
		issuer acme {
			profile shortlived
		}
	}
	encode gzip
	reverse_proxy 127.0.0.1:$WEB_PORT
}
CADDY
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || die "Caddyfile invalid"
firewall-cmd -q --permanent --add-service=http; firewall-cmd -q --permanent --add-service=https; firewall-cmd -q --reload
systemctl enable -q caddy; systemctl restart caddy || die "caddy failed to start"
echo "waiting for the certificate..."
ok=0; for i in $(seq 1 30); do curl -fsS -o /dev/null https://$IP/ 2>/dev/null && { ok=1; break; }; sleep 4; done
if [ $ok = 1 ]; then curl -sS -o /dev/null -w "https://$IP -> HTTP %{http_code}\n" https://$IP/; echo | openssl s_client -connect $IP:443 2>/dev/null | openssl x509 -noout -issuer -enddate
else echo "HTTPS NOT READY YET - caddy log:"; journalctl -u caddy --no-pager -n 40 | cut -c1-300; fi

echo "--- 8. check"
cd $P/backend && MYSQL_PWD="$MYSQL_PASSWORD" mysql -udrainguard -h127.0.0.1 drainguard -e "show tables;"
pm2 ls | grep -E "drainguard|name"
echo "=== INSTALL DONE"
