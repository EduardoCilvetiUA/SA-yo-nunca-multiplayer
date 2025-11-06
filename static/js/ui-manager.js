/**
 * UI Manager
 * Handles all UI updates and user interactions
 */

class UIManager {
    constructor() {
        this.players = [];
        this.isHost = false;
        this.currentPlayerId = null;
    }

    /**
     * Update player list display
     */
    updatePlayerList(players, currentPlayerId = null) {
        this.players = players;
        this.currentPlayerId = currentPlayerId;

        const playersList = document.getElementById('playersList');
        if (!playersList) return;

        playersList.innerHTML = '';

        players.forEach(player => {
            const playerCard = document.createElement('div');
            playerCard.className = 'player-card';

            if (player.isHost) {
                playerCard.classList.add('is-host');
            }

            if (player.id === currentPlayerId) {
                playerCard.classList.add('current-turn');
            }

            // Player name
            const nameDiv = document.createElement('div');
            nameDiv.className = 'player-name';
            nameDiv.textContent = player.nickname;
            if (player.isHost) {
                nameDiv.textContent += ' (Host)';
            }

            // Lives (hearts)
            const livesDiv = document.createElement('div');
            livesDiv.className = 'player-lives';

            const maxLives = 5;
            for (let i = 0; i < maxLives; i++) {
                const heart = document.createElement('span');
                heart.className = 'heart';
                heart.textContent = '♥';
                if (i >= player.lives) {
                    heart.classList.add('lost');
                }
                livesDiv.appendChild(heart);
            }

            playerCard.appendChild(nameDiv);
            playerCard.appendChild(livesDiv);
            playersList.appendChild(playerCard);
        });

        // Update player count
        const playerCount = document.getElementById('playerCount');
        if (playerCount) {
            playerCount.textContent = `(${players.filter(p => p.isConnected).length})`;
        }
    }

    /**
     * Show waiting screen
     */
    showWaitingScreen() {
        this.hideAllScreens();
        const waitingScreen = document.getElementById('waitingScreen');
        if (waitingScreen) {
            waitingScreen.style.display = 'block';
        }
    }

    /**
     * Show game screen
     */
    showGameScreen() {
        this.hideAllScreens();
        const gameScreen = document.getElementById('gameScreen');
        if (gameScreen) {
            gameScreen.style.display = 'block';
        }
    }

    /**
     * Show game over screen
     */
    showGameOverScreen(results) {
        this.hideAllScreens();
        const gameOverScreen = document.getElementById('gameOverScreen');
        if (gameOverScreen) {
            gameOverScreen.style.display = 'block';
        }

        const gameResults = document.getElementById('gameResults');
        if (gameResults && results) {
            gameResults.innerHTML = '';

            results.forEach((result, index) => {
                const resultItem = document.createElement('div');
                resultItem.className = 'result-item';
                if (index === 0) {
                    resultItem.classList.add('winner');
                }

                resultItem.innerHTML = `
                    <div>
                        <strong>${index + 1}. ${result.nickname}</strong>
                    </div>
                    <div>
                        ${result.lives} ♥
                    </div>
                `;

                gameResults.appendChild(resultItem);
            });
        }
    }

    /**
     * Hide all game screens
     */
    hideAllScreens() {
        const screens = ['waitingScreen', 'gameScreen', 'gameOverScreen'];
        screens.forEach(screenId => {
            const screen = document.getElementById(screenId);
            if (screen) {
                screen.style.display = 'none';
            }
        });
    }

    /**
     * Update round info
     */
    updateRoundInfo(currentRound, totalRounds) {
        const currentRoundEl = document.getElementById('currentRound');
        const totalRoundsEl = document.getElementById('totalRounds');

        if (currentRoundEl) currentRoundEl.textContent = currentRound;
        if (totalRoundsEl) totalRoundsEl.textContent = totalRounds;
    }

    /**
     * Update current player display
     */
    updateCurrentPlayer(playerId) {
        const player = this.players.find(p => p.id === playerId);
        const currentPlayerEl = document.getElementById('currentPlayer');

        if (currentPlayerEl && player) {
            currentPlayerEl.textContent = player.nickname;
        }
    }

