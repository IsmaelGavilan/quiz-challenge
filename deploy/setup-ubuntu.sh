#!/usr/bin/env bash
# Prepara un Ubuntu de Lightsail (4 GB) para servir Quiz Challenge.
# Uso, dentro del proyecto:
#   sudo bash deploy/setup-ubuntu.sh
#   sudo bash deploy/setup-ubuntu.sh quizmab.com
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecútalo con sudo."
  exit 1
fi

DOMAIN="${1:-quizmab.com}"
DOMAIN="${DOMAIN#https://}"
DOMAIN="${DOMAIN#http://}"
DOMAIN="${DOMAIN%/}"
if [[ ! "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo "Uso: sudo bash deploy/setup-ubuntu.sh quizmab.com"
  exit 1
fi

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
SOURCE=$(cd "$SCRIPT_DIR/.." && pwd)
TARGET=/opt/quiz-challenge

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl gnupg nginx postgresql postgresql-contrib certbot python3-certbot-nginx rsync openssl
PG_VERSION=$(sudo -u postgres psql -tAc "SHOW server_version" | tr -d '[:space:]')
if [[ "$PG_VERSION" != 16.* ]]; then
  echo "Hace falta PostgreSQL 16 (esta máquina tiene ${PG_VERSION}). Crea la instancia con Ubuntu 24.04."
  exit 1
fi

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v)" != v22.* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if [[ "$SOURCE" != "$TARGET" ]]; then
  mkdir -p "$TARGET"
  rsync -a --delete \
    --exclude node_modules \
    --exclude dist \
    --exclude server/node_modules \
    --exclude server/.env \
    --exclude .env \
    "$SOURCE/" "$TARGET/"
fi

if ! id quizapp >/dev/null 2>&1; then
  useradd --system --home "$TARGET" --shell /usr/sbin/nologin quizapp
fi
chown -R quizapp:quizapp "$TARGET"

if [[ ! -f "$TARGET/server/.env" ]]; then
  DB_PASS=$(openssl rand -hex 24)
  COOKIE=$(openssl rand -hex 32)
  PEPPER=$(openssl rand -hex 32)
  umask 077
  cat > "$TARGET/server/.env" <<EOF
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://quiz:${DB_PASS}@127.0.0.1:5432/quiz_challenge
CLIENT_ORIGIN=https://${DOMAIN}
COOKIE_SECRET=${COOKIE}
RECOVERY_CODE_PEPPER=${PEPPER}
TRUSTED_PROXIES=127.0.0.1,::1
EOF
  chown quizapp:quizapp "$TARGET/server/.env"
  chmod 600 "$TARGET/server/.env"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'quiz') THEN
    CREATE ROLE quiz LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE quiz WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'quiz_challenge'" | grep -q 1; then
    sudo -u postgres createdb -O quiz quiz_challenge
  fi
else
  echo "server/.env ya existe. Mantengo la base y los secretos."
fi

cd "$TARGET"
sudo -u quizapp npm ci --prefix "$TARGET"
sudo -u quizapp npm run build --prefix "$TARGET"
sudo -u quizapp npm ci --prefix "$TARGET/server"
sudo -u quizapp npx --prefix "$TARGET/server" prisma generate --schema "$TARGET/server/prisma/schema.prisma"

run_as_app() {
  sudo -u quizapp bash -c "set -a; source '$TARGET/server/.env'; set +a; cd '$1'; $2"
}

run_as_app "$TARGET/server" "npx prisma migrate deploy"
if ! run_as_app "$TARGET/server" "npx tsx src/scripts/importDepartmentQuestions.ts"; then
  QUESTION_COUNT=$(sudo -u postgres psql -d quiz_challenge -tAc 'SELECT COUNT(*) FROM "Question"' | tr -d '[:space:]')
  if [[ "$QUESTION_COUNT" == "0" ]]; then
    echo "No se han podido cargar las preguntas."
    exit 1
  fi
  echo "No he vuelto a cargar las preguntas: ya hay partidas o la final está en marcha. Se mantienen las que hay."
fi

mkdir -p /var/www/quiz-challenge
rsync -a --delete "$TARGET/dist/" /var/www/quiz-challenge/
chown -R www-data:www-data /var/www/quiz-challenge

sed "s/QUIZ_DOMAIN/${DOMAIN}/g" "$TARGET/deploy/nginx/quiz-challenge.conf" > /etc/nginx/sites-available/quiz-challenge
ln -sfn /etc/nginx/sites-available/quiz-challenge /etc/nginx/sites-enabled/quiz-challenge
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

cp "$TARGET/deploy/quiz-challenge.service" /etc/systemd/system/quiz-challenge.service
systemctl daemon-reload
systemctl enable quiz-challenge
systemctl restart quiz-challenge

if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw --force enable
fi

if ! certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email --redirect; then
  echo
  echo "El certificado todavía no está. Cuando el dominio apunte a la IP de esta máquina:"
  echo "  sudo certbot --nginx -d ${DOMAIN} --redirect"
  echo "Hasta entonces el inicio de sesión no se guarda, porque la página tiene que ir por https."
fi

echo
echo "Página: https://${DOMAIN}"
echo "El registro queda abierto y la clasificatoria cerrada. Ábrela en Administración, Eventos, cuando toque jugar."
echo
echo "Crea el administrador una sola vez, en esta máquina:"
echo "  cd ${TARGET}/server"
echo "  sudo -u quizapp bash -c 'set -a; source .env; set +a; npm run admin:init'"
echo
echo "En el panel de Lightsail, abre los puertos 80 y 443 de esta instancia."
