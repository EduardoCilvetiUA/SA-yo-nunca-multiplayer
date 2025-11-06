from rest_framework import serializers
from .models import Room, Player, Message


class PlayerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Player
        fields = ['id', 'player_id', 'nickname', 'is_host', 'is_connected', 'is_muted', 'lives', 'joined_at']


class RoomSerializer(serializers.ModelSerializer):
    players = PlayerSerializer(many=True, read_only=True)
    player_count = serializers.SerializerMethodField()

    class Meta:
        model = Room
        fields = ['id', 'room_code', 'name', 'host_id', 'is_locked', 'is_active',
                  'max_players', 'lives_count', 'rounds_count', 'created_at',
                  'players', 'player_count']

    def get_player_count(self, obj):
        return obj.players.filter(is_connected=True).count()


class MessageSerializer(serializers.ModelSerializer):
    player_nickname = serializers.CharField(source='player.nickname', read_only=True)

    class Meta:
        model = Message
        fields = ['id', 'content', 'message_type', 'player_nickname', 'created_at']
