# Multi-stage lightweight production container for Klarity
FROM node:20-slim AS runner

WORKDIR /app

# Install dependencies, build TypeScript, and prune devDependencies
COPY package.json package-lock.json tsconfig.json tsconfig.web.json ./
COPY apps/ ./apps/
RUN npm ci && npm run build && npm prune --omit=dev

# Copy remaining application files
COPY packages/ ./packages/
COPY data/ ./data/

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:4000/api/health', (r) => { process.exit(r.statusCode === 200 ? 0 : 1); }).on('error', () => process.exit(1));"

CMD ["node", "apps/gateway/dist/server.js"]
