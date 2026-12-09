from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import CustomUser


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomUser
        fields = [
            'id',
            'username',
            'email',
            'password',
            'first_name',
            'last_name',
            'role',
            'is_verified',
            'is_staff',
        ]
        extra_kwargs = {
            'password': {'write_only': True},
            'id': {'read_only': True},
            'role': {'read_only': True},
            'is_verified': {'read_only': True},
            'is_staff': {'read_only': True},
            'email': {'required': True, 'allow_blank': False},
        }

    def validate_email(self, value):
        normalized = str(value).strip().lower()
        if not normalized:
            raise serializers.ValidationError('Email is required.')
        if CustomUser.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError('A user with that email already exists.')
        return normalized

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        return CustomUser.objects.create_user(
            username=validated_data['username'],
            password=validated_data['password'],
            email=validated_data['email'],
            first_name=validated_data.get('first_name', ''),
            last_name=validated_data.get('last_name', ''),
        )
