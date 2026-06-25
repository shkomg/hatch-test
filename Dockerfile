FROM node:24-slim

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-workspace.yaml tsconfig.base.json eslint.config.mjs vitest.config.ts .nvmrc ./
COPY scripts ./scripts
COPY packages ./packages
COPY apps ./apps

RUN pnpm install && pnpm build

CMD ["node", "apps/api/dist/main.js"]