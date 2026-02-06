const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const startScreen = document.getElementById('start-screen');
const gameOverScreen = document.getElementById('game-over-screen');
const scoreDisplay = document.getElementById('score-display');
const currentScoreElement = document.getElementById('current-score');
const finalScoreElement = document.getElementById('final-score');
const startBtn = document.getElementById('start-btn');
const restartBtn = document.getElementById('restart-btn');
const bestScoreStart = document.getElementById('best-score-start');
const bestScoreOver = document.getElementById('best-score-over');
const gameMessage = document.getElementById('game-message');

class AudioController {
    constructor() {
        this.ctx = null;
        this.bgm = document.getElementById('game-bgm');
        this.isMuted = false;
    }

    init() {
        if (this.ctx) return;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();

        // Initial setup for BGM element if not already configured
        if (this.bgm) {
            this.bgm.volume = 0.4;
            this.bgm.onerror = (e) => console.error("Error loading BGM:", e);
        }
    }

    playJump() {
        if (!this.ctx || this.isMuted) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(150, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(600, this.ctx.currentTime + 0.1);

        gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);
    }

    playGameOver() {
        if (!this.ctx || this.isMuted) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(300, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 0.5);

        gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.5);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start();
        osc.stop(this.ctx.currentTime + 0.5);
    }

    startBGM() {
        this.init();
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
        if (this.isMuted) return;
        if (this.bgm) {
            this.bgm.play().catch(e => console.log("BGM play failed:", e));
        }
    }

    stopBGM() {
        if (this.bgm) this.bgm.pause();
    }

    toggleMute() {
        this.isMuted = !this.isMuted;
        if (this.isMuted) this.stopBGM();
        else if (gameState === 'PLAYING') this.startBGM();
        return this.isMuted;
    }
}

const audio = new AudioController();

// Game Constants
const GRAVITY = 0.6;
const JUMP_FORCE = -12;
let GROUND_Y = 320; // Will be set in resize
const CHICKEN_SIZE = 50;
const SPIKE_WIDTH = 40;
const SPIKE_HEIGHT = 40;

// Game State
let gameState = 'START'; // START, PLAYING, GAMEOVER
let score = 0;
let highScore = localStorage.getItem('chickenJumpHighScore') || 0;
let animationId;
let lastTime = 0;

// Initialize High Score Display
bestScoreStart.innerText = highScore;
bestScoreOver.innerText = highScore;

// Game Config for Difficulty
const INITIAL_SPAWM_THRESHOLD = 1500;
const MIN_SPAWN_THRESHOLD = 600;
let currentSpawnThreshold = INITIAL_SPAWM_THRESHOLD;

let highScoreBeaten = false;
let lastSpeedMilestone = 6;

function showMessage(text, duration = 2000) {
    gameMessage.innerText = text;
    gameMessage.classList.remove('hidden', 'message-out');

    // Force reflow
    void gameMessage.offsetWidth;

    setTimeout(() => {
        gameMessage.classList.add('message-out');
        setTimeout(() => {
            gameMessage.classList.add('hidden');
        }, 500);
    }, duration);
}

// Interaction
let keys = {};
window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'Space' || e.code === 'ArrowUp') {
        if (gameState === 'PLAYING') chicken.jump();
        else if (gameState === 'START') startGame();
        else if (gameState === 'GAMEOVER') startGame();
    }
});
window.addEventListener('keyup', e => keys[e.code] = false);

// Also support clicks
window.addEventListener('mousedown', () => {
    if (gameState === 'PLAYING') chicken.jump();
});

class Cloud {
    constructor() {
        this.reset();
        this.x = Math.random() * canvas.width;
    }

    reset() {
        this.x = canvas.width + 100;
        this.y = Math.random() * 150 + 50;
        this.speed = Math.random() * 0.5 + 0.2;
        this.scale = Math.random() * 0.5 + 0.5;
    }

