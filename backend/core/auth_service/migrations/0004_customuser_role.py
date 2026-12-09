# Generated manually for CustomUser.role RBAC support

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('auth_service', '0003_delete_patient'),
    ]

    operations = [
        migrations.AddField(
            model_name='customuser',
            name='role',
            field=models.CharField(
                choices=[('clinician', 'Clinician'), ('reviewer', 'Reviewer'), ('admin', 'Administrator')],
                default='clinician',
                max_length=24,
            ),
        ),
    ]
