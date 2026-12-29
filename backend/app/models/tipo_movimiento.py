from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Identity,
    Integer,
    SmallInteger,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.movimiento import Movimiento


class TipoMovimientoNombre(StrEnum):
    """Nombres base del catálogo 'tipo_movimiento'."""

    INGRESO = "ingreso"
    GASTO = "gasto"
    ENTRADA_CUENTA = "entrada_cuenta"
    SALIDA_CUENTA = "salida_cuenta"
    PRESTAMO_OTORGADO = "prestamo_otorgado"
    PAGO_PRESTAMO = "pago_prestamo"


class TipoMovimiento(Base):
    """Modelo ORM para el catálogo 'tipo_movimiento'."""

    __tablename__ = "tipo_movimiento"
    __table_args__ = (
        CheckConstraint("signo IN (1, -1)", name="tipo_movimiento_signo_check"),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        Identity(always=True),
        primary_key=True,
    )
    nombre: Mapped[str] = mapped_column(
        String(50),
        unique=True,
        nullable=False,
    )
    signo: Mapped[int] = mapped_column(
        SmallInteger,
        nullable=False,
    )
    creado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    esta_eliminado: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=text("FALSE"),
        nullable=False,
    )

    movimientos: Mapped[list["Movimiento"]] = relationship(
        "Movimiento",
        back_populates="tipo_movimiento",
    )
