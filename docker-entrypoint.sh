#!/bin/sh
set -e
node_modules/.bin/prisma migrate deploy
node_modules/.bin/tsx prisma/seed.ts
exec node_modules/.bin/next start -H 0.0.0.0 -p 3000
