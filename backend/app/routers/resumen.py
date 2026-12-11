from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.resumen import ResumenFinancieroResponse
from app.services import resumen_service

router = APIRouter(prefix="/resumen", tags=["Resumen"])


@router.get(
    "",
    response_model=ResumenFinancieroResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_resumen(
    anio: int | None = Query(default=None, ge=1900, le=2100),
    mes: int | None = Query(default=None, ge=1, le=12),
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ResumenFinancieroResponse:
    """Devuelve el patrimonio neto y el flujo de ingresos/gastos del usuario para el periodo elegido."""
    return resumen_service.obtener_resumen_financiero(
        db=db,
        usuario_id=usuario_actual.id,
        anio=anio,
        mes=mes,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
    )
