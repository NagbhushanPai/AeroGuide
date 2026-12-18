"""Public lounge refusal reports."""

from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

Slug = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=80)]
Iata = Annotated[str, StringConstraints(pattern=r"^[A-Za-z]{3}$")]


class RefusalIn(BaseModel):
    card: Slug
    lounge: Slug | None = None
    program: Slug | None = None
    airport: Iata
    answer: dict[str, object]
    note: str | None = Field(default=None, max_length=500)

    model_config = {"extra": "forbid"}


class RefusalOut(BaseModel):
    recorded: bool
    duplicate: bool = False
