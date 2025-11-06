from django.contrib import admin
from .models import Room, Player, Message


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ['room_code', 'host_id', 'is_active', 'is_locked', 'created_at']
    list_filter = ['is_active', 'is_locked', 'created_at']
    search_fields = ['room_code', 'host_id']


@admin.register(Player)
class PlayerAdmin(admin.ModelAdmin):
    list_display = ['nickname', 'room', 'is_host', 'is_connected', 'lives', 'joined_at']
    list_filter = ['is_host', 'is_connected', 'joined_at']
    search_fields = ['nickname', 'player_id']


@admin.register(Message)
class MessageAdmin(admin.ModelAdmin):
    list_display = ['room', 'player', 'message_type', 'created_at']
    list_filter = ['message_type', 'created_at']
    search_fields = ['content']
