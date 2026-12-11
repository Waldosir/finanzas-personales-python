from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

TipoMovimientoManual = Literal["ingreso", "gasto"]
TipoMovimientoFiltro = Literal["ingreso", "gasto", "entrada_cuenta", "salida_cuenta"]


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
        limpio = value.strip()
        if not limpio:
            raise ValueError("El nombre del movimiento no puede estar vacío.")
        return limpio


class MovimientoResponse(BaseModel):
    """Respuesta pública de un movimiento financiero."""

    id: int
    cuenta_id: int
    tipo_movimiento_id: int
    tipo: str
    signo: int
    nombre: str
    monto: Decimal
    fecha: date
    creado_en: datetime

    model_config = ConfigDict(from_attributes=True)
