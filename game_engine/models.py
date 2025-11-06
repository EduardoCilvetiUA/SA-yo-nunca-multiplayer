from django.db import models
from rooms.models import Room, Player


class Match(models.Model):
    room = models.ForeignKey(Room, on_delete=models.CASCADE, related_name='matches')
    started_at = models.DateTimeField(auto_now_add=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    winner = models.ForeignKey(Player, on_delete=models.SET_NULL, null=True, blank=True, related_name='won_matches')
    total_rounds = models.IntegerField(default=10)
    completed_rounds = models.IntegerField(default=0)
    game_data = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = 'matches'
        ordering = ['-started_at']
        indexes = [
            models.Index(fields=['room', 'started_at']),
        ]

    def __str__(self):
        return f"Match in {self.room.room_code}"


class MatchPlayer(models.Model):
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name='match_players')
    player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name='match_participations')
    final_lives = models.IntegerField(default=3)
    placement = models.IntegerField(null=True, blank=True)
    stats = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = 'match_players'
        unique_together = ['match', 'player']

    def __str__(self):
        return f"{self.player.nickname} in match {self.match.id}"


class Round(models.Model):
    match = models.ForeignKey(Match, on_delete=models.CASCADE, related_name='rounds')
    round_number = models.IntegerField()
    active_player = models.ForeignKey(Player, on_delete=models.CASCADE, related_name='active_rounds')
    statement = models.TextField()
    responses = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'rounds'
        unique_together = ['match', 'round_number']
        ordering = ['round_number']

    def __str__(self):
        return f"Round {self.round_number} of match {self.match.id}"
