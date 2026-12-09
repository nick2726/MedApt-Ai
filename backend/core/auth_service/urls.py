from django.urls import path
from . import views

urlpatterns = [
    path('signup/', views.signup_view, name='signup'),
    path('login/', views.login_view, name='login'),
    path('google/start/', views.google_start_view, name='google-start'),
    path('google/callback/', views.google_callback_view, name='google-callback'),
    path('refresh/', views.refresh_view, name='refresh'),
    path('csrf/', views.csrf_token_view, name='csrf'),
    path('session/', views.session_view, name='session'),
    path('logout/', views.logout_view, name='logout'),
    path('profile/', views.profile_view, name='profile'),
]