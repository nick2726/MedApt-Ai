from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0005_audit_hash_chain'),
    ]

    operations = [
        migrations.AddField(
            model_name='analysis',
            name='status_reason',
            field=models.CharField(blank=True, max_length=255),
        ),
        migrations.AlterField(
            model_name='analysis',
            name='status',
            field=models.CharField(
                choices=[
                    ('complete', 'Complete'),
                    ('quality_failed', 'Quality failed'),
                    ('needs_review', 'Needs review'),
                    ('indeterminate', 'Indeterminate'),
                    ('finalized', 'Finalized'),
                    ('unavailable', 'Unavailable'),
                    ('error', 'Error'),
                ],
                default='unavailable',
                max_length=32,
            ),
        ),
    ]
