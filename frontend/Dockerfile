# Etapa 1: Desarrollo con Vite (Node 22 slim con glibc para binarios nativos de Tailwind v4 y Rolldown)
FROM node:22-slim AS dev

WORKDIR /app

# Instalar dependencias primero para aprovechar la caché de capas de Docker
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173"]

# Etapa 2: Compilación de producción
FROM dev AS build

ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# Etapa 3: Servidor estático Nginx listo para producción
FROM nginx:1.27-alpine AS prod

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
