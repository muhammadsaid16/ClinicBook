FROM oven/bun:1-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM oven/bun:1-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Docker runtime uses PostgreSQL; local dev/tests stay on SQLite.
RUN cp prisma/schema.postgres.prisma prisma/schema.prisma && bunx prisma generate && bun run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# node_modules from the build stage already contains the generated Prisma client
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY package.json ./
EXPOSE 3000
# No migrations are committed yet, so db push creates/updates tables on boot.
CMD ["sh", "-c", "npx prisma db push && node dist/main.js"]
