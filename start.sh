#!/bin/sh
set -e

echo "🔄 Running Prisma DB push..."
node node_modules/prisma/build/index.js db push --skip-generate

echo "🌱 Running seed..."
node prisma/seed.js || echo "⚠️ Seed skipped (maybe already seeded)"

echo "🧹 Running 3-layer KPI classification & duplicate cleanup..."
node prisma/migrate-kpi-layers.js || echo "⚠️ KPI layer migration skipped"

echo "🚀 Starting server..."
exec node server.js
