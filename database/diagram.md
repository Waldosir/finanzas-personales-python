# Modelo de Base de Datos

```mermaid
erDiagram

    usuario ||--o{ cuenta : ""
    usuario ||--o{ persona : ""
    cuenta ||--o{ movimiento : ""
    tipo_movimiento ||--o{ movimiento : ""
    persona ||--o{ prestamo : ""
    movimiento ||--o| prestamo : "origen"
    prestamo ||--o{ abono_prestamo : ""
    movimiento ||--o{ abono_prestamo : "pago"

    usuario {
        int id PK "NOT NULL"
        varchar nombre_usuario UK "VARCHAR(100) NOT NULL"
        varchar contrasena_hash "VARCHAR(255) NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    cuenta {
        int id PK "NOT NULL"
        int usuario_id FK "NOT NULL, ON DELETE RESTRICT"
        varchar nombre "VARCHAR(100) NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    tipo_movimiento {
        int id PK "NOT NULL"
        varchar nombre UK "VARCHAR(50) NOT NULL"
        smallint signo "NOT NULL, CHECK (signo IN (1, -1))"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    movimiento {
        int id PK "NOT NULL"
        int cuenta_id FK "NOT NULL, ON DELETE RESTRICT"
        int tipo_movimiento_id FK "NOT NULL, ON DELETE RESTRICT"
        varchar nombre "VARCHAR(255) NOT NULL"
        decimal monto "NUMERIC(12,2), CHECK > 0 NOT NULL"
        date fecha "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    persona {
        int id PK "NOT NULL"
        int usuario_id FK "NOT NULL, ON DELETE RESTRICT"
        varchar nombre "VARCHAR(100) NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    prestamo {
        int id PK "NOT NULL"
        int persona_id FK "NOT NULL, ON DELETE RESTRICT"
        int movimiento_id FK "NOT NULL, UNIQUE activo, ON DELETE RESTRICT"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    abono_prestamo {
        int id PK "NOT NULL"
        int prestamo_id FK "NOT NULL, ON DELETE RESTRICT"
        int movimiento_id FK "NOT NULL, ON DELETE RESTRICT"
        decimal monto "NUMERIC(12,2), CHECK > 0 NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

```

## Reglas de Integridad, Índices y Borrado Lógico (Soft Delete)

### 1. Llaves Foráneas e Índices (PostgreSQL)

- **Protección contra borrado físico (`ON DELETE RESTRICT`)**: Todas las `FK` usan `ON DELETE RESTRICT` para impedir que se ejecute un `DELETE` físico por accidente si existen registros dependientes, ya que todo el sistema utiliza borrado lógico (`esta_eliminado = TRUE`).
- **Índices en `FK`**: PostgreSQL no indexa automáticamente las llaves foráneas. Se mantienen índices para todas las relaciones:
  - `idx_cuenta_usuario_id` en `cuenta(usuario_id)`
  - `idx_movimiento_cuenta_id` en `movimiento(cuenta_id)`
  - `idx_movimiento_tipo_movimiento_id` en `movimiento(tipo_movimiento_id)`
  - `idx_persona_usuario_id` en `persona(usuario_id)`
  - `idx_prestamo_persona_id` en `prestamo(persona_id)`
  - `idx_abono_prestamo_prestamo_id` en `abono_prestamo(prestamo_id)`
  - `idx_abono_prestamo_movimiento_id` en `abono_prestamo(movimiento_id)`
- **Índices únicos parciales (`WHERE esta_eliminado = FALSE`)**:
  - `uq_prestamo_movimiento_activo` en `prestamo(movimiento_id)`: garantiza que un movimiento activo solo pueda respaldar un préstamo activo a la vez, pero permite volver a marcarlo como préstamo si antes se revirtió por error.
  - `uq_abono_prestamo_movimiento_activo` en `abono_prestamo(prestamo_id, movimiento_id)`: impide aplicar el mismo pago dos veces al mismo préstamo, mientras permite que **un solo movimiento** `pago_prestamo` se distribuya entre múltiples préstamos distintos.

