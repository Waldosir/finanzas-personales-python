# Backend - Finanzas Personales (Python)

API REST para la gestión de finanzas personales (usuarios, cuentas, movimientos de ingresos/gastos y traspasos entre cuentas), conectada a PostgreSQL.

---

## Stack Tecnológico

- **Lenguaje:** Python 3.13 (administrado con `uv`, con fallback a 3.12 si fuera necesario)
- **Gestor de paquetes y entorno:** `uv` (`pyproject.toml`)
- **Framework Web:** FastAPI
- **ORM / Base de Datos:** SQLAlchemy 2.0 + `psycopg` (PostgreSQL)
- **Validación y Configuración:** Pydantic v2 + `pydantic-settings`
- **Seguridad y Autenticación:** `pwdlib` (hash de contraseñas) + `PyJWT` (tokens JWT)
- **Testing:** `pytest` + `httpx` (contra PostgreSQL en Docker usando transacciones con *rollback* por test para validar también los triggers en PL/pgSQL de `database/init.sql`)

---

## Estructura del Proyecto (`backend/`)

```text
finanzas-personales-python/
├── .env-db-example            # Variables de entorno de ejemplo para PostgreSQL / pgAdmin
├── .env-backend-example       # Variables de entorno de ejemplo para el Backend
└── backend/
    ├── README.md              # Hoja de ruta, arquitectura y módulos del backend
    ├── pyproject.toml         # Dependencias y configuración de uv / pytest
    ├── app/
    │   ├── __init__.py
    │   ├── main.py            # Punto de entrada de la aplicación FastAPI
    │   ├── core/
    │   │   ├── config.py      # Configuración y lectura de variables de entorno (.env-backend)
    │   │   ├── database.py    # Motor SQLAlchemy, sesión y dependencia get_db
    │   │   └── security.py    # Hashing de contraseñas y manejo de JWT
    │   ├── models/            # Modelos ORM (Usuario, Cuenta, TipoMovimiento, Movimiento)
    │   ├── schemas/           # Esquemas Pydantic (Request / Response)
    │   ├── services/          # Lógica de negocio y reglas financieras
    │   └── routers/           # Endpoints HTTP (/health, /auth, /usuarios, /cuentas, /movimientos, /resumen)
    └── tests/
        ├── conftest.py        # Fixtures de pytest (sesión de BD con rollback y TestClient)
        ├── test_health.py
        ├── test_auth.py
        ├── test_cuentas.py
        ├── test_movimientos.py
        ├── test_traspasos.py
        └── test_resumen.py
```

---

## Plan de Desarrollo por Módulos (Híbrido: Base + TDD)

Cada módulo se completa y verifica con sus tests en verde antes de hacer commit.

### Módulo 1: Infraestructura Base, Conexión a BD y Modelos ORM *(Desarrollo → Test)*
- [x] Inicializar `backend/` con `uv` (`pyproject.toml` y `.venv`).
- [x] Configurar lectura de variables de entorno (`core/config.py`) y conexión a PostgreSQL (`core/database.py`).
- [x] Mapear las 4 tablas definidas en `database/init.sql`:
  - `usuario`
  - `cuenta`
  - `tipo_movimiento`
  - `movimiento`
- [x] Crear endpoint `GET /health` que verifique el estado de la API y la conexión con PostgreSQL.
- [x] Configurar `tests/conftest.py` con aislamiento transaccional (*rollback* automático al finalizar cada test).
- [x] **Tests (`tests/test_health.py`):**
  - Verificar que `GET /health` responde `200 OK`.
  - Verificar que el catálogo `tipo_movimiento` en la BD contiene los 4 tipos base (`ingreso`, `gasto`, `entrada_cuenta`, `salida_cuenta`) con sus signos (`1`, `-1`).

---

### Módulo 2: Usuarios y Autenticación JWT *(Test → Desarrollo / TDD)*
- [x] **Tests primero (`tests/test_auth.py`):**
  - Registrar un usuario nuevo (`POST /auth/register`) y comprobar que `contrasena_hash` no es texto plano.
  - Rechazar registro con `nombre_usuario` duplicado (`409 Conflict` / `400 Bad Request`).
  - Iniciar sesión (`POST /auth/login`) con credenciales válidas y obtener un token JWT.
  - Rechazar login con contraseña incorrecta o usuario inexistente (`401 Unauthorized`).
  - Consultar perfil propio autenticado (`GET /usuarios/me`).
  - Realizar borrado lógico del usuario (`DELETE /usuarios/me` → `esta_eliminado = TRUE`) y verificar que ya no puede autenticarse ni usar su token.
- [x] **Desarrollo:**
  - Implementar utilidades en `core/security.py` (hash/verificación de contraseña y creación/lectura de JWT).
  - Implementar esquemas, servicio y routers `/auth` y `/usuarios`.

---

### Módulo 3: Cuentas y Cálculo de Saldo *(Test → Desarrollo / TDD)*
- [x] **Tests primero (`tests/test_cuentas.py`):**
  - Crear cuenta asociada al usuario autenticado (`POST /cuentas`).
  - Rechazar creación o renombrado de cuenta si el mismo usuario ya tiene otra cuenta activa (`esta_eliminado = FALSE`) con el mismo nombre.
  - Permitir reutilizar el nombre de una cuenta si la anterior del mismo usuario fue eliminada lógicamente (`esta_eliminado = TRUE`).
  - Listar únicamente las cuentas activas (`esta_eliminado = FALSE`) pertenecientes al usuario autenticado (`GET /cuentas`).
  - Verificar aislamiento entre usuarios (un usuario no puede ver, editar ni borrar cuentas de otro usuario).
  - Consultar detalle de una cuenta (`GET /cuentas/{id}`) incluyendo su `saldo_actual` calculado (`0.00` al inicio).
  - Actualizar nombre de una cuenta (`PATCH /cuentas/{id}`).
  - Borrar lógicamente una cuenta con saldo `0.00` (`DELETE /cuentas/{id}` → `esta_eliminado = TRUE`).
