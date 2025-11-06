from django.db import models
import string
import random


def generate_room_code():
    """Generate a unique 6-digit room code"""
    return ''.join(random.choices(string.digits, k=6))


class Room(models.Model):
    room_code = models.CharField(max_length=6, unique=True, default=generate_room_code)
    name = models.CharField(max_length=100, blank=True)
    host_id = models.CharField(max_length=100)
    is_locked = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    max_players = models.IntegerField(default=10)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Game settings
    lives_count = models.IntegerField(default=3)
    rounds_count = models.IntegerField(default=10)

    class Meta:
        db_table = 'rooms'
        indexes = [
            models.Index(fields=['room_code']),
            models.Index(fields=['is_active', 'created_at']),
        ]

    def __str__(self):
        return f"Room {self.room_code}"


class Player(models.Model):
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name='players')
    player_id = models.CharField(max_length=100)
    nickname = models.CharField(max_length=50)
    is_host = models.BooleanField(default=False)
    is_connected = models.BooleanField(default=True)
    is_muted = models.BooleanField(default=False)
    lives = models.IntegerField(default=3)
    joined_at = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'players'
        unique_together = ['room', 'player_id']
        indexes = [
            models.Index(fields=['room', 'is_connected']),
        ]

    def __str__(self):
        return f"{self.nickname} in {self.room.room_code}"


class Message(models.Model):
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name='messages')
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name='messages', null=True)
    content = models.TextField()
    message_type = models.CharField(
        max_length=20,
        choices=[
            ('chat', 'Chat'),
            ('system', 'System'),
            ('game', 'Game'),
        ],
        default='chat'
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'messages'
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['room', 'created_at']),
        ]

    def __str__(self):
        return f"Message in {self.room.room_code}"
