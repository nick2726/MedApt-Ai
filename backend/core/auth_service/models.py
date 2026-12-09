from django.contrib.auth.models import AbstractUser
from django.db import models


class CustomUser(AbstractUser):
    ROLE_CLINICIAN = 'clinician'
    ROLE_REVIEWER = 'reviewer'
    ROLE_ADMIN = 'admin'
    ROLE_CHOICES = (
        (ROLE_CLINICIAN, 'Clinician'),
        (ROLE_REVIEWER, 'Reviewer'),
        (ROLE_ADMIN, 'Administrator'),
    )

    bio = models.TextField(max_length=500, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    profile_picture = models.ImageField(upload_to='profile_pics/', null=True, blank=True)
    is_verified = models.BooleanField(default=False)
    phone_number = models.CharField(max_length=15, blank=True)
    role = models.CharField(max_length=24, choices=ROLE_CHOICES, default=ROLE_CLINICIAN)

    def __str__(self):
        return self.username

    @property
    def full_name(self):
        return f'{self.first_name} {self.last_name}'.strip()

    @property
    def has_reviewer_privileges(self) -> bool:
        return bool(self.is_staff or self.is_superuser or self.role in {self.ROLE_REVIEWER, self.ROLE_ADMIN})

    @property
    def has_admin_privileges(self) -> bool:
        return bool(self.is_staff or self.is_superuser or self.role == self.ROLE_ADMIN)
