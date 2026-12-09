"""Idempotent CLI command to initialize curated medical literature corpus and cached embeddings."""

from __future__ import annotations

from django.core.management.base import BaseCommand

from knowledge_service.seed_corpus import seed_default_corpus


class Command(BaseCommand):
    help = 'Seed the allowlisted open-access knowledge base documents and precompute local embeddings.'

    def handle(self, *args, **options):
        summary = seed_default_corpus()
        self.stdout.write(
            self.style.SUCCESS(
                f"Knowledge corpus ready (active docs={summary.get('totalActiveDocs', 0)}, "
                f"ingested={summary.get('ingested', 0)}, skipped={summary.get('duplicate_skipped', 0)})."
            )
        )
