"""Store actual ODC deployments separately from contract rates."""
from pathlib import Path
from alembic import op
revision = '0014_odc_actuals'
down_revision = '0013_flexible_odc'
branch_labels = None
depends_on = None


def upgrade():
    path = Path(__file__).resolve().parents[3] / 'supabase/migrations/20261216090000_odc_actuals.sql'
    with op.get_bind().connection.driver_connection.cursor() as cursor:
        cursor.execute(path.read_text(), prepare=False)


def downgrade():
    raise RuntimeError('Retain billed deployments and historical invoices.')
