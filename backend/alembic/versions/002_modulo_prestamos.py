"""Agregar módulo de préstamos: personas, prestamos, abono_prestamo, tipos y triggers.

Revision ID: 002_modulo_prestamos
Revises: 001_esquema_inicial
Create Date: 2026-12-29
"""

from collections.abc import Sequence

from alembic import op

revision: str = "002_modulo_prestamos"
down_revision: str | Sequence[str] | None = "001_esquema_inicial"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        -- 1. Nuevos tipos en el catálogo tipo_movimiento
        INSERT INTO tipo_movimiento (nombre, signo) VALUES
            ('prestamo_otorgado', -1),
            ('pago_prestamo', 1)
        ON CONFLICT (nombre) DO NOTHING;

        -- 2. Tabla catálogo de personas por usuario
        CREATE TABLE persona (
            id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            usuario_id INT NOT NULL REFERENCES usuario(id) ON DELETE RESTRICT,
            nombre VARCHAR(100) NOT NULL,
            creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
        );

        -- 3. Tabla de préstamos (respaldados 1-a-1 por un movimiento prestamo_otorgado)
        CREATE TABLE prestamo (
            id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            persona_id INT NOT NULL REFERENCES persona(id) ON DELETE RESTRICT,
            movimiento_id INT NOT NULL REFERENCES movimiento(id) ON DELETE RESTRICT,
            creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
        );

        -- 4. Tabla de abonos (1 movimiento pago_prestamo puede repartirse en N préstamos)
        CREATE TABLE abono_prestamo (
            id INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            prestamo_id INT NOT NULL REFERENCES prestamo(id) ON DELETE RESTRICT,
            movimiento_id INT NOT NULL REFERENCES movimiento(id) ON DELETE RESTRICT,
            monto NUMERIC(12, 2) NOT NULL CHECK (monto > 0),
            creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            esta_eliminado BOOLEAN NOT NULL DEFAULT FALSE
        );

        -- 5. Índices para llaves foráneas y unicidad parcial sobre registros activos
        CREATE INDEX idx_persona_usuario_id ON persona(usuario_id);
        CREATE INDEX idx_prestamo_persona_id ON prestamo(persona_id);
        CREATE UNIQUE INDEX uq_prestamo_movimiento_activo
            ON prestamo(movimiento_id)
            WHERE esta_eliminado = FALSE;

        CREATE INDEX idx_abono_prestamo_prestamo_id ON abono_prestamo(prestamo_id);
        CREATE INDEX idx_abono_prestamo_movimiento_id ON abono_prestamo(movimiento_id);
        CREATE UNIQUE INDEX uq_abono_prestamo_movimiento_activo
            ON abono_prestamo(prestamo_id, movimiento_id)
            WHERE esta_eliminado = FALSE;

        -- 6. Trigger de borrado lógico en movimiento (mantiene integridad con préstamos y abonos)
        CREATE OR REPLACE FUNCTION fn_soft_delete_movimiento()
        RETURNS TRIGGER AS $$
        DECLARE
            v_usuario_eliminado BOOLEAN;
            v_prestamo_id INT;
            v_abonos_activos INT;
        BEGIN
            IF OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE THEN
                SELECT u.esta_eliminado INTO v_usuario_eliminado
                FROM cuenta c
                JOIN usuario u ON c.usuario_id = u.id
                WHERE c.id = NEW.cuenta_id;

                -- Si el movimiento es origen de un préstamo activo
                SELECT id INTO v_prestamo_id
                FROM prestamo
                WHERE movimiento_id = NEW.id
                  AND esta_eliminado = FALSE;

                IF v_prestamo_id IS NOT NULL THEN
                    IF NOT COALESCE(v_usuario_eliminado, FALSE) THEN
                        SELECT COUNT(*) INTO v_abonos_activos
                        FROM abono_prestamo
                        WHERE prestamo_id = v_prestamo_id
                          AND esta_eliminado = FALSE;

                        IF v_abonos_activos > 0 THEN
                            RAISE EXCEPTION 'No se puede eliminar el movimiento de préstamo (id=%) porque tiene abonos activos.', NEW.id;
                        END IF;
                    END IF;

                    UPDATE prestamo
                    SET esta_eliminado = TRUE
                    WHERE id = v_prestamo_id
                      AND esta_eliminado = FALSE;
                END IF;

                -- Si el movimiento respaldaba abonos (pago_prestamo), se desactivan en cascada
                UPDATE abono_prestamo
                SET esta_eliminado = TRUE
                WHERE movimiento_id = NEW.id
                  AND esta_eliminado = FALSE;
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER trg_soft_delete_movimiento
        BEFORE UPDATE OF esta_eliminado ON movimiento
        FOR EACH ROW
        WHEN (OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE)
        EXECUTE FUNCTION fn_soft_delete_movimiento();

        -- 7. Actualizar cascada lógica de usuario para incluir personas, préstamos y abonos
        CREATE OR REPLACE FUNCTION fn_soft_delete_usuario()
        RETURNS TRIGGER AS $$
        BEGIN
            IF OLD.esta_eliminado = FALSE AND NEW.esta_eliminado = TRUE THEN
                UPDATE abono_prestamo
                SET esta_eliminado = TRUE
                WHERE prestamo_id IN (
                    SELECT pr.id
                    FROM prestamo pr
                    JOIN persona pe ON pr.persona_id = pe.id
                    WHERE pe.usuario_id = NEW.id
                )
                  AND esta_eliminado = FALSE;

                UPDATE prestamo
                SET esta_eliminado = TRUE
                WHERE persona_id IN (
                    SELECT id FROM persona WHERE usuario_id = NEW.id
                )
                  AND esta_eliminado = FALSE;

                UPDATE persona
                SET esta_eliminado = TRUE
                WHERE usuario_id = NEW.id
                  AND esta_eliminado = FALSE;

                UPDATE cuenta
                SET esta_eliminado = TRUE
                WHERE usuario_id = NEW.id
                  AND esta_eliminado = FALSE;
            END IF;

            RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;
        """
    )


def downgrade() -> None:
    op.execute(
        """
        -- Restaurar fn_soft_delete_usuario original (sin tablas de préstamos)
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

        DROP TRIGGER IF EXISTS trg_soft_delete_movimiento ON movimiento;
        DROP FUNCTION IF EXISTS fn_soft_delete_movimiento();

        DROP TABLE IF EXISTS abono_prestamo;
        DROP TABLE IF EXISTS prestamo;
        DROP TABLE IF EXISTS persona;

        DELETE FROM tipo_movimiento
        WHERE nombre IN ('prestamo_otorgado', 'pago_prestamo');
        """
    )
