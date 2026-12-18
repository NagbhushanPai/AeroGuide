"""Store deduplicated lounge refusal reports.

Revision ID: 0008
Revises: 0007
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "refusal_reports",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "card_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("credit_cards.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "lounge_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("lounges.id", ondelete="SET NULL"),
        ),
        sa.Column(
            "access_program_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("access_programs.id", ondelete="SET NULL"),
        ),
        sa.Column("airport", sa.Text(), nullable=False),
        sa.Column("answer", postgresql.JSONB(), nullable=False),
        sa.Column("note", sa.Text()),
        sa.Column("reporter_hash", sa.Text(), nullable=False),
        sa.Column("dedupe_key", sa.Text(), nullable=False, unique=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index("ix_refusal_reports_created_at", "refusal_reports", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_refusal_reports_created_at", table_name="refusal_reports")
    op.drop_table("refusal_reports")
