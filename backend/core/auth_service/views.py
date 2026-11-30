from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.csrf import csrf_protect
from rest_framework import status
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken, TokenError

from auth_service.authentication import CookieJWTAuthentication
from .serializers import UserSerializer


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


@api_view(['GET'])
def csrf_token_view(request):
    """Issue the CSRF cookie required before unsafe cross-origin requests."""
    response = JsonResponse({'csrfToken': get_token(request)})
    response['Cache-Control'] = 'no-store'
    return response


@api_view(['POST'])
@csrf_protect
def signup_view(request):
    serializer = UserSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['POST'])
@csrf_protect
def login_view(request):
    username = request.data.get('username')
    password = request.data.get('password')
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response({'error': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)
    refresh = RefreshToken.for_user(user)
    response = Response({
        'message': 'Login successful',
        'user': UserSerializer(user).data,
        'authMode': 'httpOnly_cookie',
    })
    return _set_auth_cookies(response, refresh)


@api_view(['POST'])
@csrf_protect
def refresh_view(request):
    refresh_value = request.COOKIES.get(settings.REFRESH_TOKEN_COOKIE_NAME)
    if not refresh_value:
        return Response({'error': 'Refresh session is missing'}, status=status.HTTP_401_UNAUTHORIZED)
    try:
        old_refresh = RefreshToken(refresh_value)
        user_id = old_refresh.get('user_id')
        user = get_user_model().objects.get(pk=user_id)
        old_refresh.blacklist()
        refresh = RefreshToken.for_user(user)
        response = Response({'message': 'Session refreshed', 'authMode': 'httpOnly_cookie'})
        return _set_auth_cookies(response, refresh)
    except (TokenError, get_user_model().DoesNotExist):
        return _clear_auth_cookies(Response({'error': 'Invalid or expired refresh session'}, status=status.HTTP_401_UNAUTHORIZED))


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
