# PujaCampus · imagen Docker (Node.js 22 LTS)
FROM node:22-bookworm-slim

# Herramientas para compilar better-sqlite3 si no hay binario precompilado
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY src/package*.json ./
RUN npm ci --omit=dev
COPY src/ ./
RUN mkdir -p /app/data && chown -R node:node /app/data

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/app/data \
    UPLOAD_DIR=/app/data/uploads
VOLUME ["/app/data"]
EXPOSE 3000
# Docker comprueba cada 30 s que la aplicación responde
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER node
CMD ["node", "server.js"]
