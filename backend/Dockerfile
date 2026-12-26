FROM denoland/deno:alpine-2.9.10
WORKDIR /app
COPY khoi-dong.sh ./
COPY src ./src
RUN deno cache src/index.ts && mkdir -p /data/files && chown -R deno:deno /data /deno-dir
USER deno
EXPOSE 8000
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD wget -qO- http://127.0.0.1:8000/api/health >/dev/null || exit 1
CMD ["sh", "khoi-dong.sh"]
