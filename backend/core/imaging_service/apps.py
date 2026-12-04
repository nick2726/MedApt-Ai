from django.apps import AppConfig


class ImagingServiceConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'imaging_service'

    def ready(self):
        # Keep Django startup, migrations, and authentication independent from the
        # optional ML runtime. The model is loaded lazily for analysis requests.
        return