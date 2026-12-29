from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.persona import PersonaCreate, PersonaResponse, PersonaUpdate
from app.services import persona_service

router = APIRouter(prefix="/personas", tags=["Personas"])


@router.post(
    "",
    response_model=PersonaResponse,
    status_code=status.HTTP_201_CREATED,
)
def crear_persona(
    datos: PersonaCreate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PersonaResponse:
    """Crea una nueva persona en el catálogo del usuario autenticado."""
    return persona_service.crear_persona(db, usuario_actual.id, datos)


@router.get(
    "",
    response_model=list[PersonaResponse],
    status_code=status.HTTP_200_OK,
)
def listar_personas(
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[PersonaResponse]:
    """Lista las personas activas del usuario con su saldo pendiente de cobro."""
    return persona_service.listar_personas_con_resumen(db, usuario_actual.id)


@router.get(
    "/{persona_id}",
    response_model=PersonaResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_persona(
    persona_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PersonaResponse:
    """Obtiene el detalle y saldo pendiente de una persona propia."""
    return persona_service.obtener_persona_con_resumen(
        db, usuario_actual.id, persona_id
    )


@router.patch(
    "/{persona_id}",
    response_model=PersonaResponse,
    status_code=status.HTTP_200_OK,
)
def actualizar_persona(
    persona_id: int,
    datos: PersonaUpdate,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PersonaResponse:
    """Renombra una persona activa propia."""
    return persona_service.actualizar_persona(
        db, usuario_actual.id, persona_id, datos
    )


@router.delete(
    "/{persona_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_persona(
    persona_id: int,
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Elimina lógicamente una persona propia si no tiene préstamos pendientes."""
    persona_service.eliminar_persona_logica(db, usuario_actual.id, persona_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
