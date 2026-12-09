import logging
import secrets
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.shortcuts import redirect
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework_simplejwt.tokens import RefreshToken, TokenError

from auth_service.authentication import CookieJWTAuthentication
from .serializers import UserSerializer

logger = logging.getLogger(__name__)

GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
GOOGLE_STATE_COOKIE = 'google_oauth_state'


def _cookie_kwargs(max_age):
    return {
        'max_age': max_age,
        'httponly': True,
        'secure': settings.COOKIE_SECURE,
        'samesite': settings.COOKIE_SAMESITE,
        'domain': settings.COOKIE_DOMAIN,
    }


def _set_auth_cookies(response, refresh):
    response.set_cookie(
        settings.ACCESS_TOKEN_COOKIE_NAME,
        str(refresh.access_token),
        **_cookie_kwargs(int(settings.SIMPLE_JWT['ACCESS_TOKEN_LIFETIME'].total_seconds())),
    )
    response.set_cookie(
        settings.REFRESH_TOKEN_COOKIE_NAME,
        str(refresh),
        **_cookie_kwargs(int(settings.SIMPLE_JWT['REFRESH_TOKEN_LIFETIME'].total_seconds())),
    )
    return response


def _clear_auth_cookies(response):
    response.delete_cookie(settings.ACCESS_TOKEN_COOKIE_NAME, domain=settings.COOKIE_DOMAIN, samesite=settings.COOKIE_SAMESITE)
    response.delete_cookie(settings.REFRESH_TOKEN_COOKIE_NAME, domain=settings.COOKIE_DOMAIN, samesite=settings.COOKIE_SAMESITE)
    return response


def _google_is_configured():
    return bool(
        settings.GOOGLE_CLIENT_ID
        and settings.GOOGLE_CLIENT_SECRET
        and settings.GOOGLE_REDIRECT_URI
    )


def _google_result(status_value):
    return redirect(
        f'{settings.FRONTEND_URL}/auth/google/callback/?'
        f'{urlencode({"status": status_value})}'
    )


def _google_user_from_claims(claims):
    email = str(claims.get('email', '')).strip().lower()
    if not email or not claims.get('email_verified'):
        raise ValueError('Google did not provide a verified email address.')

    User = get_user_model()
    user = User.objects.filter(email__iexact=email).order_by('id').first()
    first_name = str(claims.get('given_name', '')).strip()
    last_name = str(claims.get('family_name', '')).strip()

    if user is None:
        username_base = ''.join(
            character if character.isalnum() or character in '._-' else '_'
            for character in email.split('@', 1)[0]
        ).strip('_')[:120] or 'google_user'
        username = username_base
        suffix = 1
        while User.objects.filter(username=username).exists():
            suffix += 1
            username = f'{username_base[: max(1, 120 - len(str(suffix)) - 1)]}_{suffix}'

        user = User(
            username=username,
            email=email,
            first_name=first_name,
            last_name=last_name,
            is_verified=True,
        )
        user.set_unusable_password()
        user.save()
    else:
        if not user.is_active:
            raise PermissionError('Account is inactive.')
        changed = False
        if not user.is_verified:
            user.is_verified = True
            changed = True
        if first_name and not user.first_name:
            user.first_name = first_name
            changed = True
        if last_name and not user.last_name:
            user.last_name = last_name
            changed = True
        if changed:
            user.save(update_fields=['is_verified', 'first_name', 'last_name'])

    return user


def csrf_failure(request, reason=''):
    """Return an API response instead of Django's HTML CSRF debug page."""
    return JsonResponse(
        {'error': 'CSRF validation failed. Refresh the page and try again.', 'code': 'csrf_failed'},
        status=403,
    )


@api_view(['GET'])
@authentication_classes([])
@permission_classes([])
def csrf_token_view(request):
    """Issue the CSRF cookie required before unsafe cross-origin requests."""
    response = JsonResponse({'csrfToken': get_token(request)})
    response['Cache-Control'] = 'no-store'
    return response


@api_view(['GET'])
@authentication_classes([])
@permission_classes([])
def session_view(request):
    """Report active HttpOnly cookie session state cleanly and issue a CSRF token."""
    csrf_token = get_token(request)
    has_refresh = bool(request.COOKIES.get(settings.REFRESH_TOKEN_COOKIE_NAME))
    user = None
    try:
        auth_result = CookieJWTAuthentication().authenticate(request)
        if auth_result is not None:
            user = auth_result[0]
    except (AuthenticationFailed, TokenError):
        user = None

    if user is not None:
        response = Response({
            'authenticated': True,
            'hasRefreshSession': True,
            'user': UserSerializer(user).data,
            'csrfToken': csrf_token,
        })
    else:
        response = Response({
            'authenticated': False,
            'hasRefreshSession': has_refresh,
            'user': None,
            'csrfToken': csrf_token,
        })
    response['Cache-Control'] = 'no-store'
    return response


