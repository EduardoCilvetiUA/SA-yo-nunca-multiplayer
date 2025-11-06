from django.urls import path
from . import views

urlpatterns = [
    path('match/start/', views.start_match, name='start_match'),
    path('match/<int:match_id>/result/', views.save_match_result, name='save_match_result'),
    path('match/<int:match_id>/round/', views.save_round, name='save_round'),
    path('history/<str:room_code>/', views.get_match_history, name='get_match_history'),
]
