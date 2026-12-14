FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY client ./client
COPY public ./public

ENV NODE_ENV=production
EXPOSE 3001

CMD ["node", "server/index.js"]
