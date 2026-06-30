FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci

FROM base AS dev
EXPOSE 3000
CMD ["npx", "ts-node-dev", "--respawn", "src/server.ts"]

FROM base AS builder
COPY . .
RUN npm run build

FROM node:22-alpine AS prod
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
EXPOSE 3000
CMD ["node", "dist/server.js"]
