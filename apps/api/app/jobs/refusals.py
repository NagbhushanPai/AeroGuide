"""Rank cards with the most user-reported lounge refusals."""

import argparse
import asyncio
import os
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select

from app.core.config import normalise_database_url
from app.database.session import create_engine
from app.models import CreditCard, RefusalReport


async def ranks(database_url: str, days: int) -> list[tuple[str, str, int]]:
    engine = create_engine(normalise_database_url(database_url))
    try:
        async with engine.connect() as conn:
            rows = await conn.execute(
                select(
                    CreditCard.slug, CreditCard.name, func.count(RefusalReport.id).label("count")
                )
                .join(RefusalReport, RefusalReport.card_id == CreditCard.id)
                .where(RefusalReport.created_at >= datetime.now(UTC) - timedelta(days=days))
                .group_by(CreditCard.slug, CreditCard.name)
                .order_by(func.count(RefusalReport.id).desc(), CreditCard.name)
                .limit(20)
            )
            return [(r.slug, r.name, r.count) for r in rows]
    finally:
        await engine.dispose()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--days", type=int, default=30)
    parser.add_argument("--database-url", default=os.environ.get("AEROGUIDE_DATABASE_URL"))
    args = parser.parse_args()
    if not args.database_url:
        print(
            "## Refusal reports\n\nNo counts available: set AEROGUIDE_DATABASE_URL "
            "to the existing API Postgres database."
        )
        return 0
    try:
        items = asyncio.run(ranks(args.database_url, args.days))
    except Exception as exc:
        print(f"## Refusal reports\n\nCould not read refusal counts: {type(exc).__name__}.")
        return 0
    print(f"## Cards to recheck by recent refusals (last {args.days} days)\n")
    if not items:
        print("No refusal reports recorded in this period.")
    else:
        for _, name, count in items:
            print(f"- **{name}** ? {count} refusal(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