    update() {
        this.x -= this.speed;
        if (this.x < -200) this.reset();
    }

    draw() {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(this.x, this.y, 30 * this.scale, 0, Math.PI * 2);
        ctx.arc(this.x + 25 * this.scale, this.y - 10 * this.scale, 25 * this.scale, 0, Math.PI * 2);
        ctx.arc(this.x + 50 * this.scale, this.y, 30 * this.scale, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Chicken {
    constructor() {
        this.reset();
    }

    reset() {
        this.x = 100;
        this.y = GROUND_Y - CHICKEN_SIZE;
        this.vy = 0;
        this.width = CHICKEN_SIZE;
        this.height = CHICKEN_SIZE;
        this.isGrounded = true;
        this.rotation = 0;
    }

    jump() {
        if (this.isGrounded) {
            this.vy = JUMP_FORCE;
            this.isGrounded = false;
            audio.playJump();
        }
    }

    update() {
        this.vy += GRAVITY;
        this.y += this.vy;

        if (this.y > GROUND_Y - this.height) {
            this.y = GROUND_Y - this.height;
            this.vy = 0;
            this.isGrounded = true;
            this.rotation = 0;
        } else {
            // Rotate slightly when jumping
            this.rotation = Math.min(Math.PI / 4, this.vy * 0.05);
        }
    }

    draw() {
        ctx.save();
        ctx.translate(this.x + this.width / 2, this.y + this.height / 2);
        ctx.rotate(this.rotation);

        // Body (placeholder)
        ctx.fillStyle = '#FFD700'; // Gold yellow
        ctx.beginPath();
        ctx.roundRect(-this.width / 2, -this.height / 2, this.width, this.height, 12);
        ctx.fill();
        ctx.strokeStyle = '#DAA520';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Wing
        ctx.fillStyle = '#DAA520';
        ctx.beginPath();
        ctx.ellipse(-10, 5, 12, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Eye
        ctx.fillStyle = 'black';
        ctx.beginPath();
        ctx.arc(15, -10, 4, 0, Math.PI * 2);
        ctx.fill();
        // Eye Sparkle
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.arc(16, -11, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Beak
        ctx.fillStyle = '#FF4500';
        ctx.beginPath();
        ctx.moveTo(25, -5);
        ctx.lineTo(35, 0);
        ctx.lineTo(25, 5);
        ctx.closePath();
        ctx.fill();

        // Comb (top part)
        ctx.fillStyle = '#FF0000';
        ctx.beginPath();
        ctx.arc(-5, -25, 8, 0, Math.PI * 2);
        ctx.arc(5, -28, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }
}

class Spike {
    constructor(speed) {
        this.width = SPIKE_WIDTH;
        this.height = SPIKE_HEIGHT;
        this.x = canvas.width + Math.random() * 200;
        this.speed = speed;
    }

    update() {
        this.x -= this.speed;
    }

    draw() {
        // Position relative to current ground
        const y = GROUND_Y - this.height;
        ctx.fillStyle = '#333';
        ctx.beginPath();
        ctx.moveTo(this.x, y + this.height);
        ctx.lineTo(this.x + this.width / 2, y);
        ctx.lineTo(this.x + this.width, y + this.height);
        ctx.closePath();
        ctx.fill();
    }
}

const chicken = new Chicken();
let spikes = [];
let clouds = [new Cloud(), new Cloud(), new Cloud()];
let spawnTimer = 0;
let spikeSpeed = 5;

function startGame() {
    audio.startBGM();
    gameState = 'PLAYING';
    score = 0;
    spikeSpeed = 6; // Started a bit faster
    lastSpeedMilestone = 6;
    highScoreBeaten = false;
    currentSpawnThreshold = INITIAL_SPAWM_THRESHOLD;
    spikes = [];
    spawnTimer = 0;
    chicken.reset();

    currentScoreElement.innerText = '0';
    gameMessage.classList.add('hidden');

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    scoreDisplay.classList.remove('hidden');

    lastTime = performance.now();
    requestAnimationFrame(gameLoop);
}

function gameOver() {
    audio.stopBGM();
    audio.playGameOver();
    gameState = 'GAMEOVER';

    if (score > highScore) {
        highScore = Math.floor(score);
        localStorage.setItem('chickenJumpHighScore', highScore);
        bestScoreStart.innerText = highScore;
        bestScoreOver.innerText = highScore;
    }

    finalScoreElement.innerText = Math.floor(score);
    gameOverScreen.classList.remove('hidden');
    cancelAnimationFrame(animationId);
}

function gameLoop(time) {
    if (gameState !== 'PLAYING') return;

    const deltaTime = time - lastTime;
    lastTime = time;

    // Draw Sky Background
    const gradient = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    gradient.addColorStop(0, '#87CEEB');
    gradient.addColorStop(1, '#E0F6FF');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Clouds
    clouds.forEach(c => {
        c.update();
        c.draw();
    });

    // Draw Ground
    ctx.fillStyle = '#8B4513'; // Brown ground
    ctx.fillRect(0, GROUND_Y, canvas.width, canvas.height - GROUND_Y);
    ctx.fillStyle = '#228B22'; // Green grass
    ctx.fillRect(0, GROUND_Y, canvas.width, 10);

    chicken.update();
    chicken.draw();

    // Spawn Spikes
    spawnTimer += deltaTime;
    if (spawnTimer > currentSpawnThreshold + Math.random() * 1000) {
        spikes.push(new Spike(spikeSpeed));
        spawnTimer = 0;

        // Gradually decrease spawn interval
        currentSpawnThreshold = Math.max(MIN_SPAWN_THRESHOLD, currentSpawnThreshold - 10);
    }

    // Update and Draw Spikes
    for (let i = spikes.length - 1; i >= 0; i--) {
        const s = spikes[i];
        const sy = GROUND_Y - s.height; // Dynamic Y
        s.update();
        s.draw();

        // Collision detection
        if (
            chicken.x < s.x + s.width &&
            chicken.x + chicken.width > s.x &&
            chicken.y < sy + s.height &&
            chicken.y + chicken.height > sy
        ) {
            gameOver();
        }

        // Remove offscreen
        if (s.x < -s.width) {
            spikes.splice(i, 1);
            score += 10;
            currentScoreElement.innerText = Math.floor(score);
            spikeSpeed += 0.2; // Faster acceleration (was 0.1)

            // Check Milestones
            if (score > highScore && !highScoreBeaten && highScore > 0) {
                highScoreBeaten = true;
                showMessage("🏆 NEW HIGH SCORE! 🏆");
            }

            if (Math.floor(spikeSpeed) > lastSpeedMilestone) {
                lastSpeedMilestone = Math.floor(spikeSpeed);
                if (lastSpeedMilestone % 2 === 0) {
                    showMessage("🚀 SPEED INCREASING! 🚀");
                } else {
                    const messages = ["AWESOME!", "KEEP GOING!", "WOW!", "UNSTOPPABLE!"];
                    showMessage(messages[Math.floor(Math.random() * messages.length)]);
                }
            }
        }
    }

    animationId = requestAnimationFrame(gameLoop);
}

// Set initial canvas size
function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    GROUND_Y = canvas.height * 0.8;
}
window.addEventListener('resize', () => {
    resize();
    if (gameState !== 'PLAYING') {
        // Redraw initial state if possible or just let it be
    }
});
resize();

const muteBtn = document.getElementById('mute-btn');
muteBtn.addEventListener('click', () => {
    const isMuted = audio.toggleMute();
    muteBtn.innerText = isMuted ? '🔇' : '🔊';
});

startBtn.addEventListener('click', startGame);
restartBtn.addEventListener('click', startGame);
