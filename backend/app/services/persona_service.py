from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import case, func, select, update
from sqlalchemy.orm import Session

from app.models import AbonoPrestamo, Movimiento, Persona, Prestamo
from app.schemas.persona import PersonaCreate, PersonaResponse, PersonaUpdate

DOS_DECIMALES = Decimal("0.01")


def _formatear_monto(valor: Decimal | int | None) -> Decimal:
    """Normaliza montos calculados a exactamente 2 decimales (NUMERIC(12, 2))."""
    return Decimal(valor or 0).quantize(DOS_DECIMALES)


def _subconsulta_resumen_prestamos_por_persona():
    """Subconsulta agregada con saldo pendiente y conteo de préstamos pendientes por persona."""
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

    return (
        select(
            Prestamo.persona_id.label("persona_id"),
            func.coalesce(func.sum(pendiente_expr), 0).label("saldo_pendiente"),
            func.coalesce(
                func.sum(case((pendiente_expr > 0, 1), else_=0)),
                0,
            ).label("cantidad_prestamos_pendientes"),
        )
        .select_from(Prestamo)
        .join(Movimiento, Prestamo.movimiento_id == Movimiento.id)
        .outerjoin(abonos_subq, Prestamo.id == abonos_subq.c.prestamo_id)
        .where(
            Prestamo.esta_eliminado.is_(False),
            Movimiento.esta_eliminado.is_(False),
        )
        .group_by(Prestamo.persona_id)
        .subquery()
    )


def _validar_nombre_unico_activo(
    db: Session,
    usuario_id: int,
    nombre: str,
    excluir_persona_id: int | None = None,
) -> None:
    """Impide que un mismo usuario tenga dos personas activas con el mismo nombre."""
    consulta = select(Persona.id).where(
        Persona.usuario_id == usuario_id,
        Persona.esta_eliminado.is_(False),
        func.lower(func.trim(Persona.nombre)) == nombre.lower(),
    )
    if excluir_persona_id is not None:
        consulta = consulta.where(Persona.id != excluir_persona_id)

    if db.scalar(consulta) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una persona activa con ese nombre.",
        )


def calcular_resumen_persona(db: Session, persona_id: int) -> tuple[Decimal, int]:
    """Devuelve (saldo_pendiente, cantidad_prestamos_pendientes) de una persona."""
    resumen_subq = _subconsulta_resumen_prestamos_por_persona()
    fila = db.execute(
        select(
            resumen_subq.c.saldo_pendiente,
            resumen_subq.c.cantidad_prestamos_pendientes,
        ).where(resumen_subq.c.persona_id == persona_id)
    ).first()

    if fila is None:
        return _formatear_monto(0), 0
    return _formatear_monto(fila.saldo_pendiente), int(
        fila.cantidad_prestamos_pendientes
    )


def obtener_persona_activa_propia(
    db: Session,
    usuario_id: int,
    persona_id: int,
) -> Persona:
    """Obtiene una persona activa perteneciente al usuario o lanza 404 Not Found."""
    persona = db.scalar(
        select(Persona).where(
            Persona.id == persona_id,
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
        )
    )
    if persona is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Persona no encontrada.",
        )
    return persona


def crear_persona(
    db: Session,
    usuario_id: int,
    datos: PersonaCreate,
) -> PersonaResponse:
    """Crea una persona nueva asociada al usuario validando nombre único activo."""
    _validar_nombre_unico_activo(db, usuario_id, datos.nombre)

    nueva_persona = Persona(
        usuario_id=usuario_id,
        nombre=datos.nombre,
    )
    db.add(nueva_persona)
    db.commit()
    db.refresh(nueva_persona)

    return PersonaResponse(
        id=nueva_persona.id,
        nombre=nueva_persona.nombre,
        creado_en=nueva_persona.creado_en,
        saldo_pendiente=_formatear_monto(0),
        cantidad_prestamos_pendientes=0,
    )


