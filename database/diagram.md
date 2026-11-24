## Modelo de Base de Datos

```mermaid
erDiagram
    usuario ||--o{ tipo_movimiento : realiza
    usuario ||--|| cuenta : tiene
    tipo_movimiento ||--|{ movimiento : contiene

    usuario {
        int id PK
        varchar nombre
        varchar contrasena_hash
        datetime creado_en
    }

    cuenta {
        int id PK
        int usuario_id FK
        varchar nombre
        varchar creado_en
    }

    tipo_movimiento {
        int id PK
        varchar nombre
        datetime creado_en
    }

    movimiento {
        int id PK
        int usuario_id FK
        int cuenta_id FK
        int tipo_movimiento_id FK
        varchar nombre
        decimal monto
        date fecha
        datetime creado_en


    }

```