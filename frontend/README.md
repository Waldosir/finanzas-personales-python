# Frontend - Finanzas Personales (React + TypeScript + Vite)

Interfaz web para la gestión de finanzas personales conectada a la API REST en FastAPI (`backend/`), con soporte para **modo claro y modo oscuro**.

---

## Stack Tecnológico

- **Framework / Lenguaje:** React 19 + TypeScript
- **Build / Dev Server:** Vite 8
- **Estilos:** Tailwind CSS (con cambio dinámico Claro / Oscuro persistido en `localStorage`)
- **Enrutamiento:** React Router (`react-router-dom`)
- **Iconos:** Lucide React (`lucide-react`)
- **Linter:** Oxlint (`npm run lint`)

---

## Mapa de Páginas y Flujo de Navegación

```mermaid
flowchart TD
    Inicio(["Usuario entra a la app"]) --> CheckAuth{"¿Tiene JWT válido?"}

    CheckAuth -- "No" --> Login["/login — Iniciar Sesión"]
    Login <-- "Enlace" --> Register["/register — Crear Cuenta"]
    Register -- "POST /auth/register OK (redirige con aviso)" --> Login
    Login -- "POST /auth/login OK" --> Dashboard

    CheckAuth -- "Sí" --> Layout

    subgraph Layout ["AppLayout (Sidebar + Navbar + Toggle Claro/Oscuro)"]
        Dashboard["/ — Dashboard (Resumen mensual y patrimonio)"]
        Cuentas["/cuentas — Gestión de Cuentas"]
        Movimientos["/movimientos — Movimientos y Traspasos"]
        Perfil["/perfil — Perfil y Configuración"]
    end

    Dashboard <-- "Menú lateral" --> Cuentas
    Dashboard <-- "Menú lateral" --> Movimientos
    Dashboard <-- "Menú lateral" --> Perfil
    Cuentas -- "Clic en cuenta (filtra ?cuenta_id=X)" --> Movimientos
    Dashboard -- "Acceso rápido: + Movimiento / ⇄ Traspaso" --> Movimientos

    Perfil -- "Cerrar sesión o DELETE /usuarios/me" --> Login
    Layout -. "Respuesta 401 (JWT expirado)" .-> Login
```

### Detalle de las 6 páginas

| Ruta | Acceso | Propósito | Endpoints que consume |
| --- | --- | --- | --- |
| `/login` | Pública *(redirige a `/` si ya hay sesión)* | Inicio de sesión con usuario y contraseña | `POST /auth/login` |
| `/register` | Pública *(redirige a `/` si ya hay sesión)* | Registro de nuevo usuario (al terminar redirige a `/login` con mensaje de éxito) | `POST /auth/register` |
| `/` | Privada | Dashboard: 4 tarjetas KPI (Patrimonio Neto, Ingresos, Gastos y Flujo Neto) con selector de mes/año (o histórico), 2 gráficas circulares (Gastos por cuenta y Ahorros/saldos positivos por cuenta) y últimos movimientos | `GET /resumen`, `GET /cuentas`, `GET /movimientos` |
| `/cuentas` | Privada | Listar cuentas activas con su saldo (positivo/deuda), crear, renombrar y eliminar (mostrando aviso `409` si saldo `!= 0`) | `GET /cuentas`, `POST /cuentas`, `PATCH /cuentas/{id}`, `DELETE /cuentas/{id}` |
| `/movimientos` | Privada | Registrar Ingresos, Gastos y Traspasos entre cuentas; filtrar por cuenta, tipo y fechas; paginar (`limit`/`offset`) y borrar lógicamente | `GET /movimientos`, `POST /movimientos`, `POST /movimientos/traspaso`, `DELETE /movimientos/{id}`, `GET /cuentas` |
| `/perfil` | Privada | Ver perfil propio, cambiar tema (Claro/Oscuro), cerrar sesión y eliminar cuenta de usuario con confirmación | `GET /usuarios/me`, `DELETE /usuarios/me` |

---

## Estructura del Proyecto (`frontend/`)

```text
frontend/
├── .dockerignore             # Exclusiones para el contexto de build de Docker
├── .env.example              # Variable VITE_API_URL de ejemplo
├── .oxlintrc.json            # Configuración del linter Oxlint
├── Dockerfile                # Imagen multi-etapa (dev con Vite, build, prod con Nginx)
├── nginx.conf                # Configuración SPA y caché de assets para producción
├── index.html
├── package.json
├── vite.config.ts
└── src/
    ├── main.tsx              # Punto de entrada (ThemeProvider, AuthProvider, Router)
    ├── App.tsx               # Definición de rutas públicas y privadas
    ├── index.css             # Tailwind CSS y variables de tema
    ├── api/                  # Cliente HTTP (fetch + JWT + errores) y funciones por recurso
    │   ├── client.ts
    │   ├── auth.ts
    │   ├── cuentas.ts
    │   ├── movimientos.ts
    │   └── resumen.ts
    ├── types/                # Interfaces TypeScript sincronizadas con los schemas del backend
    ├── context/              # AuthContext (sesión/JWT) y ThemeContext (claro/oscuro)
    ├── hooks/                # Hooks personalizados (useAuth, useTheme)
    ├── utils/                # Utilidades de formato de moneda y fechas (format.ts)
    ├── components/           # AppLayout, RouteGuards, DonutChart, Modal, MovimientoFormModal, TraspasoFormModal, ThemeToggle
    └── pages/                # LoginPage, RegisterPage, DashboardPage, CuentasPage, MovimientosPage, PerfilPage
```

