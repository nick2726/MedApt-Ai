"""Executable CLI pipeline to run and persist reproducible Phase 5 benchmarks."""

from __future__ import annotations

import json
import os
import platform
import sys

from django.conf import settings
from django.core.management.base import BaseCommand

from research_eval.adaptive_eval import run_adaptive_intelligence_benchmark
from research_eval.models import BenchmarkRun
from research_eval.performance_and_cost import run_system_performance_benchmark
from research_eval.rag_benchmark import run_phase5_rag_ablation
from research_eval.safety_benchmark import run_safety_benchmark


class Command(BaseCommand):
    help = 'Run reproducible Phase 5 benchmarks (adaptive, rag, safety, performance) and persist BenchmarkRun artifacts.'

    def add_arguments(self, parser):
        parser.add_argument('--suite', choices=['all', 'adaptive', 'rag', 'safety', 'performance'], default='all')
        parser.add_argument('--output', default='phase5_benchmark_report.json')

    def handle(self, *args, **options):
        suite = options['suite']
        runners = {
            'adaptive': run_adaptive_intelligence_benchmark,
            'rag': run_phase5_rag_ablation,
            'safety': run_safety_benchmark,
            'performance': run_system_performance_benchmark,
        }
        targets = list(runners.keys()) if suite == 'all' else [suite]
        env_info = {'pythonVersion': sys.version.split()[0], 'djangoDebug': bool(settings.DEBUG)}
        hw_info = {'platform': platform.platform(), 'cpuCount': os.cpu_count(), 'gpuAvailable': False}

        report = {'environment': env_info, 'hardware': hw_info, 'suites': {}}
        for rt in targets:
            self.stdout.write(f'Running Phase 5 suite: {rt}...')
            metrics = runners[rt]()
            run = BenchmarkRun.objects.create(
                run_type=rt,
                software_env=env_info,
                hardware_info=hw_info,
                metrics_payload=metrics,
                artifacts_paths=[options['output']],
            )
            report['suites'][rt] = {'runId': str(run.id), 'metrics': metrics}

        out_path = os.path.join(settings.BASE_DIR, options['output'])
        with open(out_path, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2)
        self.stdout.write(self.style.SUCCESS(f'Saved Phase 5 benchmark artifact to {out_path}'))
