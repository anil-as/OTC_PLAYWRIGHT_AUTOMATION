# Browser binaries are installed by the lockfile's Playwright version.
FROM node:24-bookworm-slim

ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --include=dev \
    && npx --no-install playwright install --with-deps chromium \
    && apt-get install -y --no-install-recommends xauth \
    && rm -rf /var/lib/apt/lists/* /root/.npm

COPY --chown=node:node src ./src
COPY --chown=node:node tests ./tests
COPY --chown=node:node scripts/healer ./scripts/healer
COPY --chown=node:node playwright.config.ts tsconfig.json ./
RUN mkdir -p test_results playwright_report \
    && chown node:node test_results playwright_report

USER node
# The default command is simulated-only; live transactions require explicit selection.
CMD ["npm", "run", "test_regression", "--", "--workers=2"]
