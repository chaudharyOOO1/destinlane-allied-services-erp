"""Keep user confirmations of external invoice emails."""
from pathlib import Path
from alembic import op
revision = '0015_invoice_mail'
down_revision = '0014_odc_actuals'
branch_labels = None
depends_on = None


def upgrade():
    path = Path(__file__).resolve().parents[3] / 'supabase/migrations/20261216110000_invoice_mail.sql'
    with op.get_bind().connection.driver_connection.cursor() as cursor:
        cursor.execute(path.read_text(), prepare=False)


def downgrade():
    raise RuntimeError('Retain invoice mail history.')
