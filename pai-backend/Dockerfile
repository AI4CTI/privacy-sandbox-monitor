
FROM node:18-alpine

WORKDIR /usr/src/app


COPY package*.json ./

RUN npm install --production

COPY . .

RUN mkdir -p /usr/src/app/data 

EXPOSE 3000

CMD ["npx", "pm2-runtime", "ecosystem.config.js"]
