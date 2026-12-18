"""Validation, throttling and duplicate refusal report coverage."""

import asyncio
import uuid
from typing import Any

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request

from app.api.deps import AppResources
from app.api.v1.refusals import create_refusal, dedupe_key
from app.core.config import Settings
from app.mcp_server.ratelimit import RateLimit
from app.schemas.refusals import RefusalIn


def test_refusal_payload_validation() -> None:
    with pytest.raises(ValidationError):
        RefusalIn(card="bad slug", lounge="lounge", airport="BLR", answer={"status": "yes"})
    with pytest.raises(ValidationError):
        RefusalIn(
            card="card", lounge="lounge", airport="BLR", answer={"status": "yes"}, note="x" * 501
        )


def test_dedupe_key_is_stable_and_scenario_specific() -> None:
    key = dedupe_key("reporter", "card", "lounge", "airport", "2026-12-18")
    assert key == dedupe_key("reporter", "card", "lounge", "airport", "2026-12-18")
    assert key != dedupe_key("other", "card", "lounge", "airport", "2026-12-18")


class FakeConnection:
    def __init__(self, insert_result: uuid.UUID | None):
        self.ids = [uuid.uuid4(), uuid.uuid4(), uuid.uuid4()]
        self.insert_result = insert_result
        self.calls = 0

    async def __aenter__(self) -> "FakeConnection":
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def scalar(self, statement: Any) -> uuid.UUID | None:
        self.calls += 1
        return self.ids[self.calls - 1] if self.calls <= 3 else self.insert_result


class FakeEngine:
    def __init__(self, insert_result: uuid.UUID | None):
        self.connection = FakeConnection(insert_result)

    def connect(self) -> FakeConnection:
        return self.connection


def request() -> Request:
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/v1/refusals",
            "headers": [],
            "client": ("127.0.0.1", 1234),
        }
    )


def resources(engine: FakeEngine) -> AppResources:
    return AppResources(settings=Settings(environment="test"), engine=engine, redis=None, live=None)  # type: ignore[arg-type]


def test_route_records_once_and_reports_duplicate() -> None:
    body = RefusalIn(
        card="test-card",
        lounge="test-lounge",
        airport="BLR",
        answer={"status": "yes", "message": "Likely yes"},
    )
    first = asyncio.run(
        create_refusal(body, request(), resources(FakeEngine(uuid.uuid4())), "session-1234")
    )
    second = asyncio.run(
        create_refusal(body, request(), resources(FakeEngine(None)), "session-1234")
    )
    assert first.recorded and not first.duplicate
    assert not second.recorded and second.duplicate


def test_route_rejects_invalid_answer_and_missing_target() -> None:
    body = RefusalIn(
        card="test-card", lounge="test-lounge", airport="BLR", answer={"status": "maybe"}
    )
    with pytest.raises(HTTPException, match="valid status"):
        asyncio.run(create_refusal(body, request(), resources(FakeEngine(None)), "session-1234"))
    body = RefusalIn(card="test-card", airport="BLR", answer={"status": "yes"})
    with pytest.raises(HTTPException, match="lounge or programme"):
        asyncio.run(create_refusal(body, request(), resources(FakeEngine(None)), "session-1234"))


def test_refusal_route_rate_limit() -> None:
    now = [0.0]

    async def app(scope: Any, receive: Any, send: Any) -> None:
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    middleware = RateLimit(app, per_minute=1, clock=lambda: now[0], only=("/api/v1/refusals",))
    scope = {"type": "http", "path": "/api/v1/refusals", "headers": [], "client": ("127.0.0.1", 1)}

    async def response_status() -> int:
        messages = []

        async def receive() -> dict[str, Any]:
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message: dict[str, Any]) -> None:
            messages.append(message)

        await middleware(scope, receive, send)
        return messages[0]["status"]

    assert asyncio.run(response_status()) == 204
    assert asyncio.run(response_status()) == 429
