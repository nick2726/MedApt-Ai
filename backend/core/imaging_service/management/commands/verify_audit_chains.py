"""Management command to verify hash-chain integrity for persisted analyses."""

from django.core.management.base import BaseCommand, CommandError

from imaging_service.models import Analysis, AnalysisEvent


class Command(BaseCommand):
    help = 'Verify append-only SHA-256 audit hash chains for all or selected analyses.'

    def add_arguments(self, parser):
        parser.add_argument('--analysis-id', type=str, help='Optional UUID of a single analysis to verify.')

    def handle(self, *args, **options):
        analysis_id = options.get('analysis_id')
        queryset = Analysis.objects.filter(pk=analysis_id) if analysis_id else Analysis.objects.all()
        if analysis_id and not queryset.exists():
            raise CommandError(f'Analysis {analysis_id} not found.')

        failures = 0
        checked = 0
        for analysis in queryset.iterator():
            checked += 1
            result = AnalysisEvent.verify_chain(analysis.id)
            if not result['valid']:
                failures += 1
                self.stderr.write(self.style.ERROR(f'INVALID chain for analysis {analysis.id}'))

        if failures:
            raise CommandError(f'Audit verification failed for {failures} of {checked} analyses.')
        self.stdout.write(self.style.SUCCESS(f'Verified {checked} analysis audit chain(s) with 0 integrity errors.'))
