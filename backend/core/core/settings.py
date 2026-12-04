from datetime import timedelta
from pathlib import Path
import os
from dotenv import load_dotenv
from urllib.parse import urlparse
from django.core.exceptions import ImproperlyConfigured
from .integration_config import IntegrationConfig

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/

# Production deployments must provide these values through environment variables.
DEBUG = os.getenv('DJANGO_DEBUG', 'false').lower() in ('1', 'true', 'yes')
SECRET_KEY = os.getenv('DJANGO_SECRET_KEY')
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = 'development-only-insecure-key-change-me'
    else:
        raise ImproperlyConfigured('DJANGO_SECRET_KEY must be set when DJANGO_DEBUG is false')

ALLOWED_HOSTS = [host.strip() for host in os.getenv('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1').split(',') if host.strip()]


# Application definition

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'auth_service.apps.AuthServiceConfig',
    'imaging_service.apps.ImagingServiceConfig',
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware', 
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'core.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'core.wsgi.application'

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=2),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
}

# JWTs are delivered in HttpOnly cookies rather than browser-readable storage.
ACCESS_TOKEN_COOKIE_NAME = os.getenv('ACCESS_TOKEN_COOKIE_NAME', 'xray_access')
REFRESH_TOKEN_COOKIE_NAME = os.getenv('REFRESH_TOKEN_COOKIE_NAME', 'xray_refresh')
COOKIE_SECURE = not DEBUG
COOKIE_SAMESITE = os.getenv('COOKIE_SAMESITE', 'Lax')
COOKIE_DOMAIN = os.getenv('COOKIE_DOMAIN') or None

# Google OAuth is disabled until all three values are configured. Keeping the
# defaults empty makes an accidental partially configured deployment fail closed.
GOOGLE_CLIENT_ID = os.getenv('GOOGLE_CLIENT_ID', '').strip()
GOOGLE_CLIENT_SECRET = os.getenv('GOOGLE_CLIENT_SECRET', '').strip()
GOOGLE_REDIRECT_URI = os.getenv(
    'GOOGLE_REDIRECT_URI',
    'http://localhost:8000/auth/google/callback/',
).strip()
FRONTEND_URL = os.getenv('FRONTEND_URL', 'http://localhost:3000').rstrip('/')

# Optional RAG/MCP integrations are disabled by default and fail closed when
# enabled without complete server-side configuration. Secret values are kept in
# this process and are never exposed through the status endpoint.
INTEGRATION_CONFIG = IntegrationConfig.from_environment()
RAG_ENABLED = INTEGRATION_CONFIG.rag_enabled
RAG_LLM_PROVIDER = INTEGRATION_CONFIG.rag_llm_provider
RAG_LLM_MODEL = INTEGRATION_CONFIG.rag_llm_model
RAG_EMBEDDING_PROVIDER = INTEGRATION_CONFIG.rag_embedding_provider
RAG_EMBEDDING_MODEL = INTEGRATION_CONFIG.rag_embedding_model
RAG_CORPUS_ID = INTEGRATION_CONFIG.rag_corpus_id
RAG_CORPUS_VERSION = INTEGRATION_CONFIG.rag_corpus_version
RAG_VECTOR_STORE_URL = INTEGRATION_CONFIG.rag_vector_store_url
RAG_MAX_RETRIEVED_CHUNKS = INTEGRATION_CONFIG.rag_max_retrieved_chunks
RAG_MIN_RETRIEVAL_SCORE = INTEGRATION_CONFIG.rag_min_retrieval_score
RAG_MAX_GENERATED_TOKENS = INTEGRATION_CONFIG.rag_max_generated_tokens
RAG_REQUEST_TIMEOUT_SECONDS = INTEGRATION_CONFIG.rag_request_timeout_seconds
MCP_ENABLED = INTEGRATION_CONFIG.mcp_enabled
MCP_SERVER_URL = INTEGRATION_CONFIG.mcp_server_url
MCP_SHARED_SECRET = INTEGRATION_CONFIG.mcp_shared_secret
MCP_REQUEST_TIMEOUT_SECONDS = INTEGRATION_CONFIG.mcp_request_timeout_seconds
INTEGRATION_ALLOWED_ORIGINS = INTEGRATION_CONFIG.allowed_origins
INTEGRATION_AUDIT_MODE = INTEGRATION_CONFIG.audit_mode

CORS_ALLOW_CREDENTIALS = True
DATA_UPLOAD_MAX_MEMORY_SIZE = int(os.getenv('XRAY_MAX_UPLOAD_BYTES', str(10 * 1024 * 1024)))
FILE_UPLOAD_MAX_MEMORY_SIZE = DATA_UPLOAD_MAX_MEMORY_SIZE

# Database
# https://docs.djangoproject.com/en/5.2/ref/settings/#databases

database_url = os.getenv("DATABASE_URL")

if database_url:
    tmpPostgres = urlparse(database_url)
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': tmpPostgres.path.decode('utf-8').replace('/', '') if isinstance(tmpPostgres.path, bytes) else tmpPostgres.path.replace('/', ''),
            'USER': tmpPostgres.username,
            'PASSWORD': tmpPostgres.password,
            'HOST': tmpPostgres.hostname,
            'PORT': 5432,
        }
    }
else:
    # Fallback to SQLite if no DATABASE_URL is provided
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }


# Password validation
# https://docs.djangoproject.com/en/5.2/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]
# Explicit browser origins only; never use CORS_ALLOW_ALL_ORIGINS in production.
_local_frontend_origins = (
    'http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003,'
    'http://127.0.0.1:3000,http://127.0.0.1:3001,http://127.0.0.1:3002,http://127.0.0.1:3003'
)
CORS_ALLOWED_ORIGINS = [origin.strip() for origin in os.getenv(
    'CORS_ALLOWED_ORIGINS',
    _local_frontend_origins,
).split(',') if origin.strip()]

# Keep local development usable when no .env file has been created. Production
# deployments must still provide an explicit CSRF_TRUSTED_ORIGINS allowlist.
_configured_csrf_origins = [origin.strip() for origin in os.getenv(
    'CSRF_TRUSTED_ORIGINS',
    '',
).split(',') if origin.strip()]
_local_csrf_origins = [origin.strip() for origin in _local_frontend_origins.split(',') if origin.strip()]
CSRF_TRUSTED_ORIGINS = list(dict.fromkeys(
    _configured_csrf_origins + (_local_csrf_origins if DEBUG else [])
))
CSRF_FAILURE_VIEW = 'auth_service.views.csrf_failure'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'auth_service.authentication.CookieJWTAuthentication',
    ),
    'DEFAULT_THROTTLE_CLASSES': (
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'anon': '30/hour',
        'user': '120/hour',
    },
}

if not DEBUG:
    SECURE_SSL_REDIRECT = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Lax'
    CSRF_COOKIE_SAMESITE = 'Lax'
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')


# Internationalization
# https://docs.djangoproject.com/en/5.2/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/5.2/howto/static-files/

STATIC_URL = 'static/'

# Default primary key field type
# https://docs.djangoproject.com/en/5.2/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

AUTH_USER_MODEL = 'auth_service.CustomUser'
