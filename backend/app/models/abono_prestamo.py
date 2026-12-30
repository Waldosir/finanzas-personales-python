from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Numeric,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.movimiento import Movimiento
    from app.models.prestamo import Prestamo


class AbonoPrestamo(Base):
    """Modelo ORM para la tabla 'abono_prestamo' (aplicación de un pago a uno o varios préstamos)."""

    __tablename__ = "abono_prestamo"
    __table_args__ = (
        CheckConstraint("monto > 0", name="abono_prestamo_monto_check"),
        Index(
            "uq_abono_prestamo_movimiento_activo",
            "prestamo_id",
            "movimiento_id",
            unique=True,
            postgresql_where=text("esta_eliminado = FALSE"),
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        Identity(always=True),
        primary_key=True,
    )
    prestamo_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("prestamo.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    movimiento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("movimiento.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    monto: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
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

    prestamo: Mapped["Prestamo"] = relationship(
        "Prestamo",
        back_populates="abonos",
    )
    movimiento: Mapped["Movimiento"] = relationship(
        "Movimiento",
        back_populates="abonos_prestamo",
    )
