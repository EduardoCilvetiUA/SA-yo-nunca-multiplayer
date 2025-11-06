/**
 * Room Page JavaScript
 * Main coordinator for the game room
 * Orchestrates P2P connections, game engine, and UI
 */

const API_BASE = '/api';

// Global instances
let p2pManager;
let gameEngine;
let guestClient;
let uiManager;
let roomData;
let isHost;
let playerId;
let nickname;
let token;
let roomCode;

// Initialize on page load
document.addEventListener('DOMContentLoaded', async () => {
    await initializeRoom();
});

/**
 * Initialize room
 */
async function initializeRoom() {
    // Get room code from URL
    roomCode = window.location.pathname.split('/')[2];

    // Get session data
    token = sessionStorage.getItem('token');
    playerId = sessionStorage.getItem('playerId');
    nickname = sessionStorage.getItem('nickname');
    isHost = sessionStorage.getItem('isHost') === 'true';

    if (!token || !playerId) {
        window.location.href = '/';
        return;
    }

    // Initialize managers
    uiManager = new UIManager();

    // Load room data
    await loadRoomData();

    // Display room info
    updateRoomDisplay();

    // Setup UI handlers
    setupUIHandlers();

    // Initialize P2P
    await initializeP2P();
}

/**
 * Load room data from API
 */
async function loadRoomData() {
    try {
        const response = await fetch(`${API_BASE}/rooms/${roomCode}/`);
        if (response.ok) {
            roomData = await response.json();
            console.log('Room data loaded:', roomData);
        } else {
            uiManager.showError('Error al cargar datos de la sala');
            setTimeout(() => {
                window.location.href = '/';
            }, 2000);
        }
    } catch (error) {
        console.error('Error loading room:', error);
        uiManager.showError('Error al conectar con el servidor');
    }
}

/**
 * Update room display
 */
function updateRoomDisplay() {
    const roomCodeDisplay = document.getElementById('roomCodeDisplay');
    const roomCodeLarge = document.getElementById('roomCodeLarge');
    const playerNicknameEl = document.getElementById('playerNickname');
    const playerRoleEl = document.getElementById('playerRole');

    if (roomCodeDisplay) roomCodeDisplay.textContent = roomCode;
    if (roomCodeLarge) roomCodeLarge.textContent = roomCode;
    if (playerNicknameEl) playerNicknameEl.textContent = nickname;
    if (playerRoleEl) {
        playerRoleEl.textContent = isHost ? 'HOST' : 'GUEST';
        playerRoleEl.className = isHost ? 'badge host' : 'badge';
    }

    // Update host controls
    uiManager.updateHostControls(isHost, 'waiting');
}

/**
 * Setup UI handlers
 */
function setupUIHandlers() {
    // Copy room code button
    const copyBtn = document.getElementById('copyRoomCode');
    if (copyBtn) {
        copyBtn.addEventListener('click', () => {
            uiManager.copyRoomCode(roomCode);
        });
    }

    // Start game button (host only)
    const startGameBtn = document.getElementById('startGameBtn');
    if (startGameBtn && isHost) {
        startGameBtn.addEventListener('click', () => {
            if (gameEngine) {
                gameEngine.startGame();
            }
        });
    }

    // Lock room button (host only)
    const lockRoomBtn = document.getElementById('lockRoomBtn');
    if (lockRoomBtn && isHost) {
        lockRoomBtn.addEventListener('click', () => {
            toggleRoomLock();
        });
    }

    // Statement submission
    const submitStatementBtn = document.getElementById('submitStatement');
    if (submitStatementBtn) {
        submitStatementBtn.addEventListener('click', () => {
            submitStatement();
        });
    }

    // Response buttons
    const yesBtn = document.getElementById('yesButton');
    const noBtn = document.getElementById('noButton');

    if (yesBtn) {
        yesBtn.addEventListener('click', () => submitResponse('yes'));
    }
    if (noBtn) {
        noBtn.addEventListener('click', () => submitResponse('no'));
    }

    // Chat
    const sendChatBtn = document.getElementById('sendChatBtn');
    const chatInput = document.getElementById('chatInput');

    if (sendChatBtn) {
        sendChatBtn.addEventListener('click', () => sendChatMessage());
    }
    if (chatInput) {
        chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                sendChatMessage();
            }
        });
    }

    // New game button
    const newGameBtn = document.getElementById('newGameBtn');
    if (newGameBtn && isHost) {
        newGameBtn.addEventListener('click', () => {
            if (gameEngine) {
                gameEngine.startGame();
            }
        });
    }

    // Return to lobby
    const returnToLobbyBtn = document.getElementById('returnToLobby');
    if (returnToLobbyBtn) {
        returnToLobbyBtn.addEventListener('click', () => {
            window.location.href = '/';
        });
    }
}

