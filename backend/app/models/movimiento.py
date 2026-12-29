from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Identity,
    Integer,
    Numeric,
    String,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.abono_prestamo import AbonoPrestamo
    from app.models.cuenta import Cuenta
    from app.models.prestamo import Prestamo
    from app.models.tipo_movimiento import TipoMovimiento


class Movimiento(Base):
    """Modelo ORM para la tabla 'movimiento'."""

    __tablename__ = "movimiento"
    __table_args__ = (
        CheckConstraint("monto > 0", name="movimiento_monto_check"),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        Identity(always=True),
        primary_key=True,
    )
    cuenta_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("cuenta.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    tipo_movimiento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("tipo_movimiento.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    nombre: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )
    monto: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        nullable=False,
    )
    fecha: Mapped[date] = mapped_column(
        Date,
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

    cuenta: Mapped["Cuenta"] = relationship(
        "Cuenta",
        back_populates="movimientos",
    )
    tipo_movimiento: Mapped["TipoMovimiento"] = relationship(
        "TipoMovimiento",
        back_populates="movimientos",
    )
    prestamo: Mapped["Prestamo | None"] = relationship(
        "Prestamo",
        back_populates="movimiento",
        uselist=False,
    )
    abonos_prestamo: Mapped[list["AbonoPrestamo"]] = relationship(
        "AbonoPrestamo",
        back_populates="movimiento",
    )
