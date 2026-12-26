#!/bin/sh
# Build a copy of this checkout and serve it, so several builds can run at once.
# Usage: build.sh [port] [C2K_ENV]
PORT=${1:-5402}
ENV=${2:-production}
DIR=${TMPDIR:-/tmp}/parity-$PORT
mkdir -p "$DIR"
rsync -a --delete --exclude node_modules --exclude dist --exclude .astro --exclude .git ./ "$DIR/"
ln -sfn "$PWD/node_modules" "$DIR/node_modules"
cd "$DIR" || exit 1
C2K_ENV=$ENV node_modules/.bin/astro build > build.log 2>&1 || { tail -40 build.log; exit 1; }
lsof -ti "tcp:$PORT" -sTCP:LISTEN | xargs kill 2>/dev/null
sleep 0.3
C2K_ENV=$ENV HOST=127.0.0.1 PORT=$PORT nohup node ./dist/server/entry.mjs > server.log 2>&1 &
sleep 1
