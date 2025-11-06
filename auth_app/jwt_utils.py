import jwt
import datetime
from django.conf import settings


def create_room_token(room_code, player_id, is_host=False):
    """Create a JWT token for a player in a room"""
    payload = {
        'room_code': room_code,
        'player_id': player_id,
        'is_host': is_host,
        'exp': datetime.datetime.utcnow() + datetime.timedelta(seconds=settings.JWT_EXP_DELTA_SECONDS),
        'iat': datetime.datetime.utcnow()
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token


def verify_room_token(token):
    """Verify and decode a JWT token"""
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None


def refresh_token(old_token):
    """Refresh an existing token"""
    payload = verify_room_token(old_token)
    if not payload:
        return None

    # Create new token with same data but new expiration
    return create_room_token(
        payload['room_code'],
        payload['player_id'],
        payload.get('is_host', False)
    )
