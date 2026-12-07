FROM node:lts-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY watchlist.json ./watchlist.json

CMD ["node", "src/watcher.js"]