    /**
     * Show statement input (for active player)
     */
    showStatementInput() {
        const statementInput = document.getElementById('statementInput');
        const statementDisplay = document.getElementById('statementDisplay');
        const responseButtons = document.getElementById('responseButtons');

        if (statementInput) statementInput.style.display = 'block';
        if (statementDisplay) statementDisplay.style.display = 'none';
        if (responseButtons) responseButtons.style.display = 'none';
    }

    /**
     * Show statement display with response buttons
     */
    showStatementDisplay(statement) {
        const statementInput = document.getElementById('statementInput');
        const statementDisplay = document.getElementById('statementDisplay');
        const statementText = document.getElementById('statementText');
        const responseButtons = document.getElementById('responseButtons');

        if (statementInput) statementInput.style.display = 'none';
        if (statementDisplay) statementDisplay.style.display = 'block';
        if (statementText) statementText.textContent = statement;
        if (responseButtons) responseButtons.style.display = 'flex';
    }

    /**
     * Hide response buttons
     */
    hideResponseButtons() {
        const responseButtons = document.getElementById('responseButtons');
        if (responseButtons) {
            responseButtons.style.display = 'none';
        }
    }

    /**
     * Show response status
     */
    showResponseStatus(message) {
        const responseStatus = document.getElementById('responseStatus');
        if (responseStatus) {
            responseStatus.textContent = message;
        }
    }

    /**
     * Add chat message
     */
    addChatMessage(nickname, message, isSystem = false) {
        const chatMessages = document.getElementById('chatMessages');
        if (!chatMessages) return;

        const messageDiv = document.createElement('div');
        messageDiv.className = 'chat-message';

        if (isSystem) {
            messageDiv.classList.add('system');
            messageDiv.textContent = message;
        } else {
            const authorDiv = document.createElement('div');
            authorDiv.className = 'chat-message-author';
            authorDiv.textContent = nickname;

            const textDiv = document.createElement('div');
            textDiv.className = 'chat-message-text';
            textDiv.textContent = message;

            messageDiv.appendChild(authorDiv);
            messageDiv.appendChild(textDiv);
        }

        chatMessages.appendChild(messageDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    /**
     * Show error message
     */
    showError(message) {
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
    setLoading(show) {
        const loadingOverlay = document.getElementById('loadingOverlay');
        if (loadingOverlay) {
            loadingOverlay.style.display = show ? 'flex' : 'none';
        }
    }

    /**
     * Show kicked modal
     */
    showKickedModal() {
        const kickedModal = document.getElementById('kickedModal');
        if (kickedModal) {
            kickedModal.style.display = 'flex';
        }
    }

    /**
     * Show/hide connection lost modal
     */
    showConnectionLostModal(show) {
        const modal = document.getElementById('connectionLostModal');
        if (modal) {
            modal.style.display = show ? 'flex' : 'none';
        }
    }

    /**
     * Update host controls visibility
     */
    updateHostControls(isHost, gameStatus) {
        const hostControls = document.getElementById('hostControls');
        const startGameBtn = document.getElementById('startGameBtn');

        if (hostControls) {
            hostControls.style.display = isHost ? 'block' : 'none';
        }

        if (startGameBtn) {
            startGameBtn.style.display = gameStatus === 'waiting' ? 'block' : 'none';
        }
    }

    /**
     * Copy room code to clipboard
     */
    copyRoomCode(roomCode) {
        navigator.clipboard.writeText(roomCode).then(() => {
            this.showError('Código copiado al portapapeles');
        }).catch(() => {
            this.showError('Error al copiar código');
        });
    }

    /**
     * Enable/disable response buttons
     */
    setResponseButtonsEnabled(enabled) {
        const yesBtn = document.getElementById('yesButton');
        const noBtn = document.getElementById('noButton');

        if (yesBtn) yesBtn.disabled = !enabled;
        if (noBtn) noBtn.disabled = !enabled;
    }

    /**
     * Clear statement input
     */
    clearStatementInput() {
        const textarea = document.getElementById('statementTextarea');
        if (textarea) {
            textarea.value = '';
        }
    }

    /**
     * Clear chat input
     */
    clearChatInput() {
        const input = document.getElementById('chatInput');
        if (input) {
            input.value = '';
        }
    }
}
