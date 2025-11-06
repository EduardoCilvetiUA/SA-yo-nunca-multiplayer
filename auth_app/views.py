from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from .jwt_utils import verify_room_token, refresh_token


@api_view(['POST'])
def verify_token(request):
    """Verify if a token is valid"""
    token = request.data.get('token')
    if not token:
        return Response({'error': 'Token is required'}, status=status.HTTP_400_BAD_REQUEST)

    payload = verify_room_token(token)
    if not payload:
        return Response({'error': 'Invalid or expired token'}, status=status.HTTP_401_UNAUTHORIZED)

    return Response({
        'valid': True,
        'room_code': payload['room_code'],
        'player_id': payload['player_id'],
        'is_host': payload.get('is_host', False)
    })


@api_view(['POST'])
def refresh_token_view(request):
    """Refresh an existing token"""
    token = request.data.get('token')
    if not token:
        return Response({'error': 'Token is required'}, status=status.HTTP_400_BAD_REQUEST)

    new_token = refresh_token(token)
    if not new_token:
        return Response({'error': 'Invalid or expired token'}, status=status.HTTP_401_UNAUTHORIZED)

    return Response({'token': new_token})
