#!/usr/bin/env bash
# Sima Beauty: set the shop's admin account and turn on order emails.
#
#   sudo bash /var/www/sima-beauty/deploy/setup-admin-email.sh [shop-email]
#
# It asks for two secrets and never shows them on screen:
#   1. the password you want for the admin account
#   2. the Gmail APP PASSWORD of the shop's mailbox (16 letters from
#      https://myaccount.google.com/apppasswords, not the normal password)
# Then it writes them into .env, makes the shop email the only admin (the old
# admin account is deleted), restarts only Sima and sends a test email.
set -Eeuo pipefail

APP=/var/www/sima-beauty
NODE_HOME=/opt/sima-node-22
WEB_USER=simaweb
SERVICE=sima-beauty.service
CREDS=/root/sima-beauty-login.txt
SHOP_EMAIL="${1:-sima.beauty32@gmail.com}"

fail() { echo "[Sima] STOPPED: $*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || fail 'Run as root (sudo bash).'
[[ -f "$APP/.env" ]] || fail "$APP/.env not found. Install the site first."
[[ -f "$APP/server/set-admin.ts" && -f "$APP/server/mail-test.ts" ]] || fail 'This server has an older version of the site. Update it first (run the install-vps.sh command), then run this again.'
[[ -r /dev/tty ]] || fail 'This needs a real terminal so you can type the passwords.'
[[ "$SHOP_EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] || fail "\"$SHOP_EMAIL\" is not an email address."
export PATH="$NODE_HOME/bin:$PATH"

# Read a secret from the keyboard without echoing it.
ask_secret() { # $1 = prompt, result in $REPLY
  local value
  IFS= read -rs -p "$1" value < /dev/tty
  echo > /dev/tty
  REPLY="$value"
}
# A value is stored single-quoted in .env so characters like # or spaces stay intact.
check_plain() { [[ "$1" != *"'"* && "$1" != *$'\n'* && "$1" != *'\'* ]] || fail "$2 cannot contain a single quote or a backslash. Choose another one."; }

echo
echo "  Sima Beauty: admin account + order emails"
echo "  Shop email: $SHOP_EMAIL"
echo

ask_secret "  1/2  New admin password (8+ characters, hidden while you type): "
ADMIN_PASS="$REPLY"
[[ ${#ADMIN_PASS} -ge 8 ]] || fail 'The admin password must be at least 8 characters.'
check_plain "$ADMIN_PASS" 'The admin password'
ask_secret "       Type it again: "
[[ "$REPLY" == "$ADMIN_PASS" ]] || fail 'The two passwords are not the same. Nothing was changed.'

echo
echo "  The next one is the Gmail APP PASSWORD (16 letters) of $SHOP_EMAIL."
echo "  Not ready yet? Just press Enter: the admin is set now and you run this again later for the emails."
ask_secret "  2/2  Gmail app password (hidden while you type): "
MAIL_PASS="${REPLY//[[:space:]]/}"
if [[ -n "$MAIL_PASS" ]]; then
  check_plain "$MAIL_PASS" 'The app password'
  [[ ${#MAIL_PASS} -eq 16 ]] || echo "  Note: a Gmail app password is 16 letters; this one is ${#MAIL_PASS}. Trying it anyway."
fi

# Rewrite .env: drop the lines this script owns, then add the new ones.
ENV_FILE="$APP/.env"
BACKUP="$APP/.env.before-admin-email"
cp -p "$ENV_FILE" "$BACKUP"
chmod 600 "$BACKUP"
TMP="$(mktemp "$APP/.env.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
OWNED='^(ADMIN_EMAIL|ADMIN_PASSWORD)='
[[ -n "$MAIL_PASS" ]] && OWNED='^(ADMIN_EMAIL|ADMIN_PASSWORD|SMTP_USER|SMTP_PASS|ORDER_NOTIFY_EMAIL)='
grep -Ev "$OWNED" "$ENV_FILE" > "$TMP" || true
{
  printf "ADMIN_EMAIL=%s\n" "$SHOP_EMAIL"
  printf "ADMIN_PASSWORD='%s'\n" "$ADMIN_PASS"
  if [[ -n "$MAIL_PASS" ]]; then
    printf "SMTP_USER=%s\n" "$SHOP_EMAIL"
    printf "SMTP_PASS='%s'\n" "$MAIL_PASS"
    printf "ORDER_NOTIFY_EMAIL=%s\n" "$SHOP_EMAIL"
  fi
} >> "$TMP"
chown "$WEB_USER:$WEB_USER" "$TMP"
chmod 600 "$TMP"
mv "$TMP" "$ENV_FILE"
trap - EXIT
unset ADMIN_PASS MAIL_PASS REPLY

echo
echo "[Sima] Saved to .env. Setting the admin account..."
if ! ( cd "$APP" && runuser -u "$WEB_USER" -- env PATH="$PATH" npm run --silent set-admin -- --yes ); then
  mv "$BACKUP" "$ENV_FILE"
  fail 'The admin account could not be changed. Your old .env was put back; nothing else changed.'
fi
rm -f "$BACKUP"

# The saved login note pointed at the old admin; keep the file (the installer checks it) without any password in it.
if [[ -f "$CREDS" ]]; then
  SITE_LINE="$(grep -E '^SITE_URL=' "$ENV_FILE" | cut -d= -f2- | tr -d "'\"" || true)"
  printf 'Sima Beauty\nAdmin: %s/admin\nEmail: %s\nPassword: the one you chose in setup-admin-email.sh (also in %s)\n' "${SITE_LINE:-https://sima-beauty.shop}" "$SHOP_EMAIL" "$ENV_FILE" > "$CREDS"
  chmod 600 "$CREDS"
fi

echo "[Sima] Restarting only Sima so it reads the new settings..."
systemctl restart "$SERVICE"
PORT="$(grep -E '^PORT=' "$ENV_FILE" | cut -d= -f2 | tr -d "[:space:]'\"")"
PORT="${PORT:-5001}"
HEALTHY=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '"ok":true'; then HEALTHY=1; break; fi
  sleep 2
done
[[ "$HEALTHY" -eq 1 ]] || { journalctl -u "$SERVICE" -n 40 --no-pager >&2; fail 'Sima did not come back after the restart. See the log lines above.'; }

echo
if grep -q '^SMTP_PASS=' "$ENV_FILE"; then
  echo "[Sima] Sending a test email to $SHOP_EMAIL..."
  ( cd "$APP" && runuser -u "$WEB_USER" -- env PATH="$PATH" npm run --silent mail-test ) || echo "[Sima] The admin account is done, but the email is not working yet. Fix the app password and run this script again."
else
  echo "[Sima] Order emails are still off (no app password given). Run this script again when you have it."
fi

echo
echo "==============================================="
echo "  DONE"
echo "  Admin sign-in: $SHOP_EMAIL  (with the password you just typed)"
echo "  The old admin account was deleted."
echo "==============================================="