---

## Cómo ejecutar

### 1. Desarrollo local (Node.js 22+)

```bash
cd frontend
cp .env.example .env
npm ci
npm run dev
```

La aplicación quedará disponible en `http://localhost:5173` (requiere el backend corriendo en `VITE_API_URL`, por defecto `http://localhost:8000`).

### 2. Desarrollo con Docker Compose (stack completo)

Desde la raíz del repositorio:

```bash
docker compose -f docker-compose-dev.yml up --build
```

Levanta PostgreSQL, pgAdmin, el backend FastAPI y el frontend con *hot reload* en `http://localhost:5173`.

### 3. Imagen de producción (Nginx)

```bash
docker build -t finanzas-frontend --build-arg VITE_API_URL=http://localhost:8000 ./frontend
docker run --rm -p 8080:80 finanzas-frontend
```

### 4. Verificación (mismos pasos que el CI)

```bash
cd frontend
npm run lint   # Oxlint
npm run build  # TypeScript (tsc -b) + Vite build
```

---

## Plan de Desarrollo por Módulos

### Módulo 1: Base, Tailwind CSS, Tema Claro/Oscuro, Rutas y Cliente API
- [x] Instalar `tailwindcss`, `@tailwindcss/vite`, `react-router-dom` y `lucide-react`.
- [x] Configurar Tailwind CSS con soporte para clase `.dark` y `ThemeContext` (persistido en `localStorage` + preferencia del sistema).
- [x] Configurar `.env.example` (`VITE_API_URL=http://localhost:8000`) y cliente HTTP en `src/api/client.ts` (adjunta `Authorization: Bearer`, maneja errores y `401`).
- [x] Definir tipos TypeScript en `src/types/` alineados con el backend.
- [x] Crear `AppLayout` responsivo (sidebar en escritorio, menú móvil, botón Claro/Oscuro) y esqueleto de las 6 rutas.

### Módulo 2: Autenticación y Perfil
- [x] Implementar `AuthContext` (`token`, `usuario`, `login`, `register`, `logout`, verificación inicial con `GET /usuarios/me`).
- [x] Implementar `ProtectedRoute` y `PublicRoute`.
- [x] Construir `LoginPage`, `RegisterPage` y `PerfilPage` (con confirmación para `DELETE /usuarios/me`).

### Módulo 3: Dashboard y Resumen Financiero (`/`)
- [x] Conectar `GET /resumen` con selector de **Mes/Año** y opción **Histórico completo**.
- [x] Mostrar 4 tarjetas KPI (Patrimonio Neto, Ingresos, Gastos, Flujo Neto).
- [x] Agregar **2 gráficas circulares (donas)**:
  - **Gastos por cuenta** en el periodo seleccionado.
  - **Ahorros / saldos positivos por cuenta** (`saldo_actual > 0`), mostrando aparte las cuentas con deuda (`saldo_actual < 0`) si existen.
- [x] Mostrar resumen rápido de últimos movimientos.

### Módulo 4: Gestión de Cuentas (`/cuentas`)
- [x] Listado de cuentas activas con formato monetario (destacando saldos negativos/deudas).
- [x] Modales/formularios para crear y renombrar cuentas (mostrando error claro en `409` duplicado).
- [x] Borrado lógico con confirmación y manejo de error `409` si el saldo no es `0.00`.
- [x] Acceso directo desde cada cuenta hacia `/movimientos?cuenta_id={id}`.

### Módulo 5: Movimientos y Traspasos (`/movimientos`)
- [x] Formulario/modal para registrar **Ingreso** o **Gasto** (`POST /movimientos`).
- [x] Formulario/modal para registrar **Traspaso entre cuentas** (`POST /movimientos/traspaso`).
- [x] Filtros combinables (`cuenta_id`, `tipo`, `fecha_desde`, `fecha_hasta`) sincronizados con la URL.
- [x] Paginación (`limit`/`offset`) y borrado lógico con confirmación.

### Módulo 6: Pulido, Docker y GitHub Actions CI
- [x] Crear `frontend/Dockerfile` y servicio `frontend` en `docker-compose-dev.yml`.
- [x] Crear `.github/workflows/frontend-ci.yml` (`npm run lint` + `npm run build`).
