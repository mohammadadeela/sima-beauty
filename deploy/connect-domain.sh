#!/usr/bin/env bash
# Connect a real domain to the Sima Beauty store on the shared VPS: nginx site + free HTTPS.
#
#   curl -fsSL https://raw.githubusercontent.com/mohammadadeela/sima-beauty/main/deploy/connect-domain.sh -o /root/sima-connect-domain.sh
#   sudo bash /root/sima-connect-domain.sh your-domain.com
#
# What it does, and nothing else:
#   1. Adds ONE nginx site (/etc/nginx/sites-available/sima-beauty) for the domain and www.
#      nginx is tested before every reload; if the test fails the change is undone, so
#      Lucerne and the other sites keep running untouched.
#   2. Gets a free Let's Encrypt certificate as soon as the domain points at this VPS.
#      If DNS is not live yet, a background job (systemd) waits and finishes by itself.
#   3. Moves the store onto the domain: https://domain is the main address, http and www
#      redirect to it, SITE_URL is updated for SEO, sign-in cookies become HTTPS-only and the
#      app listens on 127.0.0.1 only (nginx is the way in). .env is backed up first and put
#      back if the store does not come back healthy.
# It never touches the database, uploads, PM2, the firewall or the other sites.
# Progress: tail -f /var/log/sima-connect-domain.log
set -Eeuo pipefail

APP=/var/www/sima-beauty
ENV_FILE="$APP/.env"
SERVICE=sima-beauty.service
APP_PORT=5001
SITE=sima-beauty
AVAIL="/etc/nginx/sites-available/$SITE"
ENABLED="/etc/nginx/sites-enabled/$SITE"
ACME_ROOT=/var/www/sima-acme
SELF_COPY=/usr/local/sbin/sima-connect-domain.sh
LOG=/var/log/sima-connect-domain.log
BACKUPS=/root/sima-env-backups
CREDS=/root/sima-beauty-login.txt
MARK='# managed-by=sima-connect-domain'

log()  { printf '[Sima %s] %s\n' "$(date '+%F %T')" "$*"; }
fail() { log "STOPPED: $*"; exit 1; }

MODE='setup'
if [[ "${1:-}" == "--wait" ]]; then MODE='wait'; shift; fi
DOMAIN="$(printf '%s' "${1:-}" | tr '[:upper:]' '[:lower:]' | sed -E 's#^https?://##; s#/.*$##; s#^www\.##')"

