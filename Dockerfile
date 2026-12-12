FROM node:22-bookworm-slim
WORKDIR /app
# Static open-source fonts are installed at build time, not fetched per chart.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates unzip \
    && rm -rf /var/lib/apt/lists/*
COPY package*.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build && npm run smoke:render
ENV NODE_ENV=production
EXPOSE 8787
CMD ["npm", "run", "server"]
