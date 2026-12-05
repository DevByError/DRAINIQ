#!/usr/bin/env bash
# Adds default_sni to the Caddyfile (browsers send no SNI for IP addresses) and reloads Caddy.
set -u
F=/etc/caddy/Caddyfile
grep -q default_sni $F || { cp $F $F.bak-sni; printf '{\n\tdefault_sni 175.145.235.188\n}\n' | cat - $F.bak-sni > $F; }
caddy validate --config $F --adapter caddyfile 2>&1 | tail -1
systemctl reload caddy && sleep 2
echo "--- TLS without SNI:"; echo | openssl s_client -connect 127.0.0.1:443 2>/dev/null | openssl x509 -noout -subject -issuer -enddate
curl -sk -o /dev/null -w "https via localhost -> HTTP %{http_code}\n" https://127.0.0.1/
ip -4 addr show | grep inet | grep -v 127.0.0.1
