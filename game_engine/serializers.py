from rest_framework import serializers
from .models import Match, MatchPlayer, Round


class MatchPlayerSerializer(serializers.ModelSerializer):
    player_nickname = serializers.CharField(source='player.nickname', read_only=True)

    class Meta:
        model = MatchPlayer
        fields = ['player', 'player_nickname', 'final_lives', 'placement', 'stats']


class MatchSerializer(serializers.ModelSerializer):
    match_players = MatchPlayerSerializer(many=True, read_only=True)
    room_code = serializers.CharField(source='room.room_code', read_only=True)
    winner_nickname = serializers.CharField(source='winner.nickname', read_only=True)

    class Meta:
        model = Match
        fields = ['id', 'room', 'room_code', 'started_at', 'finished_at',
                  'winner', 'winner_nickname', 'total_rounds', 'completed_rounds',
                  'game_data', 'match_players']


class RoundSerializer(serializers.ModelSerializer):
    active_player_nickname = serializers.CharField(source='active_player.nickname', read_only=True)

    class Meta:
        model = Round
        fields = ['id', 'round_number', 'active_player', 'active_player_nickname',
                  'statement', 'responses', 'created_at']