### 2. Catálogo de `tipo_movimiento` y Cálculo de Saldos

- **Saldo real de una cuenta**: `SUM(movimiento.monto * tipo_movimiento.signo)` (filtrando `movimiento.esta_eliminado = FALSE`).
- **Saldo pendiente de un préstamo**: `movimiento_origen.monto - COALESCE(SUM(abono_prestamo.monto), 0)` (filtrando `abono_prestamo.esta_eliminado = FALSE`). Cuando llega a `0.00`, el préstamo está **saldado**.

| `nombre` | `signo` | Descripción de uso |
| :--- | :---: | :--- |
| **`ingreso`** | `+1` | Dinero que entra a la cuenta desde una fuente externa (sueldo, trabajo, excedente de pago de préstamo). |
| **`gasto`** | `-1` | Dinero que sale de la cuenta por una compra o pago propio (supermercado, servicios, etc.). |
| **`entrada_cuenta`** | `+1` | Dinero que entra a esta cuenta proveniente de otra cuenta propia (traspaso). |
| **`salida_cuenta`** | `-1` | Dinero que sale de esta cuenta hacia otra cuenta propia (traspaso). |
| **`prestamo_otorgado`** | `-1` | Dinero que sale de la cuenta (ej. tarjeta o efectivo) por un préstamo a una `persona`. Afecta el saldo real de la cuenta, pero **no** suma en `total_gastos` propios. |
| **`pago_prestamo`** | `+1` | Dinero que entra a cualquier cuenta cuando una `persona` abona o salda uno o varios préstamos. Afecta el saldo real de la cuenta destino, pero **no** suma en `total_ingresos` propios. |

### 3. Reglas de Borrado Lógico (`esta_eliminado = TRUE`)

Como el borrado siempre es lógico (`UPDATE ... SET esta_eliminado = TRUE`), `ON DELETE CASCADE` nativo de SQL no se dispara (ese solo actúa en `DELETE` físico). Estas reglas se aplican mediante **Triggers en PostgreSQL** (gestionados vía migraciones de **Alembic** en `backend/alembic/`):

1. **Borrado de `usuario` (`trg_soft_delete_usuario` — Cascada lógica)**:
   - Al marcar `usuario.esta_eliminado = TRUE`, se actualizan automáticamente en cascada todas sus cuentas (`cuenta`), movimientos (`movimiento`), personas (`persona`), préstamos (`prestamo`) y abonos (`abono_prestamo`).
2. **Borrado de `cuenta` (`trg_soft_delete_cuenta` — Validación de saldo 0 + Cascada lógica)**:
   - **Condición**: Una cuenta **no puede** marcarse con `esta_eliminado = TRUE` si su saldo actual es distinto de `0` (salvo cuando el borrado viene heredado del `usuario`).
   - **Cascada**: Al marcar la cuenta como eliminada, se marcan en cascada todos sus movimientos (lo cual a su vez dispara `trg_soft_delete_movimiento` para limpiar préstamos/abonos asociados).
3. **Borrado de `movimiento` (`trg_soft_delete_movimiento` — Integridad de préstamos y abonos)**:
   - Si el movimiento era un `pago_prestamo`, se marcan automáticamente en cascada sus filas en `abono_prestamo` (`esta_eliminado = TRUE`), restaurando el saldo pendiente de los préstamos afectados.
   - Si el movimiento era un `prestamo_otorgado` y el préstamo asociado aún tiene abonos activos (y el usuario sigue activo), se bloquea el borrado hasta que primero se eliminen esos abonos; si no tiene abonos (o el borrado viene del `usuario`), se marca `prestamo.esta_eliminado = TRUE`.
4. **Borrado de `persona` (Regla de negocio en servicio)**:
   - Solo se permite eliminar lógicamente una `persona` si la suma pendiente de todos sus préstamos activos es `0.00`. Al eliminarla se marcan `esta_eliminado = TRUE` sus préstamos históricos saldados sin alterar los movimientos contables de las cuentas.
