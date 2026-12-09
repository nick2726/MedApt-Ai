from datetime import timedelta
from importlib.util import find_spec
from pathlib import Path
import os
import sys
from dotenv import load_dotenv
from .env_validation import (
    parse_database_url,
    parse_positive_int,
    validate_allowed_hosts,
    validate_cookie_samesite,
    validate_secret_key,
)
from .integration_config import IntegrationConfig

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / '.env')


# Quick-start development settings - unsuitable for production
# See https://docs.djangoproject.com/en/5.2/howto/deployment/checklist/

# Production deployments must provide these values through environment variables.
DEBUG = os.getenv('DJANGO_DEBUG', 'false').lower() in ('1', 'true', 'yes')
SECRET_KEY = validate_secret_key(os.getenv('DJANGO_SECRET_KEY'), debug=DEBUG)
ALLOWED_HOSTS = validate_allowed_hosts(os.getenv('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1'), debug=DEBUG)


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
    'knowledge_service.apps.KnowledgeServiceConfig',
    'research_eval.apps.ResearchEvalConfig',
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
]

MIDDLEWARE = [
    'core.middleware.RequestIDMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    *(
        ['whitenoise.middleware.WhiteNoiseMiddleware']
        if find_spec('whitenoise') is not None
        else []
    ),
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
COOKIE_SECURE = os.getenv('DJANGO_COOKIE_SECURE', 'false' if DEBUG else 'true').lower() in ('1', 'true', 'yes')
COOKIE_SAMESITE = validate_cookie_samesite(os.getenv('COOKIE_SAMESITE', 'Lax'))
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
XRAY_MAX_UPLOAD_BYTES = parse_positive_int('XRAY_MAX_UPLOAD_BYTES', 10 * 1024 * 1024, minimum=1024, maximum=100 * 1024 * 1024)
XRAY_MAX_PIXEL_COUNT = parse_positive_int('XRAY_MAX_PIXEL_COUNT', 25_000_000, minimum=16_384, maximum=200_000_000)
XRAY_MAX_AUDIO_BYTES = parse_positive_int('XRAY_MAX_AUDIO_BYTES', 10 * 1024 * 1024, minimum=1024, maximum=50 * 1024 * 1024)
DATA_UPLOAD_MAX_MEMORY_SIZE = XRAY_MAX_UPLOAD_BYTES
FILE_UPLOAD_MAX_MEMORY_SIZE = XRAY_MAX_UPLOAD_BYTES

# Database
# https://docs.djangoproject.com/en/5.2/ref/settings/#databases

postgres_db = parse_database_url(os.getenv("DATABASE_URL"))

if postgres_db:
    DATABASES = {'default': postgres_db}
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

_TESTING = len(sys.argv) > 1 and sys.argv[1] == 'test'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'auth_service.authentication.CookieJWTAuthentication',
    ),
    'EXCEPTION_HANDLER': 'core.exceptions.custom_exception_handler',
    'DEFAULT_THROTTLE_CLASSES': (
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
        'rest_framework.throttling.ScopedRateThrottle',
    ),
    'DEFAULT_THROTTLE_RATES': {
        'anon': os.getenv('THROTTLE_ANON', '1000/minute' if _TESTING else '60/hour'),
        'user': os.getenv('THROTTLE_USER', '1000/minute' if _TESTING else '240/hour'),
        'auth_login': os.getenv('THROTTLE_AUTH_LOGIN', '1000/minute' if _TESTING else '15/minute'),
        'auth_signup': os.getenv('THROTTLE_AUTH_SIGNUP', '1000/minute' if _TESTING else '10/hour'),
        'auth_refresh': os.getenv('THROTTLE_AUTH_REFRESH', '1000/minute' if _TESTING else '60/hour'),
        'inference': os.getenv('THROTTLE_INFERENCE', '1000/minute' if _TESTING else '30/hour'),
        'stt': os.getenv('THROTTLE_STT', '1000/minute' if _TESTING else '30/hour'),
        'actions': os.getenv('THROTTLE_ACTIONS', '1000/minute' if _TESTING else '120/hour'),
    },
}

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'filters': {
        'request_id': {
            '()': 'core.logging_utils.RequestIDFilter',
        },
        'redact_sensitive': {
            '()': 'core.logging_utils.SensitiveDataFilter',
        },
    },
    'formatters': {
        'json': {
            '()': 'core.logging_utils.JsonFormatter',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'filters': ['request_id', 'redact_sensitive'],
            'formatter': 'json',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': os.getenv('LOG_LEVEL', 'INFO'),
    },
    'loggers': {
        'django.request': {
            'handlers': ['console'],
            'level': 'WARNING',
            'propagate': False,
        },
    },
}

CORS_ALLOW_ALL_ORIGINS = False
X_FRAME_OPTIONS = 'DENY'
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

if not DEBUG:
    SECURE_SSL_REDIRECT = os.getenv('DJANGO_SECURE_SSL_REDIRECT', 'true').lower() in ('1', 'true', 'yes')
    SESSION_COOKIE_SECURE = COOKIE_SECURE
    CSRF_COOKIE_SECURE = COOKIE_SECURE
    SESSION_COOKIE_HTTPONLY = True
    SESSION_COOKIE_SAMESITE = 'Lax'
    CSRF_COOKIE_SAMESITE = 'Lax'
    if SECURE_SSL_REDIRECT:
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
STATIC_ROOT = BASE_DIR / 'staticfiles'

# Default primary key field type
# https://docs.djangoproject.com/en/5.2/ref/settings/#default-auto-field

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

AUTH_USER_MODEL = 'auth_service.CustomUser'
