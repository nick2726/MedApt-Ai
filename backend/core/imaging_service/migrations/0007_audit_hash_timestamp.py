from django.db import migrations, models
from django.utils import timezone


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0006_analysis_status_reason'),
    ]

    operations = [
        migrations.AddField(
            model_name='analysisevent',
            name='hash_timestamp',
            field=models.DateTimeField(blank=True, default=timezone.now, editable=False, null=True),
        ),
    ]
