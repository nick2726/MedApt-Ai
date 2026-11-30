from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0002_delete_scan'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name='Analysis',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('image_sha256', models.CharField(max_length=64)),
                ('image_metadata', models.JSONField(default=dict)),
                ('model_name', models.CharField(blank=True, max_length=255)),
                ('model_version', models.CharField(blank=True, max_length=255)),
                ('assistance_context', models.JSONField(default=dict)),
                ('quality_result', models.JSONField(default=dict)),
                ('model_output', models.JSONField(default=dict)),
                ('status', models.CharField(choices=[('complete', 'Complete'), ('quality_failed', 'Quality failed'), ('needs_review', 'Needs review'), ('unavailable', 'Unavailable'), ('error', 'Error')], default='unavailable', max_length=32)),
                ('is_demo', models.BooleanField(default=False)),
                ('human_review_status', models.CharField(default='unreviewed', max_length=32)),
                ('final_decision', models.JSONField(blank=True, null=True)),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='analyses', to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ('-created_at',)},
        ),
        migrations.CreateModel(
            name='AnalysisEvent',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('event_type', models.CharField(choices=[('analysis_created', 'Analysis created'), ('quality_warning', 'Quality warning'), ('quality_override', 'Quality warning overridden'), ('question', 'Question'), ('accept', 'Accept'), ('reject', 'Reject'), ('correct', 'Correct'), ('finalize', 'Finalize'), ('analysis_error', 'Analysis error')], max_length=32)),
                ('payload', models.JSONField(default=dict)),
                ('request_id', models.CharField(blank=True, max_length=128)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('analysis', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='events', to='imaging_service.analysis')),
                ('user', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ('created_at',)},
        ),
        migrations.AddIndex(model_name='analysis', index=models.Index(fields=['user', '-created_at'], name='imaging_ser_user_id_8a9a0d_idx')),
        migrations.AddIndex(model_name='analysis', index=models.Index(fields=['image_sha256'], name='imaging_ser_image_s_8c38c2_idx')),
        migrations.AddIndex(model_name='analysisevent', index=models.Index(fields=['analysis', 'created_at'], name='imaging_ser_analysi_8b7a88_idx')),
    ]
