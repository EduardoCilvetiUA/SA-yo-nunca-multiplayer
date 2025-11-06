/**
 * Host Game Engine
 * Authoritative game state manager - runs only on host client
 * Validates actions, maintains state, broadcasts to all peers
 */

class HostEngine {
    constructor(p2pManager, roomData) {
        this.p2p = p2pManager;
        this.roomData = roomData;

        // Game state
        this.state = {
            status: 'waiting', // waiting, playing, finished
            players: new Map(), // playerId -> player data
            currentRound: 0,
            totalRounds: roomData.rounds_count || 10,
            currentPlayerId: null,
            currentStatement: null,
            responses: new Map(),
            matchId: null
        };

        // Callbacks
        this.onStateChange = null;

        // Initialize players
        this.initializePlayers();
    }

    /**
     * Initialize players from room data
     */
    initializePlayers() {
        if (this.roomData.players) {
            for (const player of this.roomData.players) {
                this.state.players.set(player.player_id, {
                    id: player.player_id,
                    nickname: player.nickname,
                    lives: player.lives,
                    isConnected: true,
                    isHost: player.is_host,
                    isMuted: player.is_muted || false
                });
            }
        }
    }

    /**
     * Add new player
     */
    addPlayer(playerId, playerData) {
        this.state.players.set(playerId, {
            id: playerId,
            nickname: playerData.nickname,
            lives: this.roomData.lives_count,
            isConnected: true,
            isHost: false,
            isMuted: false
        });
        this.broadcastState();
    }

    /**
     * Remove player
     */
    removePlayer(playerId) {
        const player = this.state.players.get(playerId);
        if (player) {
            player.isConnected = false;
            this.broadcastState();
        }
    }

