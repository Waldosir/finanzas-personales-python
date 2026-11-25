# Modelo de Base de Datos

```mermaid
erDiagram
    
    usuario ||--o{ cuenta : ""
    usuario ||--o{ movimiento : ""
    cuenta ||--o{ movimiento : ""
    tipo_movimiento ||--o{ movimiento : ""

    usuario {
        int id PK
        varchar nombre
        varchar contrasena_hash
        timestamp creado_en
    }

    cuenta {
        int id PK
        int usuario_id FK
        varchar nombre
        timestamp creado_en
    }

    tipo_movimiento {
        int id PK
        varchar nombre
        timestamp creado_en
    }

    movimiento {
        int id PK
        int usuario_id FK
        int cuenta_id FK
        int tipo_movimiento_id FK
        varchar nombre
        decimal monto
        date fecha
        timestamp creado_en


    }

```
