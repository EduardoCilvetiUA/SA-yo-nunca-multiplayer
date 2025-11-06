from django.urls import path
from . import views

urlpatterns = [
    path('create/', views.create_room, name='create_room'),
    path('list/', views.list_rooms, name='list_rooms'),
    path('<str:room_code>/', views.get_room, name='get_room'),
    path('<str:room_code>/join/', views.join_room, name='join_room'),
    path('<str:room_code>/settings/', views.update_room_settings, name='update_room_settings'),
    path('<str:room_code>/close/', views.close_room, name='close_room'),
]
