FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --no-audit --maxsockets=6 --fetch-retry-mintimeout=2000 --fetch-retries=3

FROM deps AS migrate
COPY prisma.config.ts ./
COPY prisma ./prisma
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]

FROM deps AS build
COPY prisma.config.ts nest-cli.json tsconfig*.json ./
COPY prisma ./prisma
COPY src ./src
RUN ./node_modules/.bin/prisma generate && npm run build
RUN --mount=type=cache,target=/root/.npm npm prune --omit=dev --ignore-scripts --offline --no-audit

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3002 TZ=Asia/Ho_Chi_Minh
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3002
CMD ["node", "dist/main.js"]
