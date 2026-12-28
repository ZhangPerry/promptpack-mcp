FROM node:22-alpine

LABEL io.modelcontextprotocol.server.name="io.github.ZhangPerry/promptpack-mcp"
LABEL org.opencontainers.image.source="https://github.com/ZhangPerry/promptpack-mcp"

WORKDIR /app

COPY package.json server.json LICENSE README.md ./
COPY bin ./bin
COPY lib ./lib

RUN chown -R node:node /app
USER node

ENTRYPOINT ["node", "/app/bin/promptpack-mcp.js"]
