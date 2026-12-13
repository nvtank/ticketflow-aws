FROM public.ecr.aws/docker/library/node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl && \
    curl -fsS https://truststore.pki.rds.amazonaws.com/ap-southeast-1/ap-southeast-1-bundle.pem -o /opt/rds.pem && \
    npm install -g pnpm@10.34.1
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG SITE
ENV NEXT_PUBLIC_REALTIME_URL=$SITE NEXT_PUBLIC_SITE_URL=$SITE
RUN pnpm install --frozen-lockfile && pnpm build && chown -R node:node apps/web/.next
ENV NODE_ENV=production NODE_EXTRA_CA_CERTS=/opt/rds.pem
USER node
CMD ["node","apps/api/dist/main.js"]
