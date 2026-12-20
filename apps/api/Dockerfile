FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci --include=dev --no-audit

RUN npm run build -w @portfolio/api

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/web/package.json ./apps/web/
COPY --from=build /app/packages/content/package.json ./packages/content/
COPY --from=build /app/packages/types/package.json ./packages/types/
COPY --from=build /app/packages/types/dist ./packages/types/dist
RUN npm ci --workspace=@portfolio/api --workspace=@portfolio/types --omit=dev --no-audit
COPY --from=build /app/apps/api/dist ./apps/api/dist
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
