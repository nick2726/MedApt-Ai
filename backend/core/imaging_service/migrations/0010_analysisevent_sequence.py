# Generated manually for deterministic AuditEvent sequence ordering

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('imaging_service', '0009_analysis_assigned_department_analysis_assigned_to_and_more'),
    ]

    operations = [
        migrations.AlterModelOptions(
            name='analysisevent',
            options={'ordering': ('sequence', 'created_at', 'id')},
        ),
        migrations.AddField(
            model_name='analysisevent',
            name='sequence',
            field=models.PositiveIntegerField(default=0),
        ),
        migrations.AddIndex(
            model_name='analysisevent',
            index=models.Index(fields=['analysis', 'sequence'], name='imaging_ser_analysi_d98ff6_idx'),
        ),
    ]
