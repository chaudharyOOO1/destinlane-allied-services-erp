"""Allow incomplete terms and draft service dates."""
from pathlib import Path
from alembic import op
revision = '0013_flexible_odc'
down_revision = '0012_staff_monthly_pay'
branch_labels = None
depends_on = None


def upgrade():
    path = Path(__file__).resolve().parents[3] / 'supabase/migrations/20261026120000_flexible_odc.sql'
    with op.get_bind().connection.driver_connection.cursor() as cursor:
        cursor.execute(path.read_text(), prepare=False)


def downgrade():
    raise RuntimeError('Reconcile incomplete records before restoring constraints.')
