from datetime import date
from decimal import Decimal

from pydantic import BaseModel


class ResumenFinancieroResponse(BaseModel):
    """Resumen financiero consolidado del usuario para el dashboard."""

    patrimonio_neto: Decimal
    total_ingresos: Decimal
    total_gastos: Decimal
    flujo_neto: Decimal
    cantidad_cuentas: int
    fecha_desde: date | None = None
    fecha_hasta: date | None = None
