FROM node:22-alpine

WORKDIR /app

COPY package.json server.json LICENSE README.md ./
COPY bin ./bin
COPY lib ./lib

RUN chown -R node:node /app
USER node

ENTRYPOINT ["node", "/app/bin/promptpack-mcp.js"]
