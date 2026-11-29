# Modelo de Base de Datos

```mermaid
erDiagram
    
    usuario ||--o{ cuenta : ""
    cuenta ||--o{ movimiento : ""
    tipo_movimiento ||--o{ movimiento : ""

    usuario {
        int id PK "NOT NULL"
        varchar nombre_usuario UK "VARCHAR(100) NOT NULL"
        varchar contrasena_hash  "VARCHAR(255) NOT NULL"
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
        decimal monto "NUMERIC (12,2), CHECK > 0 NOT NULL" 
        date fecha "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"


    }

```

## Reglas de Integridad, Índices y Borrado Lógico (Soft Delete)

### 1. Llaves Foráneas e Índices (PostgreSQL)

- **Protección contra borrado físico (`ON DELETE RESTRICT`)**: Todas las `FK` usan `ON DELETE RESTRICT` para impedir que se ejecute un `DELETE` físico por accidente si existen registros dependientes, ya que todo el sistema utiliza borrado lógico (`esta_eliminado = TRUE`).
- **Índices en `FK`**: PostgreSQL no indexa automáticamente las llaves foráneas. En el `.sql` de inicialización se deben incluir:
  - `CREATE INDEX idx_cuenta_usuario_id ON cuenta(usuario_id);`
  - `CREATE INDEX idx_movimiento_cuenta_id ON movimiento(cuenta_id);`
  - `CREATE INDEX idx_movimiento_tipo_movimiento_id ON movimiento(tipo_movimiento_id);`

### 2. Catálogo de `tipo_movimiento` y Cálculo de Saldo

El saldo de una cuenta se calcula multiplicando el monto de sus movimientos activos por el `signo` de su tipo:
`SUM(movimiento.monto * tipo_movimiento.signo)` (filtrando `movimiento.esta_eliminado = FALSE`).

| `nombre` | `signo` | Descripción de uso |
| :--- | :---: | :--- |
| **`ingreso`** | `+1` | Dinero que entra a la cuenta desde una fuente externa (sueldo, trabajo, regalo). |
| **`gasto`** | `-1` | Dinero que sale de la cuenta por un pago o compra externa (supermercado, servicios, etc.). |
| **`entrada_cuenta`** | `+1` | Dinero que entra a esta cuenta proveniente de otra cuenta propia (traspaso). |
| **`salida_cuenta`** | `-1` | Dinero que sale de esta cuenta hacia otra cuenta propia (traspaso). |

### 3. Reglas de Borrado Lógico (`esta_eliminado = TRUE`)

Como el borrado siempre es lógico (`UPDATE ... SET esta_eliminado = TRUE`), `ON DELETE CASCADE` nativo de SQL no se dispara (ese solo actúa en `DELETE` físico). Estas reglas se aplican mediante **Triggers en PostgreSQL** (o en la capa de servicio en Python dentro de una transacción):

1. **Borrado de `usuario` (Cascada lógica)**:
   - Al marcar `usuario.esta_eliminado = TRUE`, se actualizan automáticamente en cascada todas sus cuentas (`cuenta.esta_eliminado = TRUE`) y todos los movimientos de esas cuentas (`movimiento.esta_eliminado = TRUE`).
2. **Borrado de `cuenta` (Validación de saldo 0 + Cascada lógica)**:
   - **Condición**: Una cuenta **no puede** marcarse con `esta_eliminado = TRUE` si su saldo actual (`SUM(movimiento.monto * tipo_movimiento.signo)` de sus movimientos activos con `esta_eliminado = FALSE`) es distinto de `0`.
   - **Cascada**: Si el saldo es `0` (o si el borrado viene heredado por el borrado del `usuario`), se permite marcar `cuenta.esta_eliminado = TRUE` y automáticamente se marcan todos sus movimientos como `movimiento.esta_eliminado = TRUE`.
