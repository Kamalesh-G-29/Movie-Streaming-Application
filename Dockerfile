FROM node:20-alpine

WORKDIR /app

# Install backend dependencies first for layer caching
COPY backend/package*.json ./backend/
RUN npm ci --prefix backend --omit=dev

# Copy backend source and static frontend assets
COPY backend ./backend
COPY index.html logo.webp ./
COPY css ./css
COPY js ./js

ENV NODE_ENV=production \
    PORT=5000

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

USER node
CMD ["node", "--dns-result-order=verbatim", "backend/server.js"]
