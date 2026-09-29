# syntax=docker/dockerfile:1
# ---- build: install all deps, build widget + dashboard + API ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/widget/package.json packages/widget/
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

# ---- runtime: only compiled output and production deps ----
FROM node:22-alpine
ENV NODE_ENV=production PORT=8787
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/public apps/api/public
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=build /app/packages/widget/dist packages/widget/dist
COPY --from=build /app/data data
RUN mkdir -p .data && chown node:node .data
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:8787/health || exit 1
CMD ["node", "apps/api/dist/index.js"]
