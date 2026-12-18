"""Unauthenticated, rate-limited lounge refusal reports."""

import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection

from app.api.deps import AppResources, get_resources
from app.api.v1.lounges import _run
from app.mcp_server.ratelimit import client_key
from app.models import AccessProgram, Airport, CreditCard, Lounge, RefusalReport
from app.schemas.refusals import RefusalIn, RefusalOut

router = APIRouter(tags=["refusal reports"])
Resources = Annotated[AppResources, Depends(get_resources)]


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def dedupe_key(reporter_hash: str, card_id: str, target_id: str, airport_id: str, day: str) -> str:
    return _hash(f"{reporter_hash}:{card_id}:{target_id}:{airport_id}:{day}")


@router.post("/refusals", response_model=RefusalOut, summary="Report a lounge access refusal")
async def create_refusal(
    body: RefusalIn,
    request: Request,
    resources: Resources,
    session_id: Annotated[
        str | None, Header(alias="X-Session-ID", min_length=8, max_length=100)
    ] = None,
) -> RefusalOut:
    if body.lounge is None and body.program is None:
        raise HTTPException(status_code=422, detail="A lounge or programme is required")
    try:
        answer = json.loads(json.dumps(body.answer))
        if answer.get("status") not in {"yes", "no", "depends"}:
            raise ValueError
    except (AttributeError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=422, detail="Answer must include a valid status") from exc

    async def save(conn: AsyncConnection) -> RefusalOut:
        card_id = await conn.scalar(select(CreditCard.id).where(CreditCard.slug == body.card))
        airport_id = await conn.scalar(
            select(Airport.id).where(Airport.iata == body.airport.upper())
        )
        lounge_id = (
            await conn.scalar(select(Lounge.id).where(Lounge.slug == body.lounge))
            if body.lounge
            else None
        )
        program_id = (
            await conn.scalar(select(AccessProgram.id).where(AccessProgram.key == body.program))
            if body.program
            else None
        )
        if (
            card_id is None
            or airport_id is None
            or (body.lounge and lounge_id is None)
            or (body.program and program_id is None)
        ):
            raise HTTPException(
                status_code=422, detail="Unknown card, airport, lounge, or programme"
            )
        ip_hash = _hash(client_key(request.scope))
        reporter = _hash(f"{ip_hash}:{session_id or ''}")
        day = datetime.now(UTC).date().isoformat()
        dedupe = dedupe_key(
            reporter, str(card_id), str(lounge_id or program_id), str(airport_id), day
        )
        stmt = (
            insert(RefusalReport)
            .values(
                id=uuid.uuid4(),
                card_id=card_id,
                lounge_id=lounge_id,
                access_program_id=program_id,
                airport=body.airport.upper(),
                answer=answer,
                note=body.note,
                reporter_hash=reporter,
                dedupe_key=dedupe,
            )
            .on_conflict_do_nothing(index_elements=[RefusalReport.dedupe_key])
            .returning(RefusalReport.id)
        )
        inserted = await conn.scalar(stmt)
        return RefusalOut(recorded=inserted is not None, duplicate=inserted is None)

    return await _run(resources, "refusal report", save)
