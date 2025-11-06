import json
import redis
from channels.generic.websocket import AsyncWebsocketConsumer
from channels.db import database_sync_to_async
from django.conf import settings
from auth_app.jwt_utils import verify_room_token
from .models import Room, Player


class RoomConsumer(AsyncWebsocketConsumer):
    """
    WebSocket consumer for peer discovery and coordination.

    This consumer:
    - Authenticates clients via JWT
    - Maintains room membership
    - Facilitates P2P connection setup (peer discovery)
    - Does NOT relay game messages (P2P handles that)
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.room_code = None
        self.player_id = None
        self.is_host = False
        self.room_group_name = None

    async def connect(self):
        """Handle WebSocket connection"""
        self.room_code = self.scope['url_route']['kwargs']['room_code']
        self.room_group_name = f'room_{self.room_code}'

        # Accept connection
        await self.accept()

    async def disconnect(self, close_code):
        """Handle WebSocket disconnection"""
        if self.room_group_name:
            # Leave room group
            await self.channel_layer.group_discard(
                self.room_group_name,
                self.channel_name
            )

            # Mark player as disconnected
            if self.player_id:
                await self.mark_player_disconnected()

                # Notify other peers
                await self.channel_layer.group_send(
                    self.room_group_name,
                    {
                        'type': 'peer_disconnected',
                        'player_id': self.player_id
                    }
                )

    async def receive(self, text_data):
        """Handle messages from WebSocket"""
        try:
            data = json.loads(text_data)
            message_type = data.get('type')

            if message_type == 'authenticate':
                await self.handle_authenticate(data)
            elif message_type == 'peer_offer':
                await self.handle_peer_offer(data)
            elif message_type == 'peer_answer':
                await self.handle_peer_answer(data)
            elif message_type == 'ice_candidate':
                await self.handle_ice_candidate(data)
            elif message_type == 'request_peers':
                await self.handle_request_peers(data)
            elif message_type == 'heartbeat':
                await self.handle_heartbeat(data)
            elif message_type == 'kick_player':
                await self.handle_kick_player(data)

        except json.JSONDecodeError:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'message': 'Invalid JSON'
            }))

    async def handle_authenticate(self, data):
        """Authenticate player via JWT token"""
        token = data.get('token')
        connection_info = data.get('connection_info', {})

        if not token:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'message': 'Token required'
            }))
            await self.close()
            return

        # Verify token
        payload = verify_room_token(token)
        if not payload or payload['room_code'] != self.room_code:
            await self.send(text_data=json.dumps({
                'type': 'error',
                'message': 'Invalid token'
            }))
            await self.close()
            return

        self.player_id = payload['player_id']
        self.is_host = payload.get('is_host', False)

        # Mark player as connected
        await self.mark_player_connected()

        # Join room group
        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )

        # Store connection info in Redis for peer discovery
        await self.store_connection_info(connection_info)

        # Send authentication success
        await self.send(text_data=json.dumps({
            'type': 'authenticated',
            'player_id': self.player_id,
            'is_host': self.is_host
        }))

        # Get current players in room
        players = await self.get_room_players()

        # Notify others about new peer
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'peer_joined',
                'player_id': self.player_id,
                'is_host': self.is_host,
                'connection_info': connection_info
            }
        )

        # Send current peers to new player
        await self.send(text_data=json.dumps({
            'type': 'current_peers',
            'players': players
        }))

    async def handle_peer_offer(self, data):
        """Forward WebRTC offer to specific peer"""
        target_id = data.get('target_id')
        offer = data.get('offer')

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'forward_peer_offer',
                'from_id': self.player_id,
                'target_id': target_id,
                'offer': offer
            }
        )

    async def handle_peer_answer(self, data):
        """Forward WebRTC answer to specific peer"""
        target_id = data.get('target_id')
        answer = data.get('answer')

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'forward_peer_answer',
                'from_id': self.player_id,
                'target_id': target_id,
                'answer': answer
            }
        )

    async def handle_ice_candidate(self, data):
        """Forward ICE candidate to specific peer"""
        target_id = data.get('target_id')
        candidate = data.get('candidate')

        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'forward_ice_candidate',
                'from_id': self.player_id,
                'target_id': target_id,
                'candidate': candidate
            }
        )

    async def handle_request_peers(self, data):
        """Request list of current peers"""
        players = await self.get_room_players()
        await self.send(text_data=json.dumps({
            'type': 'current_peers',
            'players': players
        }))

    async def handle_heartbeat(self, data):
        """Handle heartbeat to keep connection alive"""
        await self.update_player_last_seen()
        await self.send(text_data=json.dumps({
            'type': 'heartbeat_ack'
        }))

    async def handle_kick_player(self, data):
        """Kick a player (host only)"""
        if not self.is_host:
            return

        player_id = data.get('player_id')
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'player_kicked',
                'player_id': player_id
            }
        )

    # Group message handlers

    async def peer_joined(self, event):
        """Send peer joined notification"""
        if event['player_id'] != self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'peer_joined',
                'player_id': event['player_id'],
                'is_host': event['is_host'],
                'connection_info': event.get('connection_info', {})
            }))

    async def peer_disconnected(self, event):
        """Send peer disconnected notification"""
        if event['player_id'] != self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'peer_disconnected',
                'player_id': event['player_id']
            }))

    async def forward_peer_offer(self, event):
        """Forward peer offer to target"""
        if event['target_id'] == self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'peer_offer',
                'from_id': event['from_id'],
                'offer': event['offer']
            }))

    async def forward_peer_answer(self, event):
        """Forward peer answer to target"""
        if event['target_id'] == self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'peer_answer',
                'from_id': event['from_id'],
                'answer': event['answer']
            }))

    async def forward_ice_candidate(self, event):
        """Forward ICE candidate to target"""
        if event['target_id'] == self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'ice_candidate',
                'from_id': event['from_id'],
                'candidate': event['candidate']
            }))

    async def player_kicked(self, event):
        """Handle player kicked event"""
        if event['player_id'] == self.player_id:
            await self.send(text_data=json.dumps({
                'type': 'kicked',
                'message': 'You have been kicked from the room'
            }))
            await self.close()

    # Database operations

    @database_sync_to_async
    def mark_player_connected(self):
        """Mark player as connected in database"""
        try:
            room = Room.objects.get(room_code=self.room_code)
            Player.objects.filter(room=room, player_id=self.player_id).update(is_connected=True)
        except Room.DoesNotExist:
            pass

    @database_sync_to_async
    def mark_player_disconnected(self):
        """Mark player as disconnected in database"""
        try:
            room = Room.objects.get(room_code=self.room_code)
            Player.objects.filter(room=room, player_id=self.player_id).update(is_connected=False)
        except Room.DoesNotExist:
            pass

    @database_sync_to_async
    def update_player_last_seen(self):
        """Update player's last seen timestamp"""
        try:
            room = Room.objects.get(room_code=self.room_code)
            player = Player.objects.get(room=room, player_id=self.player_id)
            player.save()  # This updates last_seen via auto_now
        except (Room.DoesNotExist, Player.DoesNotExist):
            pass

    @database_sync_to_async
    def get_room_players(self):
        """Get list of connected players in room"""
        try:
            room = Room.objects.get(room_code=self.room_code)
            players = Player.objects.filter(room=room, is_connected=True).values(
                'player_id', 'nickname', 'is_host', 'lives', 'is_muted'
            )
            return list(players)
        except Room.DoesNotExist:
            return []

    async def store_connection_info(self, connection_info):
        """Store connection info in Redis for peer discovery"""
        redis_client = redis.from_url(settings.REDIS_URL)
        key = f'peer:{self.room_code}:{self.player_id}'
        redis_client.setex(key, 3600, json.dumps(connection_info))
