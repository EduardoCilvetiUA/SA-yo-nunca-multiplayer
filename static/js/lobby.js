/**
 * Lobby Page JavaScript
 * Handles room creation, joining, and listing
 */

const API_BASE = '/api';

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
    initializeLobby();
});

function initializeLobby() {
    // Setup form handlers
    setupCreateRoomForm();
    setupJoinRoomForm();

    // Load active rooms
    loadActiveRooms();

    // Refresh rooms every 10 seconds
    setInterval(loadActiveRooms, 10000);
}

/**
 * Setup create room form
 */
function setupCreateRoomForm() {
    const form = document.getElementById('createRoomForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nickname = document.getElementById('hostNickname').value.trim();
        const roomName = document.getElementById('roomName').value.trim();
        const lives = parseInt(document.getElementById('livesCount').value);
        const rounds = parseInt(document.getElementById('roundsCount').value);

        if (!nickname) {
            showError('Por favor ingresa tu apodo');
            return;
        }

        showLoading(true);

        try {
            const response = await fetch(`${API_BASE}/rooms/create/`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    nickname,
                    room_name: roomName,
                    lives,
                    rounds
                })
            });

            if (response.ok) {
                const data = await response.json();

                // Store data in session storage
                sessionStorage.setItem('token', data.token);
                sessionStorage.setItem('playerId', data.player.player_id);
                sessionStorage.setItem('nickname', data.player.nickname);
                sessionStorage.setItem('isHost', 'true');

                // Redirect to room
                window.location.href = `/room/${data.room.room_code}/`;
            } else {
                const error = await response.json();
                showError(error.error || 'Error al crear sala');
            }
        } catch (error) {
            console.error('Error creating room:', error);
            showError('Error al conectar con el servidor');
        } finally {
            showLoading(false);
        }
    });
}

/**
 * Setup join room form
 */
function setupJoinRoomForm() {
    const form = document.getElementById('joinRoomForm');
    if (!form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nickname = document.getElementById('guestNickname').value.trim();
        const roomCode = document.getElementById('roomCode').value.trim();

        if (!nickname || !roomCode) {
            showError('Por favor completa todos los campos');
            return;
        }

        if (roomCode.length !== 6 || !/^\d+$/.test(roomCode)) {
            showError('Código de sala inválido (debe ser 6 dígitos)');
            return;
        }

        await joinRoom(roomCode, nickname);
    });
}

/**
 * Join a room
 */
async function joinRoom(roomCode, nickname) {
    showLoading(true);

    try {
        const response = await fetch(`${API_BASE}/rooms/${roomCode}/join/`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ nickname })
        });

        if (response.ok) {
            const data = await response.json();

            // Store data in session storage
            sessionStorage.setItem('token', data.token);
            sessionStorage.setItem('playerId', data.player.player_id);
            sessionStorage.setItem('nickname', data.player.nickname);
            sessionStorage.setItem('isHost', 'false');

            // Redirect to room
            window.location.href = `/room/${data.room.room_code}/`;
        } else {
            const error = await response.json();
            showError(error.error || 'Error al unirse a la sala');
        }
    } catch (error) {
        console.error('Error joining room:', error);
        showError('Error al conectar con el servidor');
    } finally {
        showLoading(false);
    }
}

/**
 * Load active rooms
 */
async function loadActiveRooms() {
    const roomsList = document.getElementById('roomsList');
    if (!roomsList) return;

    try {
        const response = await fetch(`${API_BASE}/rooms/list/`);

        if (response.ok) {
            const rooms = await response.json();

            if (rooms.length === 0) {
                roomsList.innerHTML = '<p class="loading">No hay salas activas</p>';
                return;
            }

            roomsList.innerHTML = '';

            rooms.forEach(room => {
                const roomItem = document.createElement('div');
                roomItem.className = 'room-item';

                const roomInfo = document.createElement('div');
                roomInfo.className = 'room-item-info';

                const roomTitle = document.createElement('h3');
                roomTitle.textContent = room.name || `Sala ${room.room_code}`;

                const roomMeta = document.createElement('div');
                roomMeta.className = 'room-item-meta';
                roomMeta.textContent = `Código: ${room.room_code} | Jugadores: ${room.player_count}/${room.max_players}`;

                roomInfo.appendChild(roomTitle);
                roomInfo.appendChild(roomMeta);

                const joinBtn = document.createElement('button');
                joinBtn.className = 'btn btn-small';
                joinBtn.textContent = 'Unirse';
                joinBtn.onclick = () => {
                    const nickname = document.getElementById('guestNickname').value.trim();
                    if (!nickname) {
                        showError('Por favor ingresa tu apodo primero');
                        document.getElementById('guestNickname').focus();
                        return;
                    }
                    joinRoom(room.room_code, nickname);
                };

                roomItem.appendChild(roomInfo);
                roomItem.appendChild(joinBtn);
                roomsList.appendChild(roomItem);
            });
        }
    } catch (error) {
        console.error('Error loading rooms:', error);
    }
}

/**
 * Show error message
 */
function showError(message) {
    const errorEl = document.getElementById('errorMessage');
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.style.display = 'block';

        setTimeout(() => {
            errorEl.style.display = 'none';
        }, 5000);
    }
}

/**
 * Show/hide loading overlay
 */
function showLoading(show) {
    const loadingOverlay = document.getElementById('loadingOverlay');
    if (loadingOverlay) {
        loadingOverlay.style.display = show ? 'flex' : 'none';
    }
}
