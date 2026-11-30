# Image commune aux microservices : docker build --build-arg SERVICE=catalog .
ARG SERVICE

# --- Étape 1 : compilation TypeScript ---
FROM node:26-alpine AS build
ARG SERVICE
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/messaging/package.json packages/messaging/
COPY services/catalog/package.json services/catalog/
COPY services/notification/package.json services/notification/
COPY services/fraud/package.json services/fraud/
RUN npm ci --ignore-scripts
COPY packages/messaging packages/messaging
COPY services/${SERVICE} services/${SERVICE}
RUN npm run build -w @collector/messaging -w @collector/${SERVICE}-service

# --- Étape 2 : image d'exécution, sans outils de build ni dépendances de développement ---
FROM node:26-alpine
ARG SERVICE
ENV NODE_ENV=production SERVICE=${SERVICE} PORT=3000
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/messaging/package.json packages/messaging/
COPY services/${SERVICE}/package.json services/${SERVICE}/
# Après l'installation, npm et Corepack sont supprimés : inutiles à l'exécution, ils embarquent
# leurs propres dépendances (et leurs vulnérabilités). Moins de logiciel = moins de surface d'attaque.
RUN npm ci --omit=dev --ignore-scripts -w @collector/${SERVICE}-service \
  && npm cache clean --force \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /root/.npm
COPY --from=build /app/packages/messaging/dist packages/messaging/dist
COPY --from=build /app/services/${SERVICE}/dist services/${SERVICE}/dist
# Utilisateur non privilégié fourni par l'image Node
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["sh", "-c", "exec node services/${SERVICE}/dist/main.js"]
