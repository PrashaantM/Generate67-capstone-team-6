# ─── Stage: base ─────────────────────────────────────────────────────────────
# Install dependencies once; shared by all subsequent stages.
# node:22-alpine keeps the image small (~150 MB) while matching the LTS release.
FROM node:22-alpine AS base

WORKDIR /app

# Copy manifests first so Docker can cache the npm ci layer independently
# of source changes — rebuilds only when package*.json changes.
COPY package*.json ./
RUN npm ci --prefer-offline

# ─── Stage: development ───────────────────────────────────────────────────────
# Runs the Vite dev server with Hot Module Replacement (HMR).
# Source is mounted via docker-compose volume, so no COPY needed here.
FROM base AS development

EXPOSE 5173

# --host 0.0.0.0 binds to all interfaces so the container port is reachable
# from the host machine through the published port mapping.
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0"]

# ─── Stage: builder ───────────────────────────────────────────────────────────
# Compiles the React app into static assets ready for a web server.
FROM base AS builder

COPY . .
RUN npm run build

# ─── Stage: production ────────────────────────────────────────────────────────
# Lightweight nginx image serves the compiled static bundle.
# This stage is used by CI/CD — not the default for local dev.
FROM nginx:1.27-alpine AS production

COPY --from=builder /app/dist /usr/share/nginx/html

# Health endpoint lets load balancers verify the container is alive.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost/ || exit 1

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