/**
 * Initialize P2P connection
 */
async function initializeP2P() {
    p2pManager = new P2PManager();

    // Setup P2P callbacks
    p2pManager.onPeerJoined = async (data) => {
        console.log('Peer joined:', data);
        console.log('Am I host?', isHost);
        console.log('Game engine exists?', !!gameEngine);

        // Add player to game engine if we're the host
        if (isHost) {
            console.log('Host is handling peer join...');
            // Wait a bit for the player to be saved to database
            await new Promise(resolve => setTimeout(resolve, 500));

            // Reload room data to get updated player list
            await loadRoomData();

            console.log('Updated room data:', roomData);
            console.log('Looking for player:', data.player_id);
            console.log('Available players:', roomData.players);

            // Get the player's info from the updated room data
            const player = roomData.players.find(p => p.player_id === data.player_id);

            console.log('Found player:', player);

            if (player) {
                const playerInfo = {
                    nickname: player.nickname,
                    lives: player.lives
                };

                console.log('Adding player to game engine:', playerInfo);

                if (gameEngine) {
                    gameEngine.addPlayer(data.player_id, playerInfo);
                    console.log('Current game players:', Array.from(gameEngine.state.players.values()));
                    uiManager.addChatMessage('Sistema', `${playerInfo.nickname} se unió a la sala`, true);
                } else {
                    console.error('Game engine not initialized yet!');
                }
            } else {
                console.error('Player not found in room data!');
            }
        }
    };

    p2pManager.onPeerLeft = (peerId) => {
        console.log('Peer left:', peerId);
        uiManager.addChatMessage('Sistema', `Un jugador se desconectó`, true);

        if (gameEngine) {
            gameEngine.removePlayer(peerId);
        }
    };

    p2pManager.onKicked = () => {
        uiManager.showKickedModal();
    };

    p2pManager.onConnectionLost = () => {
        uiManager.showConnectionLostModal(true);
    };

    // Connect to server
    try {
        uiManager.setLoading(true);
        const authData = await p2pManager.connect(roomCode, token);
        console.log('Authenticated:', authData);

        // Initialize game engine or client
        if (isHost) {
            initializeHostEngine();
        } else {
            initializeGuestClient();
        }

        // Start heartbeat
        p2pManager.startHeartbeat();

        uiManager.setLoading(false);
        uiManager.showWaitingScreen();
    } catch (error) {
        console.error('Failed to connect:', error);
        uiManager.setLoading(false);
        uiManager.showError('Error al conectar. Intenta de nuevo.');
        setTimeout(() => {
            window.location.href = '/';
        }, 3000);
    }
}

/**
 * Initialize host game engine
 */
function initializeHostEngine() {
    gameEngine = new HostEngine(p2pManager, roomData);

    // Setup message handler
    p2pManager.onMessage = (fromId, data) => {
        gameEngine.handleMessage(fromId, data);
    };

    // Setup state change handler
    gameEngine.onStateChange = (state) => {
        updateGameUI(state);
    };

    // Setup chat message handler for host
    gameEngine.onChatMessage = (chatData) => {
        // Find the player who sent the message
        const player = gameEngine.state.players.get(chatData.fromId);
        if (player) {
            uiManager.addChatMessage(player.nickname, chatData.message);
        }
    };

    // Initial state
    updateGameUI(gameEngine.getPublicState());
}

/**
 * Initialize guest client
 */
function initializeGuestClient() {
    guestClient = new GuestClient(p2pManager, roomData);

    // Setup message handler
    p2pManager.onMessage = (fromId, data) => {
        guestClient.handleMessage(fromId, data);
    };

    // Setup state change handler
    guestClient.onStateChange = (state) => {
        updateGameUI(state);
    };

    // Setup chat handler
    guestClient.onChatMessage = (data) => {
        const player = guestClient.state.players.find(p => p.id === data.fromId);
        if (player) {
            uiManager.addChatMessage(player.nickname, data.message);
        }
    };
}

/**
 * Update game UI based on state
 */
