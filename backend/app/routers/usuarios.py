from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models import Usuario
from app.schemas.usuario import UsuarioResponse
from app.services import auth_service

router = APIRouter(prefix="/usuarios", tags=["Usuarios"])


@router.get(
    "/me",
    response_model=UsuarioResponse,
    status_code=status.HTTP_200_OK,
)
def obtener_mi_perfil(
    usuario_actual: Usuario = Depends(get_current_user),
) -> UsuarioResponse:
    """Devuelve el perfil del usuario autenticado mediante JWT."""
    return UsuarioResponse.model_validate(usuario_actual)


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_mi_usuario(
    usuario_actual: Usuario = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Aplica borrado lógico al usuario autenticado y sus registros dependientes."""
    auth_service.eliminar_usuario_logico(db, usuario_actual)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
