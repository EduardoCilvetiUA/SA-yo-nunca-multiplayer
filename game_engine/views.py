from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from django.shortcuts import get_object_or_404
from django.utils import timezone

from .models import Match, MatchPlayer, Round
from .serializers import MatchSerializer, RoundSerializer
from rooms.models import Room, Player
from auth_app.jwt_utils import verify_room_token


@api_view(['POST'])
def start_match(request):
    """Start a new match (host only)"""
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not token:
        return Response({'error': 'Authorization token required'}, status=status.HTTP_401_UNAUTHORIZED)

    payload = verify_room_token(token)
    if not payload or not payload.get('is_host'):
        return Response({'error': 'Only host can start a match'}, status=status.HTTP_403_FORBIDDEN)

    room_code = payload['room_code']
    room = get_object_or_404(Room, room_code=room_code, is_active=True)

    # Create match
    match = Match.objects.create(
        room=room,
        total_rounds=room.rounds_count
    )

    # Add all connected players to match
    players = room.players.filter(is_connected=True)
    for player in players:
        MatchPlayer.objects.create(
            match=match,
            player=player,
            final_lives=player.lives
        )

    serializer = MatchSerializer(match)
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def save_match_result(request, match_id):
    """Save match result (host only)"""
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not token:
        return Response({'error': 'Authorization token required'}, status=status.HTTP_401_UNAUTHORIZED)

    payload = verify_room_token(token)
    if not payload or not payload.get('is_host'):
        return Response({'error': 'Only host can save results'}, status=status.HTTP_403_FORBIDDEN)

    match = get_object_or_404(Match, id=match_id)

    # Update match
    match.finished_at = timezone.now()
    match.completed_rounds = request.data.get('completed_rounds', match.completed_rounds)
    match.game_data = request.data.get('game_data', {})

    # Update winner if provided
    winner_id = request.data.get('winner_id')
    if winner_id:
        try:
            winner = Player.objects.get(player_id=winner_id, room=match.room)
            match.winner = winner
        except Player.DoesNotExist:
            pass

    match.save()

    # Update player stats
    players_data = request.data.get('players', [])
    for player_data in players_data:
        player_id = player_data.get('player_id')
        try:
            player = Player.objects.get(player_id=player_id, room=match.room)
            match_player = MatchPlayer.objects.get(match=match, player=player)
            match_player.final_lives = player_data.get('lives', 0)
            match_player.placement = player_data.get('placement')
            match_player.stats = player_data.get('stats', {})
            match_player.save()

            # Update player lives
            player.lives = player_data.get('lives', 0)
            player.save()
        except (Player.DoesNotExist, MatchPlayer.DoesNotExist):
            continue

    serializer = MatchSerializer(match)
    return Response(serializer.data)


@api_view(['POST'])
def save_round(request, match_id):
    """Save a round result"""
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not token:
        return Response({'error': 'Authorization token required'}, status=status.HTTP_401_UNAUTHORIZED)

    payload = verify_room_token(token)
    if not payload or not payload.get('is_host'):
        return Response({'error': 'Only host can save rounds'}, status=status.HTTP_403_FORBIDDEN)

    match = get_object_or_404(Match, id=match_id)

    round_number = request.data.get('round_number')
    active_player_id = request.data.get('active_player_id')
    statement = request.data.get('statement', '')
    responses = request.data.get('responses', {})

    try:
        active_player = Player.objects.get(player_id=active_player_id, room=match.room)
    except Player.DoesNotExist:
        return Response({'error': 'Invalid player'}, status=status.HTTP_400_BAD_REQUEST)

    # Create or update round
    round_obj, created = Round.objects.update_or_create(
        match=match,
        round_number=round_number,
        defaults={
            'active_player': active_player,
            'statement': statement,
            'responses': responses
        }
    )

    serializer = RoundSerializer(round_obj)
    return Response(serializer.data, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


@api_view(['GET'])
def get_match_history(request, room_code):
    """Get match history for a room"""
    room = get_object_or_404(Room, room_code=room_code)
    matches = Match.objects.filter(room=room, finished_at__isnull=False).order_by('-finished_at')[:10]
    serializer = MatchSerializer(matches, many=True)
    return Response(serializer.data)
