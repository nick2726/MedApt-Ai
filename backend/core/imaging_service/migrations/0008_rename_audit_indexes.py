from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0007_audit_hash_timestamp'),
    ]

    operations = [
        migrations.RenameIndex(
            model_name='analysis',
            old_name='imaging_ser_user_id_8a9a0d_idx',
            new_name='imaging_ser_user_id_48589b_idx',
        ),
        migrations.RenameIndex(
            model_name='analysis',
            old_name='imaging_ser_image_s_8c38c2_idx',
            new_name='imaging_ser_image_s_16e12e_idx',
        ),
        migrations.RenameIndex(
            model_name='analysisevent',
            old_name='imaging_ser_analysi_8b7a88_idx',
            new_name='imaging_ser_analysi_8f906d_idx',
        ),
    ]
