FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY deploy/server.mjs ./deploy/server.mjs
EXPOSE 8080
USER node
CMD ["node", "deploy/server.mjs"]