function updateGameUI(state) {
    console.log('State update:', state);

    // Update player list
    uiManager.updatePlayerList(state.players, state.currentPlayerId);

    // Update game screen based on status
    if (state.status === 'waiting') {
        uiManager.showWaitingScreen();
        uiManager.updateHostControls(isHost, 'waiting');
    } else if (state.status === 'playing') {
        uiManager.showGameScreen();
        uiManager.updateHostControls(isHost, 'playing');
        uiManager.updateRoundInfo(state.currentRound, state.totalRounds);
        uiManager.updateCurrentPlayer(state.currentPlayerId);

        // Check if it's our turn
        const isMyTurn = state.currentPlayerId === playerId;

        if (isMyTurn) {
            // Show statement input
            uiManager.showStatementInput();
            uiManager.showResponseStatus('Es tu turno. Escribe una declaración.');
        } else if (state.currentStatement) {
            // Show statement and response buttons
            uiManager.showStatementDisplay(state.currentStatement);

            // Check if we can respond
            const canRespond = isHost ?
                (gameEngine && !gameEngine.state.responses.has(playerId)) :
                (guestClient && guestClient.canRespond());

            uiManager.setResponseButtonsEnabled(canRespond);

            if (!canRespond) {
                uiManager.showResponseStatus('Ya respondiste. Esperando a los demás...');
            } else {
                uiManager.showResponseStatus('');
            }
        } else {
            uiManager.showResponseStatus('Esperando declaración...');
        }
    } else if (state.status === 'finished') {
        uiManager.showGameOverScreen(state.results);
    }
}

/**
 * Submit statement
 */
function submitStatement() {
    const textarea = document.getElementById('statementTextarea');
    const statement = textarea ? textarea.value.trim() : '';

    if (!statement || statement.length < 5) {
        uiManager.showError('La declaración debe tener al menos 5 caracteres');
        return;
    }

    if (isHost && gameEngine) {
        const result = gameEngine.handleStatement(playerId, statement);
        if (result.success) {
            uiManager.clearStatementInput();
            uiManager.showResponseStatus('Esperando respuestas...');
        } else {
            uiManager.showError(result.error);
        }
    } else if (guestClient) {
        const result = guestClient.submitStatement(statement);
        if (result.success) {
            uiManager.clearStatementInput();
            uiManager.showResponseStatus('Esperando respuestas...');
        } else {
            uiManager.showError(result.error);
        }
    }
}

/**
 * Submit response
 */
function submitResponse(response) {
    if (isHost && gameEngine) {
        const result = gameEngine.handleResponse(playerId, response);
        if (result.success) {
            uiManager.setResponseButtonsEnabled(false);
            uiManager.showResponseStatus('Respuesta enviada. Esperando a los demás...');
        } else {
            uiManager.showError(result.error);
        }
    } else if (guestClient) {
        const result = guestClient.submitResponse(response);
        if (result.success) {
            uiManager.setResponseButtonsEnabled(false);
            uiManager.showResponseStatus('Respuesta enviada. Esperando a los demás...');
        } else {
            uiManager.showError(result.error);
        }
    }
}

/**
 * Send chat message
 */
function sendChatMessage() {
    const input = document.getElementById('chatInput');
    const message = input ? input.value.trim() : '';

    if (!message) return;

    // Add own message to UI
    uiManager.addChatMessage(nickname, message);

    // Send via P2P
    if (isHost && gameEngine) {
        // Host broadcasts to all
        p2pManager.broadcast({
            type: 'chat',
            fromId: playerId,
            message: message,
            timestamp: Date.now()
        });
    } else if (guestClient) {
        // Guest sends to host who relays
        guestClient.sendChat(message);
    }

    uiManager.clearChatInput();
}

/**
 * Toggle room lock (host only)
 */
async function toggleRoomLock() {
    if (!isHost) return;

    try {
        const response = await fetch(`${API_BASE}/rooms/${roomCode}/settings/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
                is_locked: !roomData.is_locked
            })
        });

        if (response.ok) {
            roomData = await response.json();
            const lockBtn = document.getElementById('lockRoomBtn');
            if (lockBtn) {
                lockBtn.textContent = roomData.is_locked ? 'Abrir Sala' : 'Cerrar Sala';
            }
            uiManager.addChatMessage('Sistema',
                roomData.is_locked ? 'Sala cerrada' : 'Sala abierta', true);
        }
    } catch (error) {
        console.error('Error toggling lock:', error);
        uiManager.showError('Error al cambiar estado de sala');
    }
}

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (p2pManager) {
        p2pManager.disconnect();
    }
});
