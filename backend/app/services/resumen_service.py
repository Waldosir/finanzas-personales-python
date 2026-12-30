import calendar
from datetime import date
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.models import (
    AbonoPrestamo,
    Cuenta,
    Movimiento,
    Persona,
    Prestamo,
    TipoMovimiento,
    TipoMovimientoNombre,
)
from app.schemas.resumen import ResumenFinancieroResponse

DOS_DECIMALES = Decimal("0.01")


def _formatear_monto(valor: Decimal | int | None) -> Decimal:
    """Normaliza cualquier monto agregado a exactamente 2 decimales."""
    return Decimal(valor or 0).quantize(DOS_DECIMALES)


def _resolver_rango_fechas(
    anio: int | None,
    mes: int | None,
    fecha_desde: date | None,
    fecha_hasta: date | None,
) -> tuple[date | None, date | None]:
    """Valida y resuelve el rango efectivo de fechas a partir de anio/mes o fechas explícitas."""
    tiene_anio_o_mes = anio is not None or mes is not None
    tiene_fechas = fecha_desde is not None or fecha_hasta is not None

    if tiene_anio_o_mes and tiene_fechas:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="No puedes combinar 'anio'/'mes' con 'fecha_desde'/'fecha_hasta'.",
        )

    if (anio is None) != (mes is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Debes proporcionar 'anio' y 'mes' juntos.",
        )

    if anio is not None and mes is not None:
        ultimo_dia = calendar.monthrange(anio, mes)[1]
        return date(anio, mes, 1), date(anio, mes, ultimo_dia)

    if fecha_desde is not None and fecha_hasta is not None and fecha_desde > fecha_hasta:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="'fecha_desde' no puede ser mayor que 'fecha_hasta'.",
        )

    return fecha_desde, fecha_hasta


def obtener_resumen_financiero(
    db: Session,
    usuario_id: int,
    anio: int | None = None,
    mes: int | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
) -> ResumenFinancieroResponse:
    """
    Calcula el patrimonio neto real del usuario (todas sus cuentas activas)
    y los totales de ingresos, gastos y flujo neto para el periodo solicitado,
    excluyendo traspasos internos (entrada_cuenta / salida_cuenta).
    """
    inicio, fin = _resolver_rango_fechas(anio, mes, fecha_desde, fecha_hasta)

    cantidad_cuentas = (
        db.scalar(
            select(func.count(Cuenta.id)).where(
                Cuenta.usuario_id == usuario_id,
                Cuenta.esta_eliminado.is_(False),
            )
        )
        or 0
    )

    patrimonio_raw = db.scalar(
        select(func.coalesce(func.sum(Movimiento.monto * TipoMovimiento.signo), 0))
        .select_from(Movimiento)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .where(
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
        )
    )

    consulta_flujo = (
        select(
            TipoMovimiento.nombre,
            func.coalesce(func.sum(Movimiento.monto), 0),
        )
        .select_from(Movimiento)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .join(TipoMovimiento, Movimiento.tipo_movimiento_id == TipoMovimiento.id)
        .where(
            Cuenta.usuario_id == usuario_id,
            Cuenta.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
            TipoMovimiento.nombre.in_(
                [
                    TipoMovimientoNombre.INGRESO,
                    TipoMovimientoNombre.GASTO,
                    TipoMovimientoNombre.PRESTAMO_OTORGADO,
                ]
            ),
        )
        .group_by(TipoMovimiento.nombre)
    )

    if inicio is not None:
        consulta_flujo = consulta_flujo.where(Movimiento.fecha >= inicio)
    if fin is not None:
        consulta_flujo = consulta_flujo.where(Movimiento.fecha <= fin)

    totales_por_tipo = {
        nombre: monto for nombre, monto in db.execute(consulta_flujo).all()
    }

    total_ingresos = _formatear_monto(
        totales_por_tipo.get(TipoMovimientoNombre.INGRESO, 0)
    )
    total_gastos = _formatear_monto(
        totales_por_tipo.get(TipoMovimientoNombre.GASTO, 0)
    )
    total_prestamos_periodo = _formatear_monto(
        totales_por_tipo.get(TipoMovimientoNombre.PRESTAMO_OTORGADO, 0)
    )
    patrimonio_neto = _formatear_monto(patrimonio_raw)
    flujo_neto = _formatear_monto(total_ingresos - total_gastos)

    abonos_subq = (
        select(
            AbonoPrestamo.prestamo_id.label("prestamo_id"),
            func.coalesce(func.sum(AbonoPrestamo.monto), 0).label("monto_abonado"),
        )
        .where(AbonoPrestamo.esta_eliminado.is_(False))
        .group_by(AbonoPrestamo.prestamo_id)
        .subquery()
    )
    pendiente_expr = func.greatest(
        Movimiento.monto - func.coalesce(abonos_subq.c.monto_abonado, 0),
        0,
    )
    fila_prestamos = db.execute(
        select(
            func.coalesce(func.sum(pendiente_expr), 0).label("total_pendiente"),
            func.coalesce(
                func.sum(case((pendiente_expr > 0, 1), else_=0)),
                0,
            ).label("cantidad_pendientes"),
        )
        .select_from(Prestamo)
        .join(Persona, Prestamo.persona_id == Persona.id)
        .join(Movimiento, Prestamo.movimiento_id == Movimiento.id)
        .join(Cuenta, Movimiento.cuenta_id == Cuenta.id)
        .outerjoin(abonos_subq, Prestamo.id == abonos_subq.c.prestamo_id)
        .where(
            Prestamo.esta_eliminado.is_(False),
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
            Cuenta.esta_eliminado.is_(False),
        )
    ).first()

    total_prestamos_pendiente = _formatear_monto(
        fila_prestamos.total_pendiente if fila_prestamos is not None else 0
    )
    cantidad_prestamos_pendientes = int(
        fila_prestamos.cantidad_pendientes if fila_prestamos is not None else 0
    )

    return ResumenFinancieroResponse(
        patrimonio_neto=patrimonio_neto,
        total_ingresos=total_ingresos,
        total_gastos=total_gastos,
        flujo_neto=flujo_neto,
        cantidad_cuentas=cantidad_cuentas,
        total_prestamos_periodo=total_prestamos_periodo,
        total_prestamos_pendiente=total_prestamos_pendiente,
        cantidad_prestamos_pendientes=cantidad_prestamos_pendientes,
        fecha_desde=inicio,
        fecha_hasta=fin,
    )
