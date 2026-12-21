FROM node:22-alpine AS production-dependencies

WORKDIR /app
RUN apk add --no-cache --virtual .build-dependencies python3 make g++
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /app

RUN apk add --no-cache libstdc++ postgresql-client \
  && addgroup -S app \
  && adduser -S app -G app \
  && mkdir -p /app/uploads/cvs /app/uploads/snapshots \
  && chown -R app:app /app/uploads

COPY --from=production-dependencies --chown=app:app /app/node_modules ./node_modules
COPY --chown=app:app package.json package-lock.json ./
COPY --chown=app:app .sequelizerc ./
COPY --chown=app:app src ./src
COPY --chown=app:app docker-entrypoint.sh ./

RUN chmod 0555 /app/docker-entrypoint.sh

USER app
EXPOSE 3000
ENTRYPOINT ["/app/docker-entrypoint.sh"]
