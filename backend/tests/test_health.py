from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Cuenta, Movimiento, TipoMovimiento, TipoMovimientoNombre, Usuario


def test_health_endpoint(client: TestClient) -> None:
    """Verifica que GET /health responda 200 y confirme conexión con PostgreSQL."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_catalogo_tipo_movimiento_semilla(db_session: Session) -> None:
    """Verifica que el catálogo tipo_movimiento de init.sql coincida con TipoMovimientoNombre."""
    tipos = db_session.scalars(
        select(TipoMovimiento).where(TipoMovimiento.esta_eliminado.is_(False))
    ).all()

    mapa_tipos = {t.nombre: t.signo for t in tipos}
    assert mapa_tipos == {
        TipoMovimientoNombre.INGRESO: 1,
        TipoMovimientoNombre.GASTO: -1,
        TipoMovimientoNombre.ENTRADA_CUENTA: 1,
        TipoMovimientoNombre.SALIDA_CUENTA: -1,
    }


def test_modelos_orm_registrados() -> None:
    """Verifica que los 4 modelos ORM mapeen los nombres de tabla de init.sql."""
    assert Usuario.__tablename__ == "usuario"
    assert Cuenta.__tablename__ == "cuenta"
    assert TipoMovimiento.__tablename__ == "tipo_movimiento"
    assert Movimiento.__tablename__ == "movimiento"


def test_cors_permite_origen_configurado(client: TestClient) -> None:
    """Preflight OPTIONS desde un origen configurado en CORS_ORIGINS devuelve el header CORS."""
    assert settings.cors_origins_list, "CORS_ORIGINS debe contener al menos un origen."
    origen_permitido = settings.cors_origins_list[0]
    response = client.options(
        "/health",
        headers={
            "Origin": origen_permitido,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origen_permitido


def test_cors_bloquea_origen_no_autorizado(client: TestClient) -> None:
    """Preflight OPTIONS desde un origen no autorizado no recibe permiso CORS."""
    response = client.options(
        "/health",
        headers={
            "Origin": "https://origen-no-autorizado.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in response.headers
