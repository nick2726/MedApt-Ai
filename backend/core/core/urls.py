"""
URL configuration for core project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path, include
from django.http import JsonResponse
from .health import health_view, ready_view

def api_info(request):
    """API information endpoint"""
    return JsonResponse({
        'message': 'MedAdapt AI Analysis API',
        'version': '1.0.0',
        'endpoints': {
            'health': '/health/',
            'ready': '/ready/',
            'admin': '/admin/',
            'auth': {
                'signup': '/auth/signup/',
                'login': '/auth/login/',
                'logout': '/auth/logout/',
                'refresh': '/auth/refresh/',
                'csrf': '/auth/csrf/',
                'session': '/auth/session/',
                'profile': '/auth/profile/'
            },
            'api': {
                'upload_scan': '/api/upload-scan',
                'multimodal_diagnosis': '/api/diagnosis/multimodal',
                'review_queue': '/api/review-queue',
                'review_workflow': '/api/review-queue/<analysis-id>/workflow',
                'integration_status': '/api/integrations/status',
            }
        }
    })

urlpatterns = [
    path('', api_info, name='api_info'),
    path('health/', health_view, name='health'),
    path('ready/', ready_view, name='ready'),
    path('admin/', admin.site.urls),
    path('auth/', include('auth_service.urls')),
    path('api/', include('imaging_service.urls')),
    path('api/knowledge/', include('knowledge_service.urls')),
    path('api/research/', include('research_eval.urls')),
]
