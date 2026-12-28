# Step 1: build the website.
FROM node:24-slim AS website
WORKDIR /app
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci --workspace client --ignore-scripts --no-audit --no-fund
COPY client client
RUN npm run build --workspace client

# Step 2: the image that runs. It has the server, its packages and the built website, and nothing else.
FROM node:24-slim
# Prisma needs openssl to apply migrations.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY client/package.json client/
COPY server/package.json server/prisma.config.ts server/
COPY server/prisma server/prisma
RUN npm ci --workspace server --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server/src server/src
COPY server/scripts/start.sh server/scripts/make-admin.ts server/scripts/
COPY --from=website /app/client/dist client/dist
RUN mkdir -p server/.data && chown node:node server/.data
# Do not run as the all-powerful root user.
USER node
WORKDIR /app/server
CMD ["sh", "scripts/start.sh"]