def listar_personas_con_resumen(
    db: Session,
    usuario_id: int,
) -> list[PersonaResponse]:
    """Lista las personas activas del usuario con su saldo pendiente en una sola consulta."""
    resumen_subq = _subconsulta_resumen_prestamos_por_persona()

    filas = db.execute(
        select(
            Persona,
            func.coalesce(resumen_subq.c.saldo_pendiente, 0).label("saldo_pendiente"),
            func.coalesce(resumen_subq.c.cantidad_prestamos_pendientes, 0).label(
                "cantidad_prestamos_pendientes"
            ),
        )
        .outerjoin(resumen_subq, Persona.id == resumen_subq.c.persona_id)
        .where(
            Persona.usuario_id == usuario_id,
            Persona.esta_eliminado.is_(False),
        )
        .order_by(Persona.id.asc())
    ).all()

    return [
        PersonaResponse(
            id=persona.id,
            nombre=persona.nombre,
            creado_en=persona.creado_en,
            saldo_pendiente=_formatear_monto(saldo_pendiente),
            cantidad_prestamos_pendientes=int(cantidad_pendientes),
        )
        for persona, saldo_pendiente, cantidad_pendientes in filas
    ]


def obtener_persona_con_resumen(
    db: Session,
    usuario_id: int,
    persona_id: int,
) -> PersonaResponse:
    """Obtiene el detalle de una persona activa del usuario junto con su saldo pendiente."""
    persona = obtener_persona_activa_propia(db, usuario_id, persona_id)
    saldo_pendiente, cantidad_pendientes = calcular_resumen_persona(db, persona.id)
    return PersonaResponse(
        id=persona.id,
        nombre=persona.nombre,
        creado_en=persona.creado_en,
        saldo_pendiente=saldo_pendiente,
        cantidad_prestamos_pendientes=cantidad_pendientes,
    )


def actualizar_persona(
    db: Session,
    usuario_id: int,
    persona_id: int,
    datos: PersonaUpdate,
) -> PersonaResponse:
    """Renombra una persona activa propia validando que no choque con otra activa."""
    persona = obtener_persona_activa_propia(db, usuario_id, persona_id)
    _validar_nombre_unico_activo(
        db,
        usuario_id,
        datos.nombre,
        excluir_persona_id=persona.id,
    )

    persona.nombre = datos.nombre
    db.commit()
    db.refresh(persona)

    saldo_pendiente, cantidad_pendientes = calcular_resumen_persona(db, persona.id)
    return PersonaResponse(
        id=persona.id,
        nombre=persona.nombre,
        creado_en=persona.creado_en,
        saldo_pendiente=saldo_pendiente,
        cantidad_prestamos_pendientes=cantidad_pendientes,
    )


def eliminar_persona_logica(
    db: Session,
    usuario_id: int,
    persona_id: int,
) -> None:
    """
    Marca la persona como eliminada lógicamente solo si su saldo pendiente es 0.
    Marca también sus préstamos/abonos históricos ya saldados sin tocar la tabla
    movimiento para preservar los saldos reales de las cuentas.
    """
    persona = obtener_persona_activa_propia(db, usuario_id, persona_id)
    saldo_pendiente, cantidad_pendientes = calcular_resumen_persona(db, persona.id)
    if saldo_pendiente > Decimal("0.00") or cantidad_pendientes > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede eliminar la persona porque tiene préstamos pendientes de cobro.",
        )

    prestamo_ids_subq = select(Prestamo.id).where(
        Prestamo.persona_id == persona.id,
        Prestamo.esta_eliminado.is_(False),
    )
    db.execute(
        update(AbonoPrestamo)
        .where(
            AbonoPrestamo.prestamo_id.in_(prestamo_ids_subq),
            AbonoPrestamo.esta_eliminado.is_(False),
        )
        .values(esta_eliminado=True)
    )
    db.execute(
        update(Prestamo)
        .where(
            Prestamo.persona_id == persona.id,
            Prestamo.esta_eliminado.is_(False),
        )
        .values(esta_eliminado=True)
    )
    persona.esta_eliminado = True
    db.commit()
