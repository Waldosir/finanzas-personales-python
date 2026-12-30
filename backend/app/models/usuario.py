from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Identity, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.cuenta import Cuenta
    from app.models.persona import Persona


class Usuario(Base):
    """Modelo ORM para la tabla 'usuario'."""

    __tablename__ = "usuario"

    id: Mapped[int] = mapped_column(
        Integer,
        Identity(always=True),
        primary_key=True,
    )
    nombre_usuario: Mapped[str] = mapped_column(
        String(100),
        unique=True,
        nullable=False,
    )
    contrasena_hash: Mapped[str] = mapped_column(
        String(255),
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

    cuentas: Mapped[list["Cuenta"]] = relationship(
        "Cuenta",
        back_populates="usuario",
    )
    personas: Mapped[list["Persona"]] = relationship(
        "Persona",
        back_populates="usuario",
    )