@api_view(['GET'])
@authentication_classes([])
@permission_classes([])
def google_start_view(request):
    """Start Google OAuth without exposing tokens to the browser."""
    if not _google_is_configured():
        return _google_result('not_configured')

    state = secrets.token_urlsafe(32)
    query = urlencode({
        'client_id': settings.GOOGLE_CLIENT_ID,
        'redirect_uri': settings.GOOGLE_REDIRECT_URI,
        'response_type': 'code',
        'scope': 'openid email profile',
        'state': state,
        'access_type': 'offline',
        'prompt': 'select_account',
    })
    response = redirect(f'{GOOGLE_AUTHORIZATION_ENDPOINT}?{query}')
    response.set_cookie(
        GOOGLE_STATE_COOKIE,
        state,
        max_age=600,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite='Lax',
        path='/auth/google/',
    )
    return response


@api_view(['GET'])
@authentication_classes([])
@permission_classes([])
def google_callback_view(request):
    """Exchange the Google authorization code and establish our cookie session."""
    if not _google_is_configured():
        return _google_result('not_configured')

    state = request.GET.get('state', '')
    saved_state = request.COOKIES.get(GOOGLE_STATE_COOKIE, '')
    code = request.GET.get('code', '')
    if not code or not state or not saved_state or not secrets.compare_digest(state, saved_state):
        return _google_result('invalid_state')

    try:
        token_response = requests.post(
            GOOGLE_TOKEN_ENDPOINT,
            data={
                'code': code,
                'client_id': settings.GOOGLE_CLIENT_ID,
                'client_secret': settings.GOOGLE_CLIENT_SECRET,
                'redirect_uri': settings.GOOGLE_REDIRECT_URI,
                'grant_type': 'authorization_code',
            },
            timeout=10,
        )
        token_response.raise_for_status()
        token_payload = token_response.json()
        google_id_token = token_payload.get('id_token')
        if not google_id_token:
            raise ValueError('Google did not return an identity token.')

        from google.auth.transport import requests as google_requests
        from google.oauth2 import id_token

        claims = id_token.verify_oauth2_token(
            google_id_token,
            google_requests.Request(),
            settings.GOOGLE_CLIENT_ID,
        )
        user = _google_user_from_claims(claims)
        refresh = RefreshToken.for_user(user)
        response = _google_result('success')
        response = _set_auth_cookies(response, refresh)
        response.delete_cookie(GOOGLE_STATE_COOKIE, path='/auth/google/')
        return response
    except PermissionError:
        return _google_result('inactive')
    except (requests.RequestException, ValueError, KeyError, TypeError):
        logger.warning('Google OAuth callback failed')
        return _google_result('error')


@api_view(['POST'])
@authentication_classes([])
@permission_classes([])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def signup_view(request):
    serializer = UserSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


signup_view.cls.throttle_scope = 'auth_signup'


@api_view(['POST'])
@authentication_classes([])
@permission_classes([])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def login_view(request):
    username = str(request.data.get('username') or '').strip()
    password = request.data.get('password') or ''
    if not username or not password:
        return Response({'error': 'Username and password are required'}, status=status.HTTP_400_BAD_REQUEST)
    user = authenticate(request, username=username, password=password)
    if user is None or not user.is_active:
        logger.info('Failed login attempt')
        return Response({'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)
    refresh = RefreshToken.for_user(user)
    response = Response({
        'message': 'Login successful',
        'user': UserSerializer(user).data,
        'authMode': 'httpOnly_cookie',
    })
    return _set_auth_cookies(response, refresh)


login_view.cls.throttle_scope = 'auth_login'


@api_view(['POST'])
@authentication_classes([])
@permission_classes([])
@throttle_classes([ScopedRateThrottle])
@csrf_protect
def refresh_view(request):
    refresh_value = request.COOKIES.get(settings.REFRESH_TOKEN_COOKIE_NAME)
    if not refresh_value:
        return Response({'error': 'Refresh session is missing'}, status=status.HTTP_401_UNAUTHORIZED)
    try:
        old_refresh = RefreshToken(refresh_value)
        user_id = old_refresh.get('user_id')
        user = get_user_model().objects.get(pk=user_id, is_active=True)
        old_refresh.blacklist()
        refresh = RefreshToken.for_user(user)
        response = Response({'message': 'Session refreshed', 'authMode': 'httpOnly_cookie'})
        return _set_auth_cookies(response, refresh)
    except (TokenError, get_user_model().DoesNotExist):
        return _clear_auth_cookies(Response({'error': 'Invalid or expired refresh session'}, status=status.HTTP_401_UNAUTHORIZED))


refresh_view.cls.throttle_scope = 'auth_refresh'


@api_view(['POST'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
@csrf_protect
def logout_view(request):
    refresh_value = request.COOKIES.get(settings.REFRESH_TOKEN_COOKIE_NAME)
    if refresh_value:
        try:
            RefreshToken(refresh_value).blacklist()
        except TokenError:
            pass
    return _clear_auth_cookies(Response({'message': 'Logout successful'}, status=status.HTTP_200_OK))


@api_view(['GET'])
@authentication_classes([CookieJWTAuthentication])
@permission_classes([IsAuthenticated])
def profile_view(request):
    return Response(UserSerializer(request.user).data)
