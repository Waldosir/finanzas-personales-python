# Modelo de Base de Datos

```mermaid
erDiagram
    
    usuario ||--o{ cuenta : ""
    cuenta ||--o{ movimiento : ""
    tipo_movimiento ||--o{ movimiento : ""

    usuario {
        int id PK "NOT NULL"
        varchar nombre_usuario UK "NOT NULL"
        varchar contrasena_hash  "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    cuenta {
        int id PK "NOT NULL"
        int usuario_id FK "NOT NULL"
        varchar nombre "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"
    }

    tipo_movimiento {
        int id PK "NOT NULL"
        varchar nombre UK "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"

    }

    movimiento {
        int id PK "NOT NULL"
        int cuenta_id FK "NOT NULL"
        int tipo_movimiento_id FK "NOT NULL"
        varchar nombre "NOT NULL"
        decimal monto "NUMERIC (12,2), CHECK > 0 NOT NULL" 
        date fecha "NOT NULL"
        timestamptz creado_en "NOT NULL DEFAULT NOW()"
        boolean esta_eliminado "NOT NULL DEFAULT FALSE"


    }

```
