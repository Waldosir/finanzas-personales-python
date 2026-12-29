from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.abono_prestamo import AbonoPrestamo
    from app.models.movimiento import Movimiento
    from app.models.persona import Persona


class Prestamo(Base):
    """Modelo ORM para la tabla 'prestamo' (préstamo otorgado a una persona)."""

    __tablename__ = "prestamo"
    __table_args__ = (
        Index(
            "uq_prestamo_movimiento_activo",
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
    persona_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("persona.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    movimiento_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("movimiento.id", ondelete="RESTRICT"),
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

    persona: Mapped["Persona"] = relationship(
        "Persona",
        back_populates="prestamos",
    )
    movimiento: Mapped["Movimiento"] = relationship(
        "Movimiento",
        back_populates="prestamo",
    )
    abonos: Mapped[list["AbonoPrestamo"]] = relationship(
        "AbonoPrestamo",
        back_populates="prestamo",
    )
