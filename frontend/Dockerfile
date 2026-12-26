# Dựng web thành tệp tĩnh rồi phục vụ bằng Caddy
FROM node:22-alpine AS dung
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_URL=/api
ARG VITE_HR_EMAIL VITE_CHAT_URL VITE_ASSISTANT_URL
ENV VITE_API_URL=$VITE_API_URL VITE_HR_EMAIL=$VITE_HR_EMAIL VITE_CHAT_URL=$VITE_CHAT_URL VITE_ASSISTANT_URL=$VITE_ASSISTANT_URL
RUN npm run build

FROM caddy:2
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=dung /app/dist /srv
HEALTHCHECK --interval=5s --timeout=3s CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
