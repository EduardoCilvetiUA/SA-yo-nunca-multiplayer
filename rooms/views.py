from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from django.shortcuts import get_object_or_404
from django.utils import timezone
import redis
import json
import uuid

from .models import Room, Player
from .serializers import RoomSerializer, PlayerSerializer
from .utils import validate_nickname, validate_room_settings
from auth_app.jwt_utils import create_room_token, verify_room_token
from django.conf import settings


redis_client = redis.from_url(settings.REDIS_URL)


@api_view(['POST'])
def create_room(request):
    """Create a new room and return room details with JWT token"""
    nickname = request.data.get('nickname', '').strip()
    room_name = request.data.get('room_name', '').strip()
    lives = request.data.get('lives', 3)
    rounds = request.data.get('rounds', 10)

    # Validate nickname
    is_valid, error = validate_nickname(nickname)
    if not is_valid:
        return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)

    # Validate game settings
    is_valid, error = validate_room_settings(lives, rounds)
    if not is_valid:
        return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)

    # Generate unique player ID
    player_id = str(uuid.uuid4())

    # Create room
    room = Room.objects.create(
        name=room_name,
        host_id=player_id,
        lives_count=lives,
        rounds_count=rounds
    )

    # Create host player
    player = Player.objects.create(
        room=room,
        player_id=player_id,
        nickname=nickname,
        is_host=True,
        lives=lives
    )

    # Cache room in Redis
    redis_client.setex(
        f'room:{room.room_code}',
        3600,  # 1 hour TTL
        json.dumps({
            'room_id': room.id,
            'host_id': player_id,
            'is_active': True
        })
    )

    # Create JWT token
    token = create_room_token(room.room_code, player_id, is_host=True)

    serializer = RoomSerializer(room)
    return Response({
        'room': serializer.data,
        'player': PlayerSerializer(player).data,
        'token': token
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
def join_room(request, room_code):
    """Join an existing room"""
    nickname = request.data.get('nickname', '').strip()

    # Validate nickname
    is_valid, error = validate_nickname(nickname)
    if not is_valid:
        return Response({'error': error}, status=status.HTTP_400_BAD_REQUEST)

    # Get room
    room = get_object_or_404(Room, room_code=room_code, is_active=True)

    # Check if room is locked
    if room.is_locked:
        return Response({'error': 'Room is locked'}, status=status.HTTP_403_FORBIDDEN)

    # Check if room is full
    active_players = room.players.filter(is_connected=True).count()
    if active_players >= room.max_players:
        return Response({'error': 'Room is full'}, status=status.HTTP_403_FORBIDDEN)

    # Generate unique player ID
    player_id = str(uuid.uuid4())

    # Create player
    player = Player.objects.create(
        room=room,
        player_id=player_id,
        nickname=nickname,
        is_host=False,
        lives=room.lives_count
    )

    # Create JWT token
    token = create_room_token(room.room_code, player_id, is_host=False)

    serializer = RoomSerializer(room)
    return Response({
        'room': serializer.data,
        'player': PlayerSerializer(player).data,
        'token': token
    })


@api_view(['GET'])
def get_room(request, room_code):
    """Get room details"""
    room = get_object_or_404(Room, room_code=room_code, is_active=True)
    serializer = RoomSerializer(room)
    return Response(serializer.data)


@api_view(['GET'])
def list_rooms(request):
    """List active rooms"""
    rooms = Room.objects.filter(is_active=True, is_locked=False).order_by('-created_at')[:20]
    serializer = RoomSerializer(rooms, many=True)
    return Response(serializer.data)


@api_view(['POST'])
def update_room_settings(request, room_code):
    """Update room settings (host only)"""
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not token:
        return Response({'error': 'Authorization token required'}, status=status.HTTP_401_UNAUTHORIZED)

    payload = verify_room_token(token)
    if not payload or not payload.get('is_host'):
        return Response({'error': 'Only host can update room settings'}, status=status.HTTP_403_FORBIDDEN)

    room = get_object_or_404(Room, room_code=room_code, is_active=True)

    # Update settings
    if 'is_locked' in request.data:
        room.is_locked = request.data['is_locked']
    if 'max_players' in request.data:
        max_players = request.data['max_players']
        if 2 <= max_players <= 10:
            room.max_players = max_players

    room.save()

    serializer = RoomSerializer(room)
    return Response(serializer.data)


@api_view(['POST'])
def close_room(request, room_code):
    """Close a room (host only)"""
    token = request.headers.get('Authorization', '').replace('Bearer ', '')
    if not token:
        return Response({'error': 'Authorization token required'}, status=status.HTTP_401_UNAUTHORIZED)

    payload = verify_room_token(token)
    if not payload or not payload.get('is_host'):
        return Response({'error': 'Only host can close room'}, status=status.HTTP_403_FORBIDDEN)

    room = get_object_or_404(Room, room_code=room_code, is_active=True)
    room.is_active = False
    room.save()

    # Remove from Redis cache
    redis_client.delete(f'room:{room_code}')

    return Response({'message': 'Room closed successfully'})