    /**
     * Start game
     */
    async startGame() {
        // Reset game state if restarting
        if (this.state.status === 'finished') {
            // Reset all player lives
            for (const player of this.state.players.values()) {
                player.lives = this.roomData.lives_count;
            }
        }

        // Create match on server
        try {
            const response = await fetch('/api/game/match/start/', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.p2p.token}`
                }
            });

            if (response.ok) {
                const data = await response.json();
                this.state.matchId = data.id;
            }
        } catch (error) {
            console.error('Failed to create match:', error);
        }

        // Initialize game
        this.state.status = 'playing';
        this.state.currentRound = 1;
        this.state.currentStatement = null;
        this.state.responses.clear();

        // Select first player
        this.selectNextPlayer();

        // Broadcast game start
        this.p2p.broadcast({
            type: 'game_start',
            state: this.getPublicState()
        });

        this.broadcastState();
    }

    /**
     * Select next player for turn
     */
    selectNextPlayer() {
        const activePlayers = Array.from(this.state.players.values())
            .filter(p => p.isConnected && p.lives > 0);

        if (activePlayers.length === 0) {
            this.endGame();
            return;
        }

        // Simple rotation - find next player after current
        const currentIndex = activePlayers.findIndex(p => p.id === this.state.currentPlayerId);
        const nextIndex = (currentIndex + 1) % activePlayers.length;
        this.state.currentPlayerId = activePlayers[nextIndex].id;

        this.state.currentStatement = null;
        this.state.responses.clear();
    }

    /**
     * Handle statement submission from active player
     */
    handleStatement(playerId, statement) {
        // Validate it's the current player's turn
        if (playerId !== this.state.currentPlayerId) {
            return { success: false, error: 'Not your turn' };
        }

        if (!statement || statement.length < 5 || statement.length > 200) {
            return { success: false, error: 'Invalid statement length' };
        }

        // Set statement and wait for responses
        this.state.currentStatement = statement;
        this.state.responses.clear();

        // Broadcast statement to all players
        this.p2p.broadcast({
            type: 'statement',
            statement: statement,
            round: this.state.currentRound,
            playerId: playerId
        });

        this.broadcastState();
        return { success: true };
    }

    /**
     * Handle response from player
     */
    handleResponse(playerId, response) {
        // Validate response
        if (response !== 'yes' && response !== 'no') {
            return { success: false, error: 'Invalid response' };
        }

        // Active player doesn't respond
        if (playerId === this.state.currentPlayerId) {
            return { success: false, error: 'Active player cannot respond' };
        }

        // Store response
        this.state.responses.set(playerId, response);

        // Broadcast response
        this.p2p.broadcast({
            type: 'player_response',
            playerId: playerId,
            response: response
        });

        // Check if all players have responded
        const activePlayers = Array.from(this.state.players.values())
            .filter(p => p.isConnected && p.lives > 0 && p.id !== this.state.currentPlayerId);

        if (this.state.responses.size >= activePlayers.length) {
            this.processRound();
        }

        this.broadcastState();
        return { success: true };
    }

    /**
     * Process round results
     */
    async processRound() {
        // Count responses
        const yesCount = Array.from(this.state.responses.values())
            .filter(r => r === 'yes').length;

        // Players who said 'yes' lose a life
        for (const [playerId, response] of this.state.responses.entries()) {
            if (response === 'yes') {
                const player = this.state.players.get(playerId);
                if (player) {
                    player.lives = Math.max(0, player.lives - 1);
                }
            }
        }

        // Broadcast round results
        this.p2p.broadcast({
            type: 'round_end',
            round: this.state.currentRound,
            yesCount: yesCount,
            responses: Array.from(this.state.responses.entries())
        });

        // Save round to server
        if (this.state.matchId) {
            await this.saveRound();
        }

        // Check for game end
        const alivePlayers = Array.from(this.state.players.values())
            .filter(p => p.lives > 0 && p.isConnected);

        console.log(`Alive players: ${alivePlayers.length}, Current round: ${this.state.currentRound}, Total rounds: ${this.state.totalRounds}`);

        // Game ends when only 1 player has lives OR all rounds completed
        if (alivePlayers.length <= 1 || this.state.currentRound >= this.state.totalRounds) {
            console.log('Game ending...');
            setTimeout(() => this.endGame(), 3000);
        } else {
            // Next round
            this.state.currentRound++;
            console.log(`Moving to round ${this.state.currentRound}`);
            setTimeout(() => {
                this.selectNextPlayer();
                this.broadcastState();
            }, 3000);
        }

        this.broadcastState();
    }

    /**
     * Save round to server
     */
    async saveRound() {
        try {
            const responses = {};
            for (const [playerId, response] of this.state.responses.entries()) {
                responses[playerId] = response;
            }

            await fetch(`/api/game/match/${this.state.matchId}/round/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.p2p.token}`
                },
                body: JSON.stringify({
                    round_number: this.state.currentRound,
                    active_player_id: this.state.currentPlayerId,
                    statement: this.state.currentStatement,
                    responses: responses
                })
            });
        } catch (error) {
            console.error('Failed to save round:', error);
        }
    }

    /**
     * End game
     */
    async endGame() {
        this.state.status = 'finished';

        // Determine winner
        const players = Array.from(this.state.players.values())
            .sort((a, b) => b.lives - a.lives);

        const winner = players[0];

        // Broadcast game end
        this.p2p.broadcast({
            type: 'game_end',
            winner: winner,
            results: players.map((p, index) => ({
                playerId: p.id,
                nickname: p.nickname,
                lives: p.lives,
                placement: index + 1
            }))
        });

        // Save match result to server
        if (this.state.matchId) {
            await this.saveMatchResult(winner, players);
        }

        this.broadcastState();
    }

    /**
     * Save match result to server
     */
    async saveMatchResult(winner, players) {
        try {
            await fetch(`/api/game/match/${this.state.matchId}/result/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.p2p.token}`
                },
                body: JSON.stringify({
                    winner_id: winner.id,
                    completed_rounds: this.state.currentRound,
                    players: players.map((p, index) => ({
                        player_id: p.id,
                        lives: p.lives,
                        placement: index + 1,
                        stats: {}
                    }))
                })
            });
        } catch (error) {
            console.error('Failed to save match result:', error);
        }
    }

    /**
     * Skip turn (host privilege)
     */
    skipTurn() {
        this.state.currentRound++;
        this.selectNextPlayer();
        this.p2p.broadcast({
            type: 'turn_skipped'
        });
        this.broadcastState();
    }

    /**
     * Get public state (safe to broadcast)
     */
    getPublicState() {
        return {
            status: this.state.status,
            players: Array.from(this.state.players.values()),
            currentRound: this.state.currentRound,
            totalRounds: this.state.totalRounds,
            currentPlayerId: this.state.currentPlayerId,
            currentStatement: this.state.currentStatement,
            responseCount: this.state.responses.size
        };
    }

    /**
     * Broadcast current state to all peers
     */
    broadcastState() {
        const publicState = this.getPublicState();
        this.p2p.broadcast({
            type: 'state_update',
            state: publicState
        });

        if (this.onStateChange) {
            this.onStateChange(publicState);
        }
    }

    /**
     * Handle P2P message from guest
     */
    handleMessage(fromId, data) {
        console.log('Host received:', data);

        switch (data.type) {
            case 'statement':
                return this.handleStatement(fromId, data.statement);

            case 'response':
                return this.handleResponse(fromId, data.response);

            case 'chat':
                // Relay chat to all peers (including back to sender)
                const chatData = {
                    type: 'chat',
                    fromId: fromId,
                    message: data.message,
                    timestamp: Date.now()
                };

                // Broadcast to all guests
                this.p2p.broadcast(chatData);

                // Handle chat message on host side (display it)
                if (this.onChatMessage) {
                    this.onChatMessage(chatData);
                }
                break;
        }
    }
}
