"""Esquema inicial (baseline equivalente a database/init.sql).

Revision ID: 001_esquema_inicial
Revises:
Create Date: 2026-12-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "001_esquema_inicial"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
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

        CREATE INDEX idx_cuenta_usuario_id ON cuenta(usuario_id);
        CREATE INDEX idx_movimiento_cuenta_id ON movimiento(cuenta_id);
        CREATE INDEX idx_movimiento_tipo_movimiento_id ON movimiento(tipo_movimiento_id);

        INSERT INTO tipo_movimiento (nombre, signo) VALUES
            ('ingreso', 1),
            ('gasto', -1),
            ('entrada_cuenta', 1),
            ('salida_cuenta', -1);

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
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DROP TRIGGER IF EXISTS trg_soft_delete_usuario ON usuario;
        DROP FUNCTION IF EXISTS fn_soft_delete_usuario();
        DROP TRIGGER IF EXISTS trg_soft_delete_cuenta ON cuenta;
        DROP FUNCTION IF EXISTS fn_soft_delete_cuenta();
        DROP TABLE IF EXISTS movimiento;
        DROP TABLE IF EXISTS tipo_movimiento;
        DROP TABLE IF EXISTS cuenta;
        DROP TABLE IF EXISTS usuario;
        """
    )
