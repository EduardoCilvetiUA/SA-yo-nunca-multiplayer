/**
 * P2P Connection Manager
 * Handles WebRTC peer-to-peer connections between clients
 * Server only used for initial coordination and peer discovery
 */

class P2PManager {
    constructor() {
        this.ws = null;
        this.roomCode = null;
        this.playerId = null;
        this.token = null;
        this.isHost = false;

        // P2P connections
        this.peers = new Map(); // playerId -> RTCPeerConnection
        this.dataChannels = new Map(); // playerId -> RTCDataChannel

        // Callbacks
        this.onMessage = null;
        this.onPeerJoined = null;
        this.onPeerLeft = null;
        this.onKicked = null;
        this.onConnectionLost = null;

        // Reconnection
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 3;
        this.reconnectTimeout = null;

        // ICE configuration - multiple STUN servers for better connectivity
        this.iceConfig = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' },
                { urls: 'stun:stun3.l.google.com:19302' },
                { urls: 'stun:stun4.l.google.com:19302' }
            ],
            iceCandidatePoolSize: 10
        };
    }

    /**
     * Connect to WebSocket server for coordination
     */
    async connect(roomCode, token) {
        this.roomCode = roomCode;
        this.token = token;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/room/${roomCode}/`;

        return new Promise((resolve, reject) => {
            this.ws = new WebSocket(wsUrl);

            this.ws.onopen = () => {
                console.log('WebSocket connected');
                this.authenticate();
            };

            this.ws.onmessage = (event) => {
                this.handleServerMessage(JSON.parse(event.data));
            };

            this.ws.onerror = (error) => {
                console.error('WebSocket error:', error);
                reject(error);
            };

            this.ws.onclose = () => {
                console.log('WebSocket closed');
                this.handleDisconnect();
            };

            // Resolve on authentication
            this.onAuthenticated = resolve;
        });
    }

    /**
     * Authenticate with server
     */
    authenticate() {
        this.send({
            type: 'authenticate',
            token: this.token,
            connection_info: {
                // Connection metadata for peer discovery
                timestamp: Date.now()
            }
        });
    }

    /**
     * Send message to server
     */
    send(data) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(data));
        }
    }

    /**
     * Handle messages from server
     */
    async handleServerMessage(data) {
        console.log('Server message:', data);

        switch (data.type) {
            case 'authenticated':
                this.playerId = data.player_id;
                this.isHost = data.is_host;
                if (this.onAuthenticated) {
                    this.onAuthenticated({ playerId: this.playerId, isHost: this.isHost });
                }
                break;

            case 'current_peers':
                // Connect to existing peers - only if we're the host
                if (this.isHost) {
                    for (const player of data.players) {
                        if (player.player_id !== this.playerId && !player.is_host) {
                            await this.createPeerConnection(player.player_id, true);
                        }
                    }
                }
                break;

            case 'peer_joined':
                if (data.player_id !== this.playerId) {
                    // Only host creates offers to guests
                    if (this.isHost) {
                        await this.createPeerConnection(data.player_id, true);
                    }
                    if (this.onPeerJoined) {
                        this.onPeerJoined(data);
                    }
                }
                break;

            case 'peer_disconnected':
                this.closePeerConnection(data.player_id);
                if (this.onPeerLeft) {
                    this.onPeerLeft(data.player_id);
                }
                break;

            case 'peer_offer':
                await this.handlePeerOffer(data.from_id, data.offer);
                break;

            case 'peer_answer':
                await this.handlePeerAnswer(data.from_id, data.answer);
                break;

            case 'ice_candidate':
                await this.handleIceCandidate(data.from_id, data.candidate);
                break;

            case 'kicked':
                if (this.onKicked) {
                    this.onKicked();
                }
                break;

            case 'heartbeat_ack':
                // Keep alive
                break;

            case 'error':
                console.error('Server error:', data.message);
                break;
        }
    }

    /**
     * Create P2P connection with a peer
     */
    async createPeerConnection(peerId, createOffer) {
        console.log(`Creating peer connection with ${peerId}, createOffer: ${createOffer}`);

        const pc = new RTCPeerConnection(this.iceConfig);
        this.peers.set(peerId, pc);

        // Store pending ICE candidates
        if (!this.pendingCandidates) {
            this.pendingCandidates = new Map();
        }
        this.pendingCandidates.set(peerId, []);

        // Handle ICE candidates
        pc.onicecandidate = (event) => {
            if (event.candidate) {
                console.log(`Sending ICE candidate to ${peerId}`);
                this.send({
                    type: 'ice_candidate',
                    target_id: peerId,
                    candidate: event.candidate
                });
            } else {
                console.log(`ICE gathering complete for ${peerId}`);
            }
        };

        // Handle ICE connection state
        pc.oniceconnectionstatechange = () => {
            console.log(`Peer ${peerId} ICE state:`, pc.iceConnectionState);
        };

        // Handle connection state
        pc.onconnectionstatechange = () => {
            console.log(`Peer ${peerId} connection state:`, pc.connectionState);
            if (pc.connectionState === 'connected') {
                console.log(`✅ P2P connection established with ${peerId}`);
            } else if (pc.connectionState === 'failed') {
                console.error(`❌ P2P connection failed with ${peerId}`);
                // Try to restart ICE
                if (pc.restartIce) {
                    console.log(`Attempting ICE restart with ${peerId}`);
                    pc.restartIce();
                }
            } else if (pc.connectionState === 'closed') {
                this.closePeerConnection(peerId);
            }
        };

        // Create data channel
        if (createOffer) {
            const dataChannel = pc.createDataChannel('game', {
                ordered: true
            });
            this.setupDataChannel(peerId, dataChannel);

            // Create and send offer with better options
            const offer = await pc.createOffer({
                offerToReceiveAudio: false,
                offerToReceiveVideo: false
            });
            await pc.setLocalDescription(offer);

            console.log(`Sending offer to ${peerId}`);
            this.send({
                type: 'peer_offer',
                target_id: peerId,
                offer: offer
            });
        } else {
            // Wait for data channel from offerer
            pc.ondatachannel = (event) => {
                console.log(`Received data channel from ${peerId}`);
                this.setupDataChannel(peerId, event.channel);
            };
        }
    }

    /**
     * Setup data channel for P2P communication
     */
    setupDataChannel(peerId, dataChannel) {
        this.dataChannels.set(peerId, dataChannel);

        dataChannel.onopen = () => {
            console.log(`Data channel opened with ${peerId}`);
        };

        dataChannel.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (this.onMessage) {
                this.onMessage(peerId, data);
            }
        };

        dataChannel.onerror = (error) => {
            console.error(`Data channel error with ${peerId}:`, error);
        };

        dataChannel.onclose = () => {
            console.log(`Data channel closed with ${peerId}`);
        };
    }

    /**
     * Handle WebRTC offer from peer
     */
    async handlePeerOffer(fromId, offer) {
        console.log(`Received offer from ${fromId}`);

        // Check if we already have a connection to this peer
        let pc = this.peers.get(fromId);

        if (!pc) {
            await this.createPeerConnection(fromId, false);
            pc = this.peers.get(fromId);
        }

        if (pc.signalingState !== 'stable') {
            console.warn(`Peer ${fromId} not in stable state (${pc.signalingState}), ignoring offer`);
            return;
        }

        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        console.log(`Set remote description for ${fromId}`);

        // Process any pending ICE candidates
        await this.processPendingCandidates(fromId);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        console.log(`Sending answer to ${fromId}`);

        this.send({
            type: 'peer_answer',
            target_id: fromId,
            answer: answer
        });
    }

    /**
     * Handle WebRTC answer from peer
     */
    async handlePeerAnswer(fromId, answer) {
        console.log(`Received answer from ${fromId}`);
        const pc = this.peers.get(fromId);

        if (!pc) {
            console.warn(`No peer connection for ${fromId}`);
            return;
        }

        if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
            console.log(`Set remote description (answer) for ${fromId}`);

            // Process any pending ICE candidates
            await this.processPendingCandidates(fromId);
        } else {
            console.warn(`Unexpected signaling state for ${fromId}: ${pc.signalingState}`);
        }
    }

    /**
     * Handle ICE candidate from peer
     */
    async handleIceCandidate(fromId, candidate) {
        const pc = this.peers.get(fromId);

        if (!pc) {
            console.warn(`No peer connection for ${fromId}, ignoring ICE candidate`);
            return;
        }

        if (pc.remoteDescription && pc.remoteDescription.type) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
                console.log(`Added ICE candidate from ${fromId}`);
            } catch (error) {
                console.warn(`Error adding ICE candidate from ${fromId}:`, error.message);
            }
        } else {
            // Queue candidates until remote description is set
            console.log(`Queueing ICE candidate from ${fromId} (no remote description yet)`);
            if (!this.pendingCandidates) {
                this.pendingCandidates = new Map();
            }
            if (!this.pendingCandidates.has(fromId)) {
                this.pendingCandidates.set(fromId, []);
            }
            this.pendingCandidates.get(fromId).push(candidate);
        }
    }

    /**
     * Process pending ICE candidates after remote description is set
     */
    async processPendingCandidates(peerId) {
        if (!this.pendingCandidates || !this.pendingCandidates.has(peerId)) {
            return;
        }

        const candidates = this.pendingCandidates.get(peerId);
        console.log(`Processing ${candidates.length} pending ICE candidates for ${peerId}`);

        for (const candidate of candidates) {
            try {
                const pc = this.peers.get(peerId);
                if (pc) {
                    await pc.addIceCandidate(new RTCIceCandidate(candidate));
                }
            } catch (error) {
                console.warn(`Error adding queued ICE candidate:`, error.message);
            }
        }

        this.pendingCandidates.delete(peerId);
    }

    /**
     * Send message to specific peer via P2P
     */
    sendToPeer(peerId, data) {
        const channel = this.dataChannels.get(peerId);
        if (channel && channel.readyState === 'open') {
            channel.send(JSON.stringify(data));
            return true;
        }
        return false;
    }

    /**
     * Broadcast message to all connected peers
     */
    broadcast(data) {
        let sent = 0;
        for (const [peerId, channel] of this.dataChannels.entries()) {
            if (channel.readyState === 'open') {
                channel.send(JSON.stringify(data));
                sent++;
            }
        }
        return sent;
    }

    /**
     * Close connection with specific peer
     */
    closePeerConnection(peerId) {
        const pc = this.peers.get(peerId);
        if (pc) {
            pc.close();
            this.peers.delete(peerId);
        }

        const channel = this.dataChannels.get(peerId);
        if (channel) {
            channel.close();
            this.dataChannels.delete(peerId);
        }
    }

    /**
     * Handle disconnect and attempt reconnection
     */
    handleDisconnect() {
        if (this.onConnectionLost) {
            this.onConnectionLost();
        }

        // Attempt reconnection within 3 seconds
        if (this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectTimeout = setTimeout(() => {
                this.reconnectAttempts++;
                console.log(`Reconnection attempt ${this.reconnectAttempts}`);
                this.connect(this.roomCode, this.token).catch(() => {
                    this.handleDisconnect();
                });
            }, 3000);
        }
    }

    /**
     * Send heartbeat to keep connection alive
     */
    startHeartbeat() {
        this.heartbeatInterval = setInterval(() => {
            this.send({ type: 'heartbeat' });
        }, 30000); // Every 30 seconds
    }

    /**
     * Kick a player (host only)
     */
    kickPlayer(playerId) {
        if (this.isHost) {
            this.send({
                type: 'kick_player',
                player_id: playerId
            });
        }
    }

    /**
     * Disconnect and clean up
     */
    disconnect() {
        // Clear reconnection
        if (this.reconnectTimeout) {
            clearTimeout(this.reconnectTimeout);
        }
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
        }

        // Close all peer connections
        for (const peerId of this.peers.keys()) {
            this.closePeerConnection(peerId);
        }

        // Close WebSocket
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }
}
