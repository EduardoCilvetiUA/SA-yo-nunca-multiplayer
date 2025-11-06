from django.contrib import admin
from .models import Match, MatchPlayer, Round


@admin.register(Match)
class MatchAdmin(admin.ModelAdmin):
    list_display = ['id', 'room', 'started_at', 'finished_at', 'winner']
    list_filter = ['started_at', 'finished_at']
    search_fields = ['room__room_code']


@admin.register(MatchPlayer)
class MatchPlayerAdmin(admin.ModelAdmin):
    list_display = ['match', 'player', 'final_lives', 'placement']
    list_filter = ['placement']


@admin.register(Round)
class RoundAdmin(admin.ModelAdmin):
    list_display = ['match', 'round_number', 'active_player', 'created_at']
    list_filter = ['created_at']