[[ $EUID -eq 0 ]] || fail 'Run as root: sudo bash connect-domain.sh your-domain.com'
[[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || fail 'Give the domain, for example: sudo bash /root/sima-connect-domain.sh sima-beauty.shop'
UNIT="sima-domain-${DOMAIN//./-}"
SRC="$(readlink -f "${BASH_SOURCE[0]:-}" 2>/dev/null || true)"

touch "$LOG" && chmod 600 "$LOG"
exec > >(tee -a "$LOG") 2>&1
trap 'log "Error on line $LINENO. The other sites were not changed."' ERR

# ---------- preflight: only use what is already installed ----------
for bin in nginx certbot dig curl systemctl systemd-run sed grep install; do
  command -v "$bin" >/dev/null || fail "Missing $bin. Not installing packages on a shared server."
done
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE not found. Install the store first (deploy/install-vps.sh)."
systemctl cat "$SERVICE" >/dev/null 2>&1 || fail "$SERVICE not found. Install the store first."
if [[ -e "$AVAIL" ]] && ! grep -qF "$MARK" "$AVAIL"; then
  fail "$AVAIL exists and was not made by this script. Not touching it."
fi
if grep -RlsE "server_name[^;]*[[:space:]](www\.)?${DOMAIN//./\\.}([[:space:];]|$)" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null | grep -vxF "$ENABLED" | grep -q .; then
  fail "Another nginx site already uses $DOMAIN. Not touching it."
fi

PUBLIC_IP="$(curl -4 -fsS --max-time 10 https://api.ipify.org 2>/dev/null || true)"
if [[ ! "$PUBLIC_IP" =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then
  PUBLIC_IP="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "src") { print $(i + 1); exit }}' || true)"
fi
[[ "$PUBLIC_IP" =~ ^[0-9]+(\.[0-9]+){3}$ ]] || fail "Cannot find this server's public IP."

# ---------- nginx config ----------
acme_block() {
  cat <<EOF
    location ^~ /.well-known/acme-challenge/ {
        root $ACME_ROOT;
        default_type text/plain;
    }
EOF
}

proxy_block() {
  cat <<EOF
    client_max_body_size 125M;   # admin photo uploads (up to 10 photos of 12 MB)

    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
EOF
}

write_http_conf() {   # used until the certificate exists
  {
    echo "$MARK"
    echo "# Sima Beauty: $DOMAIN (plain HTTP until the certificate is issued)"
    echo "server {"
    echo "    listen 80;"
    echo "    listen [::]:80;"
    echo "    server_name $DOMAIN www.$DOMAIN;"
    echo
    acme_block
    echo
    proxy_block
    echo "}"
  } > "$1"
}

write_https_conf() {   # https://DOMAIN is the main address; http and www redirect to it
  local live="/etc/letsencrypt/live/$DOMAIN" tls
  tls="    ssl_certificate $live/fullchain.pem;"$'\n'"    ssl_certificate_key $live/privkey.pem;"$'\n'
  [[ -f /etc/letsencrypt/options-ssl-nginx.conf ]] && tls+="    include /etc/letsencrypt/options-ssl-nginx.conf;"$'\n'
  [[ -f /etc/letsencrypt/ssl-dhparams.pem ]] && tls+="    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;"$'\n'
  {
    echo "$MARK"
    echo "# Sima Beauty: https://$DOMAIN is the main address; http and www redirect to it."
    echo "server {"
    echo "    listen 80;"
    echo "    listen [::]:80;"
    echo "    server_name $DOMAIN www.$DOMAIN;"
    echo
    acme_block
    echo
    echo "    location / {"
    echo "        return 301 https://$DOMAIN\$request_uri;"
    echo "    }"
    echo "}"
    echo
    echo "server {"
    echo "    listen 443 ssl;"
    echo "    listen [::]:443 ssl;"
    echo "    server_name www.$DOMAIN;"
    printf '%s' "$tls"
    echo "    return 301 https://$DOMAIN\$request_uri;"
    echo "}"
    echo
    echo "server {"
    echo "    listen 443 ssl;"
    echo "    listen [::]:443 ssl;"
    echo "    server_name $DOMAIN;"
    printf '%s' "$tls"
    echo
    proxy_block
    echo "}"
  } > "$1"
}

install_conf() {   # $1 = writer; the old file stays if nginx rejects the new one
  local tmp had_old=0
  tmp="$(mktemp)" || return 1
  "$1" "$tmp" || return 1
  if [[ -f "$AVAIL" ]]; then cp -p "$AVAIL" "$AVAIL.prev" || return 1; had_old=1; fi
  install -m 644 "$tmp" "$AVAIL" || return 1
  rm -f "$tmp"
  ln -sfn "$AVAIL" "$ENABLED" || return 1
  if nginx -t; then
    systemctl reload nginx || return 1
    rm -f "$AVAIL.prev"
    return 0
  fi
  log 'nginx rejected the new config, so it was undone. nginx was not reloaded.'
  if [[ $had_old -eq 1 ]]; then mv -f "$AVAIL.prev" "$AVAIL"; else rm -f "$ENABLED" "$AVAIL"; fi
  return 1
}

# ---------- DNS ----------
points_here() {   # true when Google and Cloudflare DNS both send the domain and www to this VPS
  local host r ip
  for host in "$DOMAIN" "www.$DOMAIN"; do
    for r in 8.8.8.8 1.1.1.1; do
      ip="$(dig +short +time=3 +tries=2 "$host" A @"$r" 2>/dev/null | grep -E '^[0-9]+(\.[0-9]+){3}$' | tail -n1 || true)"
      [[ "$ip" == "$PUBLIC_IP" ]] || return 1
    done
  done
}

# ---------- the store's settings ----------
healthy() {
  local i
  for i in $(seq 1 30); do
    if curl -fsS --max-time 3 "http://127.0.0.1:$APP_PORT/api/health" 2>/dev/null | grep -q '"ok":true'; then return 0; fi
    sleep 2
  done
  return 1
}

set_env() {   # KEY value: replace the line, or add it
  if grep -q "^$1=" "$ENV_FILE"; then sed -i "s|^$1=.*|$1=$2|" "$ENV_FILE"; else printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"; fi
}

switch_app() {
  local backup owner
  install -d -m 700 "$BACKUPS"
  backup="$BACKUPS/env-$(date +%Y%m%d-%H%M%S)"
  owner="$(stat -c '%U:%G' "$ENV_FILE")"
  cp -p "$ENV_FILE" "$backup"
  chmod 600 "$backup"
  set_env SITE_URL "https://$DOMAIN"
  set_env HOST 127.0.0.1
  sed -i '/^INSECURE_COOKIES=/d' "$ENV_FILE"
  chown "$owner" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  systemctl restart "$SERVICE"
  if healthy; then
    log "Store restarted on https://$DOMAIN (old .env saved in $backup)."
    return 0
  fi
  log 'The store did not come back healthy, so the previous .env is being restored.'
  cp -p "$backup" "$ENV_FILE"
  chown "$owner" "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  systemctl restart "$SERVICE"
  healthy || true
  fail "Kept the old store settings. Look at: journalctl -u $SERVICE -n 80"
}

finish() {
  local ok=0 attempt
  log "Getting the HTTPS certificate for $DOMAIN and www.$DOMAIN ..."
  install -d -m 755 "$ACME_ROOT/.well-known/acme-challenge"
  for attempt in 1 2 3; do
    if certbot certonly --webroot -w "$ACME_ROOT" --cert-name "$DOMAIN" -d "$DOMAIN" -d "www.$DOMAIN" \
         --non-interactive --keep-until-expiring --deploy-hook 'systemctl reload nginx'; then
      ok=1
      break
    fi
    log "Certificate attempt $attempt of 3 failed."
    if [[ $attempt -lt 3 ]]; then sleep 600; fi
  done
  [[ $ok -eq 1 ]] || fail "No certificate yet. The store still works on http://$DOMAIN. Details are above in $LOG"

  install_conf write_https_conf || fail "nginx did not accept the HTTPS config. The store stays on http://$DOMAIN."
  switch_app

  if [[ -f "$CREDS" ]] && ! grep -qF "https://$DOMAIN" "$CREDS"; then
    printf 'Domain store: https://%s\nDomain admin: https://%s/admin\n' "$DOMAIN" "$DOMAIN" >> "$CREDS"
  fi
  if curl -fsS --max-time 10 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health" 2>/dev/null | grep -q '"ok":true'; then
    log "DONE: https://$DOMAIN is live; http and www redirect to it. Admin: https://$DOMAIN/admin"
  else
    fail "nginx answered unexpectedly on https://$DOMAIN. Check with: curl -I https://$DOMAIN"
  fi
}

# ---------- main ----------
case "$MODE" in
  setup)
    log "Connecting $DOMAIN to Sima Beauty (port $APP_PORT) on $PUBLIC_IP."
    [[ -f "$SRC" ]] || fail 'Download the script to a file first (see the top of this script), then run it with bash.'
    [[ "$SRC" == "$SELF_COPY" ]] || install -m 700 "$SRC" "$SELF_COPY"
    install -d -m 755 "$ACME_ROOT/.well-known/acme-challenge"
    if [[ -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]]; then
      log 'A certificate already exists, so the HTTPS setup is applied now.'
      finish
    else
      install_conf write_http_conf || fail 'nginx did not accept the new site. Nothing was changed.'
      log "nginx now sends http://$DOMAIN and http://www.$DOMAIN to the store."
      if points_here; then
        finish
      else
        log "Public DNS for $DOMAIN does not point to $PUBLIC_IP yet (a new domain can take minutes to a few hours)."
        systemctl stop "$UNIT" >/dev/null 2>&1 || true
        systemctl reset-failed "$UNIT" >/dev/null 2>&1 || true
        systemd-run --unit="$UNIT" --description="Sima Beauty: finish HTTPS for $DOMAIN once DNS is live" "$SELF_COPY" --wait "$DOMAIN" >/dev/null
        log "A background job ($UNIT) checks every 2 minutes and finishes HTTPS by itself. Follow it: tail -f $LOG"
      fi
    fi
    ;;
  wait)
    log "Background job: checking public DNS for $DOMAIN every 2 minutes, for up to 72 hours."
    for i in $(seq 1 2160); do
      if points_here; then
        log "DNS is live after about $(( (i - 1) * 2 )) minutes."
        finish
        exit 0
      fi
      sleep 120
    done
    fail "DNS for $DOMAIN did not point to $PUBLIC_IP within 72 hours. Check the A record, then run the script again."
    ;;
esac
