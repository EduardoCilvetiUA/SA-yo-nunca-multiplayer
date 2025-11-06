/**
 * Guest Client
 * Handles game logic for guest players
 * Communicates with host via P2P, receives authoritative state
 */

class GuestClient {
    constructor(p2pManager, roomData) {
        this.p2p = p2pManager;
        this.roomData = roomData;

        // Game state (received from host)
        this.state = {
            status: 'waiting',
            players: [],
            currentRound: 0,
            totalRounds: roomData.rounds_count || 10,
            currentPlayerId: null,
            currentStatement: null,
            responseCount: 0
        };

        // Local state
        this.hasResponded = false;

        // Callbacks
        this.onStateChange = null;
        this.onChatMessage = null;
    }

    /**
     * Send statement to host (when it's our turn)
     */
    submitStatement(statement) {
        // Find host in peers
        const hostId = this.findHostId();
        if (!hostId) {
            return { success: false, error: 'Host not found' };
        }

        // Send to host
        this.p2p.sendToPeer(hostId, {
            type: 'statement',
            statement: statement
        });

        return { success: true };
    }

    /**
     * Send response to host
     */
    submitResponse(response) {
        if (this.hasResponded) {
            return { success: false, error: 'Already responded' };
        }

        // Find host in peers
        const hostId = this.findHostId();
        if (!hostId) {
            return { success: false, error: 'Host not found' };
        }

        // Send to host
        this.p2p.sendToPeer(hostId, {
            type: 'response',
            response: response
        });

        this.hasResponded = true;
        return { success: true };
    }

    /**
     * Send chat message via host
     */
    sendChat(message) {
        const hostId = this.findHostId();
        if (!hostId) {
            return false;
        }

        this.p2p.sendToPeer(hostId, {
            type: 'chat',
            message: message
        });

        return true;
    }

    /**
     * Handle message from host
     */
    handleMessage(fromId, data) {
        console.log('Guest received:', data);

        switch (data.type) {
            case 'state_update':
                this.updateState(data.state);
                break;

            case 'game_start':
                this.updateState(data.state);
                break;

            case 'statement':
                this.state.currentStatement = data.statement;
                this.hasResponded = false;
                if (this.onStateChange) {
                    this.onStateChange(this.state);
                }
                break;

            case 'player_response':
                // Another player responded
                this.state.responseCount++;
                if (this.onStateChange) {
                    this.onStateChange(this.state);
                }
                break;

            case 'round_end':
                // Round ended, wait for next round
                setTimeout(() => {
                    this.hasResponded = false;
                }, 3000);
                break;

            case 'game_end':
                this.state.status = 'finished';
                this.state.winner = data.winner;
                this.state.results = data.results;
                if (this.onStateChange) {
                    this.onStateChange(this.state);
                }
                break;

            case 'turn_skipped':
                this.hasResponded = false;
                break;

            case 'chat':
                // Only process if it's not from ourselves
                if (data.fromId !== this.p2p.playerId && this.onChatMessage) {
                    this.onChatMessage(data);
                }
                break;
        }
    }

    /**
     * Update local state from host
     */
    updateState(newState) {
        this.state = { ...this.state, ...newState };

        // Reset response flag on new round
        if (newState.currentRound !== this.state.currentRound) {
            this.hasResponded = false;
        }

        if (this.onStateChange) {
            this.onStateChange(this.state);
        }
    }

    /**
     * Find host player ID
     */
    findHostId() {
        // Host has direct connection with us
        // In this implementation, we assume the first peer is the host
        const hostPlayer = this.state.players.find(p => p.isHost);
        return hostPlayer ? hostPlayer.id : null;
    }

    /**
     * Get current player data
     */
    getCurrentPlayer() {
        return this.state.players.find(p => p.id === this.p2p.playerId);
    }

    /**
     * Check if it's our turn
     */
    isMyTurn() {
        return this.state.currentPlayerId === this.p2p.playerId;
    }

    /**
     * Check if we can respond
     */
    canRespond() {
        return (
            this.state.status === 'playing' &&
            this.state.currentStatement &&
            !this.isMyTurn() &&
            !this.hasResponded
        );
    }
}
