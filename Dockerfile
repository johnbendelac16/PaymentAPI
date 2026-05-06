FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
# migrate.ts resolves migrations via __dirname — copy them into dist/db/migrations
COPY src/db/migrations ./dist/db/migrations
EXPOSE 3000
CMD ["node", "dist/server.js"]
