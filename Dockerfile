FROM node:24-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3333 \
    SCHEDULER=off \
    APP_TIMEZONE=America/Sao_Paulo

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# O SQLite fica em /data; monte um volume persistente no host.
ENV FAROL_DB_PATH=/data/farol.db
RUN mkdir -p /data

EXPOSE 3333

CMD ["npm", "start"]
