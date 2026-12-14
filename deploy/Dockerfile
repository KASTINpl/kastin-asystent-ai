FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit
COPY . .
RUN npm run build

FROM node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend ./backend
COPY --from=build /app/core ./core
COPY --from=build /app/scripts/add-user.mjs /app/scripts/user-role.mjs /app/scripts/openapi.mjs ./scripts/
COPY --from=build /app/build/self-host ./build/self-host
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
CMD ["node","backend/server.ts"]
