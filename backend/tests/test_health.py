from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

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
