# Generated manually for the human/AI evaluation study records.
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import uuid


class Migration(migrations.Migration):
    dependencies = [
        ('imaging_service', '0003_analysis_audit'),
    ]

    operations = [
        migrations.CreateModel(
            name='EvaluationCase',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('case_identifier', models.CharField(max_length=128)),
                ('protocol_version', models.CharField(max_length=64)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('created_by', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='evaluation_cases', to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name='EvaluationDecision',
            fields=[
                ('id', models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ('arm', models.CharField(choices=[('human_only', 'Human only'), ('ai_only', 'AI only'), ('clinician_ai', 'Clinician AI')], max_length=32)),
                ('decision', models.JSONField()),
                ('time_to_decision_ms', models.PositiveIntegerField(blank=True, null=True)),
                ('certainty', models.FloatField(blank=True, null=True)),
                ('disagreement_reason', models.TextField(blank=True)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
                ('case', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name='decisions', to='imaging_service.evaluationcase')),
                ('reviewer', models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
            ],
            options={'ordering': ('created_at',)},
        ),
        migrations.AddConstraint(
            model_name='evaluationcase',
            constraint=models.UniqueConstraint(fields=('created_by', 'case_identifier', 'protocol_version'), name='unique_eval_case_protocol'),
        ),
    ]
