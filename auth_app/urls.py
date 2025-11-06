from django.urls import path
from . import views

urlpatterns = [
    path('verify/', views.verify_token, name='verify_token'),
    path('refresh/', views.refresh_token_view, name='refresh_token'),
]
