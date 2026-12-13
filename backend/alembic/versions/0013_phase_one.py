"""Private invoice originals and receipt allocation."""
from pathlib import Path
from alembic import op
revision = '0013_phase_one'
down_revision = '0012_staff_monthly_pay'
branch_labels = None
depends_on = None


def upgrade():
    path = Path(__file__).resolve().parents[3] / 'supabase/migrations/20261213090000_phase_one.sql'
    with op.get_bind().connection.driver_connection.cursor() as cursor:
        cursor.execute(path.read_text(), prepare=False)


def downgrade():
    raise RuntimeError('Retain invoices and audit history.')
