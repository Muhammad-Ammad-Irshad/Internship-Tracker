#!/bin/sh
set -eu

: "${DB_HOST:?DB_HOST is required}"
: "${DB_PORT:?DB_PORT is required}"
: "${DB_NAME:?DB_NAME is required}"
: "${DB_USER:?DB_USER is required}"
: "${DB_PASSWORD:?DB_PASSWORD is required}"

attempt=1
max_attempts="${DB_WAIT_ATTEMPTS:-60}"
until pg_isready -q -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME"; do
  if [ "$attempt" -ge "$max_attempts" ]; then
    echo "Database did not become ready after $max_attempts attempts." >&2
    exit 1
  fi
  echo "Waiting for database ($attempt/$max_attempts)..."
  sleep 2
  attempt=$((attempt + 1))
done

npx sequelize-cli db:migrate

if [ "${SEED_ON_START:-false}" = "true" ]; then
  npx sequelize-cli db:seed:all
fi

exec node src/server.js