- [x] **Desarrollo:**
  - Implementar esquemas, servicio de cuentas (con cálculo `SUM(movimiento.monto * tipo_movimiento.signo)`) y router `/cuentas`.

---

### Módulo 4: Movimientos (Ingresos y Gastos) + Reglas de Integridad *(Test → Desarrollo / TDD)*
- [x] **Tests primero (`tests/test_movimientos.py`):**
  - Registrar un `ingreso` y un `gasto` sobre una cuenta propia y verificar que el `saldo_actual` de la cuenta refleja la suma algebraica exacta.
  - Rechazar movimientos con `monto <= 0` (`422 Unprocessable Entity`).
  - Rechazar movimientos sobre cuentas eliminadas o que pertenezcan a otro usuario.
  - Listar y filtrar movimientos de una cuenta (solo `esta_eliminado = FALSE`).
  - Borrar lógicamente un movimiento (`DELETE /movimientos/{id}`) y comprobar que el saldo de la cuenta se recalcula sin tomarlo en cuenta.
  - **Validación de Triggers de PostgreSQL (`database/init.sql`):**
    - Intentar borrar una cuenta con `saldo_actual != 0` → el trigger `trg_soft_delete_cuenta` lo impide y la API responde con error claro (`400` / `409`).
    - Borrar una cuenta cuyo saldo regresó a `0.00` (ej. ingreso de `100` y gasto de `100`) → comprobar que la cuenta y sus movimientos quedan con `esta_eliminado = TRUE`.
    - Borrar un usuario que tiene cuentas con `saldo_actual != 0` → comprobar que el trigger `trg_soft_delete_usuario` marca como eliminados al usuario, sus cuentas y todos sus movimientos en cascada.
- [x] **Desarrollo:**
  - Implementar esquemas, servicio de movimientos, manejo de excepciones de triggers SQL y router `/movimientos`.

---

### Módulo 5: Traspasos entre Cuentas Propias *(Test → Desarrollo / TDD)*
- [x] **Tests primero (`tests/test_traspasos.py`):**
  - Realizar un traspaso (`POST /movimientos/traspaso`) desde `cuenta_origen_id` hacia `cuenta_destino_id` por un monto dado.
  - Comprobar que se crean atómicamente dos movimientos en la misma transacción:
    - Uno con tipo `salida_cuenta` (`signo = -1`) en la cuenta origen.
    - Uno con tipo `entrada_cuenta` (`signo = +1`) en la cuenta destino.
  - Verificar que el saldo de la cuenta origen disminuye y el de la cuenta destino aumenta en la misma proporción.
  - Rechazar traspaso si `cuenta_origen_id == cuenta_destino_id`.
  - Rechazar traspaso si alguna de las dos cuentas está eliminada o no pertenece al usuario autenticado.
- [x] **Desarrollo:**
  - Implementar servicio transaccional de traspasos y endpoint en `/movimientos/traspaso`.

---

### Módulo 6: Pulido del Backend (CORS, Paginación y Resumen Financiero) *(Test → Desarrollo / TDD)*
- [x] **CORS configurable:**
  - Variable obligatoria `CORS_ORIGINS` en `core/config.py` / `.env-backend-example` y `CORSMiddleware` en `main.py`.
  - Pruebas de preflight `OPTIONS` en `tests/test_health.py` (origen permitido vs. bloqueado).
- [x] **Paginación en `GET /movimientos`:**
  - Query params `limit` (`1..100`, default `50`) y `offset` (`>= 0`, default `0`) con pruebas en `tests/test_movimientos.py`.
- [x] **Resumen financiero (`GET /resumen`):**
  - `patrimonio_neto`, `total_ingresos`, `total_gastos`, `flujo_neto` y `cantidad_cuentas`, excluyendo traspasos internos del flujo y con filtros por mes (`anio` + `mes`) o rango (`fecha_desde` + `fecha_hasta`).
  - Pruebas completas en `tests/test_resumen.py` (incluyendo año bisiesto y validaciones `422`).

---

## Reglas de Negocio Definidas

1. **Nombres de cuentas únicos por usuario activo:**
   - Un mismo usuario **no puede** tener dos cuentas activas (`esta_eliminado = FALSE`) con el mismo nombre (comparación sin distinguir mayúsculas/minúsculas y recortando espacios). Si una cuenta fue eliminada lógicamente, el usuario sí puede volver a usar ese nombre en una cuenta nueva.
2. **Saldos negativos permitidos (Soporte para Tarjetas de Crédito y Deudas):**
   - El saldo de cualquier cuenta (`SUM(movimiento.monto * tipo_movimiento.signo)`) puede ser positivo, cero o negativo.
   - Esto permite manejar tanto cuentas de efectivo/débito como tarjetas de crédito sin modificar el esquema SQL, y coincide con la validación del trigger `trg_soft_delete_cuenta` (`v_saldo_actual <> 0`), el cual exige que la cuenta esté completamente saldada (`0.00`, ni saldo a favor ni deuda) antes de poder eliminarse.
