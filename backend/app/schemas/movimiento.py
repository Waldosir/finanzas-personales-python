from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models import TipoMovimientoNombre

TipoMovimientoManual = Literal[
    TipoMovimientoNombre.INGRESO,
    TipoMovimientoNombre.GASTO,
]
TipoMovimientoFiltro = TipoMovimientoNombre


def _validar_y_limpiar_nombre_movimiento(value: str) -> str:
    """Recorta espacios laterales y garantiza que el nombre no quede vacío."""
    limpio = value.strip()
    if not limpio:
        raise ValueError("El nombre del movimiento no puede estar vacío.")
    return limpio


class MovimientoCreate(BaseModel):
    """Datos requeridos para registrar un movimiento de ingreso o gasto."""

    cuenta_id: int = Field(gt=0)
    tipo: TipoMovimientoManual
    nombre: str = Field(min_length=1, max_length=255)
    monto: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=2)
    fecha: date = Field(default_factory=date.today)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_movimiento(value)


class MovimientoResponse(BaseModel):
    """Respuesta pública de un movimiento financiero."""

    id: int
    cuenta_id: int
    tipo_movimiento_id: int
    tipo: TipoMovimientoNombre
    signo: int
    nombre: str
    monto: Decimal
    fecha: date
    creado_en: datetime
    prestamo_id: int | None = None
    persona_nombre: str | None = None
    prestamo_estado: Literal["pendiente", "saldado"] | None = None

    model_config = ConfigDict(from_attributes=True)


class TraspasoCreate(BaseModel):
    """Datos requeridos para transferir fondos entre dos cuentas propias."""

    cuenta_origen_id: int = Field(gt=0)
    cuenta_destino_id: int = Field(gt=0)
    monto: Decimal = Field(gt=Decimal("0"), max_digits=12, decimal_places=2)
    nombre: str = Field(
        default="Traspaso entre cuentas",
        min_length=1,
        max_length=255,
    )
    fecha: date = Field(default_factory=date.today)

    @field_validator("nombre")
    @classmethod
    def limpiar_nombre(cls, value: str) -> str:
        return _validar_y_limpiar_nombre_movimiento(value)

    @model_validator(mode="after")
    def validar_cuentas_distintas(self) -> "TraspasoCreate":
        if self.cuenta_origen_id == self.cuenta_destino_id:
            raise ValueError("La cuenta origen y la cuenta destino deben ser distintas.")
        return self


class TraspasoResponse(BaseModel):
    """Respuesta pública de un traspaso con ambos movimientos creados atómicamente."""

    movimiento_salida: MovimientoResponse
    movimiento_entrada: MovimientoResponse
