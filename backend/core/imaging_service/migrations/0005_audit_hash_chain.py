from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0004_evaluation_study'),
    ]

    operations = [
        migrations.AddField(
            model_name='analysisevent',
            name='previous_hash',
            field=models.CharField(blank=True, max_length=64),
        ),
        migrations.AddField(
            model_name='analysisevent',
            name='event_hash',
            field=models.CharField(blank=True, max_length=64, null=True, unique=True),
        ),
    ]
