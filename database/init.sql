-- =============================================================================
-- Inicialización de Base de Datos: Finanzas Personales
-- Motor: PostgreSQL
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Tablas
-- -----------------------------------------------------------------------------

CREATE TABLE usuario (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre_usuario VARCHAR(100) NOT NULL UNIQUE,
    contrasena_hash VARCHAR(255) NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE cuenta (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id INT NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
    nombre VARCHAR(100) NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE tipo_movimiento (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL UNIQUE,
    signo SMALLINT NOT NULL CHECK (signo IN (1, -1)),
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE movimiento (
    id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cuenta_id INT NOT NULL REFERENCES cuenta(id) ON DELETE RESTRICT,
    tipo_movimiento_id INT NOT NULL REFERENCES tipo_movimiento(id) ON DELETE RESTRICT,
    nombre VARCHAR(255) NOT NULL,
    monto NUMERIC(12, 2) NOT NULL CHECK (monto > 0),
    fecha DATE NOT NULL,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
);

-- -----------------------------------------------------------------------------
-- 2. Índices para Llaves Foráneas
-- -----------------------------------------------------------------------------

CREATE INDEX idx_cuenta_usuario_id ON cuenta(usuario_id);
CREATE INDEX idx_movimiento_cuenta_id ON movimiento(cuenta_id);
CREATE INDEX idx_movimiento_tipo_movimiento_id ON movimiento(tipo_movimiento_id);

-- -----------------------------------------------------------------------------
-- 3. Catálogo Base de Tipos de Movimiento
-- -----------------------------------------------------------------------------

INSERT INTO tipo_movimiento (nombre, signo) VALUES
    ('ingreso', 1),
    ('gasto', -1),
    ('entrada_cuenta', 1),
    ('salida_cuenta', -1);

-- -----------------------------------------------------------------------------
-- 4. Funciones y Triggers para Borrado Lógico (Soft Delete)
-- -----------------------------------------------------------------------------

-- 4.1 Borrado lógico de cuenta:
--     - Si se borra individualmente (el usuario dueño sigue activo), valida que
--       el saldo de sus movimientos activos sea exactamente 0.
--     - Si el usuario dueño ya fue marcado como eliminado, omite la restricción
--       de saldo 0 para permitir la cascada total del usuario.
--     - Al marcar la cuenta como eliminada, marca en cascada todos sus movimientos.
CREATE OR REPLACE FUNCTION fn_soft_delete_cuenta()
RETURNS TRIGGER AS $$
DECLARE
    v_usuario_eliminado BOOLEAN;
    v_saldo_actual NUMERIC(12, 2);
BEGIN
    IF OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE THEN
        SELECT esta_eliminado INTO v_usuario_eliminado
        FROM usuario
        WHERE id = NEW.usuario_id;

        IF NOT COALESCE(v_usuario_eliminado, FALSE) THEN
            SELECT COALESCE(SUM(m.monto * tm.signo), 0) INTO v_saldo_actual
            FROM movimiento m
            JOIN tipo_movimiento tm ON m.tipo_movimiento_id = tm.id
            WHERE m.cuenta_id = NEW.id
              AND m.esta_eliminado = FALSE;

            IF v_saldo_actual <> 0 THEN
                RAISE EXCEPTION 'No se puede eliminar la cuenta (id=%) porque su saldo actual (%) no es 0.', NEW.id, v_saldo_actual;
            END IF;
        END IF;

        UPDATE movimiento
        SET esta_eliminado = TRUE
        WHERE cuenta_id = NEW.id
          AND esta_eliminado = FALSE;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_soft_delete_cuenta
BEFORE UPDATE OF esta_eliminado ON cuenta
FOR EACH ROW
WHEN (OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE)
EXECUTE FUNCTION fn_soft_delete_cuenta();

-- 4.2 Borrado lógico de usuario:
--     - Al marcar un usuario como eliminado, marca en cascada todas sus cuentas
--       como eliminadas (lo cual a su vez dispara trg_soft_delete_cuenta y
--       marca todos los movimientos como eliminados sin restricción de saldo).
CREATE OR REPLACE FUNCTION fn_soft_delete_usuario()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE THEN
        UPDATE cuenta
        SET esta_eliminado = TRUE
        WHERE usuario_id = NEW.id
          AND esta_eliminado = FALSE;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_soft_delete_usuario
AFTER UPDATE OF esta_eliminado ON usuario
FOR EACH ROW
WHEN (OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE)
EXECUTE FUNCTION fn_soft_delete_usuario();

COMMIT;
