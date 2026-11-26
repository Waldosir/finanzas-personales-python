# Modelo de Base de Datos (Propuesta)

```mermaid
erDiagram

    usuario ||--o{ cuenta : "posee"
    cuenta ||--o{ movimiento : "registra"
    tipo_movimiento ||--o{ movimiento : "clasifica"
    movimiento |o--o| movimiento : "relacionado_con"

    usuario {
        int id PK
        varchar nombre
        varchar email UK "unico para iniciar sesion"
        varchar contrasena_hash
        timestamptz creado_en
    }

    cuenta {
        int id PK
        int usuario_id FK
        varchar nombre "UK compuesto con usuario_id"
        char moneda "ISO 4217 ej. MXN, USD"
        boolean activa "default true"
        timestamptz creado_en
    }

    tipo_movimiento {
        int id PK
        varchar nombre UK "entrada, salida, fuente_ingresos"
        smallint signo "+1 suma al saldo, -1 resta"
        boolean es_transferencia "true si mueve dinero entre cuentas"
        timestamptz creado_en
    }

    movimiento {
        int id PK
        int cuenta_id FK
        int tipo_movimiento_id FK
        int movimiento_relacionado_id FK "nullable, vincula entrada y salida"
        varchar descripcion
        decimal monto "NUMERIC(12,2), CHECK > 0"
        date fecha
        timestamptz creado_en
    }

```

## Notas de diseño (PostgreSQL)

- **Sin `usuario_id` en `movimiento`**: el dueño se obtiene a través de `cuenta`, evitando que un movimiento apunte a una cuenta de otro usuario.
- **Cálculo de saldo con `signo`**: al guardar `monto > 0` y definir `signo` (`+1` o `-1`) en `tipo_movimiento`, el saldo de cualquier cuenta es `SUM(movimiento.monto * tipo_movimiento.signo)`. Esto facilita agregar nuevos tipos en el futuro (como `prestamo`) sin cambiar la lógica base.
- **Relación entre cuentas (`entrada` / `salida`)**:
  - Un ingreso externo (`fuente_ingresos`) o un gasto externo (`salida`) deja `movimiento_relacionado_id` en `NULL`.
  - Un traspaso entre cuentas genera una `salida` en la cuenta origen y una `entrada` en la cuenta destino, vinculadas mediante `movimiento_relacionado_id`.
- **Restricciones sugeridas al crear el SQL**:
  - `UNIQUE (usuario_id, nombre)` en `cuenta`.
  - `CHECK (signo IN (1, -1))` en `tipo_movimiento`.
  - `CHECK (monto > 0)` en `movimiento`.
  - `CHECK (movimiento_relacionado_id IS NULL OR movimiento_relacionado_id <> id)` en `movimiento`.
