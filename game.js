(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;   // 960
  const H = canvas.height;  // 540

  // ---------- DOM REFERENCES ----------
  const hudLevel = document.getElementById('hudLevel');
  const hudHearts = document.getElementById('hudHearts');
  const hudLives = document.getElementById('hudLives');
  const hudCoins = document.getElementById('hudCoins');
  const hudKeyWrap = document.getElementById('hudKeyWrap');
  const hudKey = document.getElementById('hudKey');
  const hudCapstanWrap = document.getElementById('hudCapstanWrap');
  const hudCapstan = document.getElementById('hudCapstan');
  const hudScore = document.getElementById('hudScore');
  const objectiveBanner = document.getElementById('objectiveBanner');

  const screenMenu = document.getElementById('screenMenu');
  const screenLevels = document.getElementById('screenLevels');
  const screenPause = document.getElementById('screenPause');
  const screenLevelClear = document.getElementById('screenLevelClear');
  const screenGameOver = document.getElementById('screenGameOver');
  const screenVictory = document.getElementById('screenVictory');

  const levelCardsEl = document.getElementById('levelCards');
  const pauseLevelInfo = document.getElementById('pauseLevelInfo');
  const clearTitle = document.getElementById('clearTitle');
  const clearStats = document.getElementById('clearStats');
  const gameOverReason = document.getElementById('gameOverReason');
  const gameOverStats = document.getElementById('gameOverStats');
  const victoryStats = document.getElementById('victoryStats');

  const btnMute = document.getElementById('btnMute');
  const btnPause = document.getElementById('btnPause');
  const btnRestart = document.getElementById('btnRestart');
  const btnMenu = document.getElementById('btnMenu');

  // ---------- ASSETS ----------
  const ASSET_PATHS = {
    player: 'assets/player.png',
    enemy: 'assets/enemy.png',
    background: 'assets/background.png',
    ship: 'assets/ship.png',
    capstan: 'assets/capstan.png',
    coin: 'assets/coin.png',
    treasure: 'assets/treasure.png',
  };
  const assets = {};
  for (const [key, src] of Object.entries(ASSET_PATHS)) {
    const img = new Image();
    img.src = src;
    assets[key] = img;
  }

  // ---------- SAVE DATA ----------
  const SAVE_KEY = 'galleon_capstan_save_v1';
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          unlockedLevel: Math.max(1, Math.min(4, Number(parsed.unlockedLevel) || 1)),
          completed: Array.isArray(parsed.completed) ? parsed.completed : [],
          bestScore: Number(parsed.bestScore) || 0,
        };
      }
    } catch (_) {}
    return { unlockedLevel: 1, completed: [], bestScore: 0 };
  }
  function writeSave(data) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (_) {}
  }
  let saveData = loadSave();

  // ---------- WEB AUDIO SYNTHESIZER ----------
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.bgmPlaying = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    tone(freq, dur, type = 'square', vol = 0.12, slideTo = null, delay = 0) {
      if (this.muted) return;
      this.init();
      if (!this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    jump() {
      this.tone(240, 0.14, 'square', 0.1, 520);
    }

    coin() {
      this.tone(987.77, 0.08, 'square', 0.1);
      this.tone(1318.51, 0.16, 'square', 0.1, null, 0.07);
    }

    key() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => this.tone(n, 0.12, 'triangle', 0.14, null, i * 0.07));
    }

    slash() {
      this.tone(420, 0.09, 'sawtooth', 0.09, 120);
    }

    hit() {
      this.tone(180, 0.11, 'sawtooth', 0.14, 70);
    }

    hurt() {
      this.tone(190, 0.22, 'sawtooth', 0.15, 65);
    }

    capstanTick() {
      this.tone(140, 0.04, 'triangle', 0.09, 95);
    }

    unlock() {
      [330, 440, 554.37, 659.25, 880].forEach((n, i) =>
        this.tone(n, 0.15, 'square', 0.11, null, i * 0.06)
      );
    }

    splash() {
      this.tone(160, 0.18, 'triangle', 0.1, 70);
    }

    bossHit() {
      this.tone(120, 0.16, 'square', 0.16, 55);
    }

    victory() {
      const melody = [
        [523.25, 0.14], [659.25, 0.14], [783.99, 0.14], [1046.5, 0.3],
        [783.99, 0.14], [1046.5, 0.45]
      ];
      let t = 0;
      melody.forEach(([f, d]) => {
        this.tone(f, d, 'square', 0.12, null, t);
        t += d * 0.92;
      });
    }

    startBgm(levelIdx = 0) {
      this.stopBgm();
      this.bgmPlaying = true;
      // Pirate sea-shanty minor-key & heroic phrases per level mood
      const motifs = [
        [293.66, 0, 349.23, 440, 392, 349.23, 329.63, 293.66, 261.63, 293.66, 349.23, 440, 523.25, 440, 392, 329.63],
        [220, 261.63, 329.63, 293.66, 261.63, 246.94, 220, 196, 220, 261.63, 329.63, 392, 329.63, 293.66, 261.63, 246.94],
        [196, 233.08, 293.66, 261.63, 233.08, 220, 196, 174.61, 196, 261.63, 311.13, 293.66, 261.63, 233.08, 220, 196],
        [164.81, 196, 246.94, 220, 196, 185, 164.81, 146.83, 164.81, 220, 261.63, 246.94, 220, 196, 185, 146.83],
      ];
      const seq = motifs[levelIdx % motifs.length];
      this.bgmStep = 0;
      this.bgmTimer = setInterval(() => {
        if (!this.bgmPlaying || this.muted || game.state !== 'playing') return;
        const note = seq[this.bgmStep % seq.length];
        if (note > 0) {
          this.tone(note, 0.16, 'triangle', 0.038);
          if (this.bgmStep % 4 === 0) {
            this.tone(note * 0.5, 0.22, 'sine', 0.045);
          }
        }
        this.bgmStep++;
      }, 240);
    }

    stopBgm() {
      this.bgmPlaying = false;
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      btnMute.textContent = this.muted ? '🔇' : '🔊';
      return this.muted;
    }
  }
  const sfx = new SoundEngine();

  // ---------- INPUT HANDLING ----------
  const keys = {};
  const justPressed = {};

  function setKey(code, isDown) {
    if (isDown && !keys[code]) justPressed[code] = true;
    keys[code] = isDown;
  }

  window.addEventListener('keydown', (e) => {
    const handled = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyE', 'KeyX', 'KeyP', 'Escape'];
    if (handled.includes(e.code)) e.preventDefault();
    sfx.init();
    setKey(e.code, true);
    if ((e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) {
      if (game.state === 'playing') pauseGame();
      else if (game.state === 'paused') resumeGame();
    }
  });

  window.addEventListener('keyup', (e) => {
    setKey(e.code, false);
  });

  // Footer touch / pointer buttons
  document.querySelectorAll('.pad-btn').forEach((btn) => {
    const code = btn.dataset.key;
    const down = (e) => {
      e.preventDefault();
      sfx.init();
      btn.classList.add('active');
      setKey(code, true);
    };
    const up = (e) => {
      e.preventDefault();
      btn.classList.remove('active');
      setKey(code, false);
    };
    btn.addEventListener('mousedown', down);
    btn.addEventListener('mouseup', up);
    btn.addEventListener('mouseleave', up);
    btn.addEventListener('touchstart', down, { passive: false });
    btn.addEventListener('touchend', up, { passive: false });
  });

  // ---------- LEVEL DEFINITIONS ----------
  const LEVEL_META = [
    {
      id: 1,
      name: 'Pirate Island',
      difficulty: 'Easy',
      subtitle: 'Learn controls, jump wooden boxes, collect 10 coins, grab the key & reach the ship.',
      requiredCoins: 10,
      hasCapstan: false,
    },
    {
      id: 2,
      name: 'The Galleon Deck',
      difficulty: 'Medium',
      subtitle: 'Board the galleon, dodge moving hazards, fight pirates, crank the capstan & unlock the gate.',
      requiredCoins: 0,
      hasCapstan: true,
    },
    {
      id: 3,
      name: 'Stormy Sea',
      difficulty: 'Hard',
      subtitle: 'Outrun surging sea waves, dodge falling barrels, leap broken platforms & reach the final island.',
      requiredCoins: 0,
      hasCapstan: false,
    },
    {
      id: 4,
      name: 'Lost Treasure',
      difficulty: 'Boss',
      subtitle: 'Defeat Captain Dreadbeard, spin the ancient capstan & open the lost treasure chest!',
      requiredCoins: 0,
      hasCapstan: true,
    },
  ];

  function buildLevelData(num) {
    if (num === 1) {
      // LEVEL 1: PIRATE ISLAND (2600px wide)
      // Solid beach segments with small shallow water gaps, wooden boxes, 10 coins, 1 key, 2 easy scouts, ship at end
      return {
        num: 1,
        name: 'Pirate Island',
        difficulty: 'Easy',
        theme: 'island',
        worldWidth: 2600,
        spawn: { x: 70, y: 380 },
        objective: 'Collect 10 Gold Coins, find the Golden Key, and reach the Ship!',
        platforms: [
          { x: 0, y: 450, w: 680, h: 90, kind: 'sand' },
          { x: 760, y: 450, w: 540, h: 90, kind: 'sand' },
          { x: 1380, y: 450, w: 520, h: 90, kind: 'sand' },
          { x: 1980, y: 450, w: 620, h: 90, kind: 'sand' },
          // Elevated rock / wooden ledges
          { x: 420, y: 360, w: 130, h: 22, kind: 'wood' },
          { x: 960, y: 360, w: 150, h: 22, kind: 'wood' },
          { x: 1540, y: 355, w: 160, h: 22, kind: 'wood' },
          { x: 1730, y: 275, w: 140, h: 22, kind: 'wood' },
          // Pier to ship
          { x: 2240, y: 416, w: 260, h: 34, kind: 'pier' },
        ],
        boxes: [
          { x: 280, y: 406, w: 44, h: 44 },
          { x: 520, y: 406, w: 44, h: 44 },
          { x: 564, y: 362, w: 44, h: 88 },
          { x: 870, y: 406, w: 44, h: 44 },
          { x: 1180, y: 406, w: 44, h: 44 },
          { x: 1450, y: 406, w: 44, h: 44 },
          { x: 2070, y: 406, w: 44, h: 44 },
        ],
        hazards: [],
        coins: [
          { x: 220, y: 405 },
          { x: 294, y: 360 },
          { x: 465, y: 315 },
          { x: 578, y: 318 },
          { x: 715, y: 365 },
          { x: 885, y: 360 },
          { x: 1025, y: 315 },
          { x: 1335, y: 365 },
          { x: 1605, y: 310 },
          { x: 2084, y: 360 },
        ],
        keyItem: { x: 1785, y: 228 },
        hearts: [],
        enemies: [
          { x: 1020, y: 410, minX: 900, maxX: 1150, speed: 65, hp: 2 },
          { x: 1620, y: 410, minX: 1510, maxX: 1850, speed: 75, hp: 2 },
        ],
        capstan: null,
        goal: { type: 'ship', x: 2370, y: 318, w: 120, h: 100 },
        hints: [
          { x: 110, y: 310, text: '← / → Move   •   Space Jump' },
          { x: 460, y: 265, text: 'Jump onto wooden boxes!' },
          { x: 960, y: 255, text: 'Press X to slash pirates!' },
          { x: 1710, y: 185, text: 'Grab the Golden Key!' },
        ],
      };
    }

    if (num === 2) {
      // LEVEL 2: THE GALLEON DECK (2850px wide)
      // Ship deck, rigging platforms, moving cannonballs/barrels, 4 enemies, Capstan to unlock gate, key on upper mast deck
      return {
        num: 2,
        name: 'The Galleon Deck',
        difficulty: 'Medium',
        theme: 'deck',
        worldWidth: 2850,
        spawn: { x: 70, y: 370 },
        objective: 'Defeat pirates, grab the Key, spin the Capstan (Hold E) & unlock the Ship Gate!',
        platforms: [
          // Main lower ship deck with hatch gaps
          { x: 0, y: 450, w: 820, h: 90, kind: 'deck' },
          { x: 900, y: 450, w: 720, h: 90, kind: 'deck' },
          { x: 1700, y: 450, w: 1150, h: 90, kind: 'deck' },
          // Upper rigging / quarterdeck platforms
          { x: 320, y: 365, w: 180, h: 20, kind: 'plank' },
          { x: 580, y: 290, w: 200, h: 20, kind: 'plank' },
          { x: 1060, y: 365, w: 200, h: 20, kind: 'plank' },
          { x: 1340, y: 285, w: 220, h: 20, kind: 'plank' },
          { x: 1790, y: 365, w: 190, h: 20, kind: 'plank' },
          // Moving pulley cargo lift
          { x: 2020, y: 310, w: 130, h: 20, kind: 'plank', vx: 75, minX: 1990, maxX: 2220 },
          // Stern forecastle
          { x: 2440, y: 380, w: 410, h: 160, kind: 'deck' },
        ],
        boxes: [
          { x: 230, y: 406, w: 44, h: 44 },
          { x: 1730, y: 406, w: 44, h: 44 },
          { x: 2396, y: 406, w: 44, h: 44 },
        ],
        hazards: [
          // Moving cannonballs / spiked deck rollers
          { type: 'roller', x: 460, y: 422, r: 14, vx: 130, minX: 330, maxX: 760 },
          { type: 'roller', x: 1200, y: 422, r: 14, vx: -155, minX: 940, maxX: 1560 },
          { type: 'roller', x: 1940, y: 422, r: 14, vx: 165, minX: 1800, maxX: 2330 },
          // Swinging cargo block
          { type: 'swing', anchorX: 1520, anchorY: 90, len: 180, speed: 2.0, amp: 0.75, r: 18 },
        ],
        coins: [
          { x: 375, y: 320 }, { x: 430, y: 320 },
          { x: 640, y: 245 }, { x: 700, y: 245 },
          { x: 850, y: 360 },
          { x: 1120, y: 320 }, { x: 1185, y: 320 },
          { x: 1420, y: 240 },
          { x: 1650, y: 360 },
          { x: 1860, y: 320 },
          { x: 2110, y: 260 },
          { x: 2520, y: 335 },
        ],
        keyItem: { x: 1465, y: 234 },
        hearts: [{ x: 730, y: 408 }],
        enemies: [
          { x: 560, y: 410, minX: 400, maxX: 770, speed: 85, hp: 2 },
          { x: 1140, y: 325, minX: 1070, maxX: 1220, speed: 70, hp: 2 },
          { x: 1300, y: 410, minX: 960, maxX: 1550, speed: 95, hp: 3 },
          { x: 2020, y: 410, minX: 1830, maxX: 2310, speed: 100, hp: 3 },
        ],
        capstan: { x: 2260, y: 386, w: 64, h: 64, progress: 0, angle: 0, done: false },
        goal: { type: 'gate', x: 2660, y: 270, w: 68, h: 110 },
        hints: [
          { x: 400, y: 255, text: 'Dodge rolling cannonballs!' },
          { x: 2210, y: 330, text: 'Hold E to crank the Capstan!' },
        ],
      };
    }

    if (num === 3) {
      // LEVEL 3: STORMY SEA (3050px wide)
      // Surging sea waves below, broken platforms (some crumbling/bobbing), falling barrels from sky, key + final island!
      return {
        num: 3,
        name: 'Stormy Sea',
        difficulty: 'Hard',
        theme: 'storm',
        worldWidth: 3050,
        spawn: { x: 60, y: 300 },
        objective: 'Survive rising waves & falling barrels, grab the Golden Key, and reach the Final Island!',
        hasWaves: true,
        waveBaseY: 432,
        platforms: [
          { x: 0, y: 380, w: 260, h: 160, kind: 'wreck' },
          { x: 330, y: 350, w: 140, h: 20, kind: 'broken', bob: 12, phase: 0 },
          { x: 540, y: 315, w: 130, h: 20, kind: 'broken', crumble: true },
          { x: 740, y: 355, w: 170, h: 20, kind: 'wreck' },
          { x: 980, y: 305, w: 140, h: 20, kind: 'broken', vx: 70, minX: 950, maxX: 1140 },
          { x: 1260, y: 345, w: 200, h: 22, kind: 'wreck' },
          { x: 1530, y: 280, w: 130, h: 20, kind: 'broken', crumble: true },
          { x: 1720, y: 235, w: 160, h: 20, kind: 'wreck' },
          { x: 1940, y: 325, w: 180, h: 22, kind: 'wreck' },
          { x: 2190, y: 290, w: 140, h: 20, kind: 'broken', bob: 15, phase: 1.5 },
          { x: 2400, y: 345, w: 160, h: 22, kind: 'broken', vx: 80, minX: 2370, maxX: 2560 },
          // Final Island Shore
          { x: 2680, y: 375, w: 370, h: 165, kind: 'sand' },
        ],
        boxes: [
          { x: 1320, y: 301, w: 44, h: 44 },
          { x: 2740, y: 331, w: 44, h: 44 },
        ],
        hazards: [],
        fallingBarrelZones: [
          { x: 600, interval: 2.4, timer: 0.7 },
          { x: 1080, interval: 2.2, timer: 1.4 },
          { x: 1580, interval: 2.1, timer: 0.4 },
          { x: 2030, interval: 2.0, timer: 1.1 },
          { x: 2460, interval: 2.3, timer: 0.9 },
        ],
        coins: [
          { x: 385, y: 300 }, { x: 595, y: 265 },
          { x: 810, y: 305 }, { x: 1050, y: 255 },
          { x: 1335, y: 255 }, { x: 1400, y: 295 },
          { x: 1585, y: 230 }, { x: 1785, y: 185 },
          { x: 2020, y: 275 }, { x: 2250, y: 240 },
          { x: 2475, y: 290 }, { x: 2760, y: 280 },
        ],
        keyItem: { x: 1790, y: 182 },
        hearts: [{ x: 1295, y: 305 }],
        enemies: [
          { x: 780, y: 315, minX: 745, maxX: 875, speed: 70, hp: 2 },
          { x: 1380, y: 305, minX: 1270, maxX: 1430, speed: 85, hp: 3 },
          { x: 1990, y: 285, minX: 1945, maxX: 2085, speed: 90, hp: 3 },
        ],
        capstan: null,
        goal: { type: 'island', x: 2840, y: 275, w: 120, h: 100 },
        hints: [
          { x: 310, y: 245, text: 'Watch out for surging waves & falling barrels!' },
          { x: 515, y: 215, text: 'Cracked planks sink fast — keep moving!' },
        ],
      };
    }

    // LEVEL 4: LOST TREASURE (Boss Level, 2100px wide cave arena)
    return {
      num: 4,
      name: 'Lost Treasure',
      difficulty: 'Boss',
      theme: 'cave',
      worldWidth: 2100,
      spawn: { x: 70, y: 370 },
      objective: 'Defeat Captain Dreadbeard, spin the Ancient Capstan (Hold E), and open the Treasure Chest!',
      platforms: [
        // Cave entrance + grand boss arena floor + raised treasure vault dais
        { x: 0, y: 450, w: 2100, h: 90, kind: 'stone' },
        { x: 230, y: 365, w: 150, h: 20, kind: 'stone' },
        // Boss arena side ledges for dodging
        { x: 640, y: 365, w: 170, h: 20, kind: 'stone' },
        { x: 890, y: 305, w: 180, h: 20, kind: 'stone' },
        { x: 1420, y: 365, w: 160, h: 20, kind: 'stone' },
        // Elevated treasure vault platform
        { x: 1720, y: 385, w: 380, h: 65, kind: 'goldstone' },
      ],
      boxes: [
        { x: 180, y: 406, w: 44, h: 44 },
        { x: 450, y: 406, w: 44, h: 44 },
      ],
      hazards: [],
      coins: [
        { x: 275, y: 320 }, { x: 320, y: 320 },
        { x: 695, y: 320 }, { x: 745, y: 320 },
        { x: 950, y: 260 }, { x: 1005, y: 260 },
        { x: 1480, y: 320 },
        { x: 1790, y: 340 },
      ],
      keyItem: null, // Dropped by Boss upon defeat!
      hearts: [{ x: 1125, y: 408 }],
      enemies: [
        { x: 350, y: 410, minX: 240, maxX: 430, speed: 80, hp: 2 },
      ],
      boss: {
        x: 1220,
        y: 374,
        w: 64,
        h: 76,
        hp: 8,
        maxHp: 8,
        vx: 0,
        vy: 0,
        dir: -1,
        state: 'idle',
        timer: 1.0,
        invuln: 0,
        alive: true,
        arenaMinX: 540,
        arenaMaxX: 1580,
      },
      capstan: { x: 1620, y: 386, w: 64, h: 64, progress: 0, angle: 0, done: false, requiresBoss: true },
      vaultBarrier: { x: 1730, y: 235, w: 26, h: 150, open: false, openAnim: 0 },
      goal: { type: 'treasure', x: 1880, y: 317, w: 68, h: 68, opened: false },
      hints: [
        { x: 560, y: 230, text: 'Boss Arena: Slash Captain Dreadbeard (X) & dodge his attacks!' },
        { x: 1545, y: 275, text: 'After Boss falls: Hold E on the Ancient Capstan!' },
      ],
    };
  }

  // ---------- GAME STATE ----------
  const game = {
    state: 'menu', // menu | levels | playing | paused | levelClear | gameOver | victory
    levelNum: 1,
    score: 0,
    lives: 3,
    levelTime: 0,
    coinsCollected: 0,
    totalCoinsInLevel: 0,
    enemiesDefeated: 0,
    cameraX: 0,
    shake: 0,
    lightningAlpha: 0,
    waveTime: 0,
    level: null,
    player: null,
    projectiles: [],
    fallingBarrels: [],
    particles: [],
    popups: [],
    rain: Array.from({ length: 70 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      len: 10 + Math.random() * 10,
      spd: 420 + Math.random() * 180,
    })),
  };

  function createPlayer(spawn) {
    return {
      x: spawn.x,
      y: spawn.y,
      w: 32,
      h: 44,
      vx: 0,
      vy: 0,
      dir: 1,
      hp: 3,
      maxHp: 3,
      onGround: false,
      coyote: 0,
      jumpBuffer: 0,
      invuln: 0,
      attackTimer: 0,
      attackCooldown: 0,
      hitIds: new Set(),
      animTimer: 0,
      cranking: false,
      hasKey: false,
      safeX: spawn.x,
      safeY: spawn.y,
    };
  }

  // ---------- LEVEL START / FLOW ----------
  function startLevel(num, resetScore = false) {
    game.levelNum = num;
    if (resetScore) {
      game.score = 0;
      game.lives = 3;
    }
    game.level = buildLevelData(num);
    game.player = createPlayer(game.level.spawn);
    game.levelTime = 0;
    game.coinsCollected = 0;
    game.totalCoinsInLevel = game.level.coins.length;
    game.enemiesDefeated = 0;
    game.cameraX = 0;
    game.shake = 0;
    game.projectiles = [];
    game.fallingBarrels = [];
    game.particles = [];
    game.popups = [];
    game.waveTime = 0;
    game.lightningAlpha = 0;

    // Normalize entities
    game.level.coins = game.level.coins.map((c) => ({ ...c, collected: false, bob: Math.random() * 6 }));
    game.level.hearts = (game.level.hearts || []).map((h) => ({ ...h, collected: false }));
    game.level.enemies = game.level.enemies.map((e, idx) => ({
      id: `enemy_${idx}`,
      ...e,
      w: 36,
      h: 44,
      dir: 1,
      maxHp: e.hp,
      invuln: 0,
      attackTimer: 0,
      alive: true,
    }));
    game.level.platforms = game.level.platforms.map((p) => ({
      ...p,
      origX: p.x,
      origY: p.y,
      crumbleTimer: 0,
      fallen: false,
      respawnTimer: 0,
    }));
    if (game.level.keyItem) {
      game.level.keyItem.collected = false;
    }

    hideAllOverlays();
    game.state = 'playing';
    showObjectiveBanner(game.level.objective, 5.5);
    updateHud();
    sfx.startBgm(num - 1);
  }

  let bannerTimeout = null;
  function showObjectiveBanner(text, seconds = 3.5) {
    objectiveBanner.textContent = text;
    objectiveBanner.classList.remove('hidden');
    if (bannerTimeout) clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => {
      objectiveBanner.classList.add('hidden');
    }, seconds * 1000);
  }

  function hideAllOverlays() {
    [screenMenu, screenLevels, screenPause, screenLevelClear, screenGameOver, screenVictory].forEach((el) =>
      el.classList.add('hidden')
    );
  }

  function showMenu() {
    game.state = 'menu';
    sfx.stopBgm();
    hideAllOverlays();
    screenMenu.classList.remove('hidden');
  }

  function showLevelSelect() {
    game.state = 'levels';
    sfx.stopBgm();
    renderLevelCards();
    hideAllOverlays();
    screenLevels.classList.remove('hidden');
  }

  function pauseGame() {
    if (game.state !== 'playing') return;
    game.state = 'paused';
    pauseLevelInfo.textContent = `Level ${game.level.num} – ${game.level.name} (${game.level.difficulty})`;
    hideAllOverlays();
    screenPause.classList.remove('hidden');
  }

  function resumeGame() {
    if (game.state !== 'paused') return;
    hideAllOverlays();
    game.state = 'playing';
  }

  function completeLevel() {
    game.state = 'levelClear';
    sfx.stopBgm();
    sfx.unlock();

    const timeBonus = Math.max(0, Math.round(300 - game.levelTime * 3));
    game.score += 250 + timeBonus;

    if (!saveData.completed.includes(game.levelNum)) {
      saveData.completed.push(game.levelNum);
    }
    if (game.levelNum < 4 && saveData.unlockedLevel < game.levelNum + 1) {
      saveData.unlockedLevel = game.levelNum + 1;
    }
    if (game.score > saveData.bestScore) saveData.bestScore = game.score;
    writeSave(saveData);

    if (game.levelNum === 4) {
      triggerVictory(timeBonus);
      return;
    }

    clearTitle.textContent = `${game.level.name.toUpperCase()} CLEARED!`;
    clearStats.innerHTML = `
      <div class="stat-row"><span>Coins Collected</span><span>${game.coinsCollected}/${game.totalCoinsInLevel}</span></div>
      <div class="stat-row"><span>Pirates Defeated</span><span>${game.enemiesDefeated}</span></div>
      <div class="stat-row"><span>Time</span><span>${game.levelTime.toFixed(1)}s</span></div>
      <div class="stat-row"><span>Total Score</span><span>${game.score}</span></div>
    `;
    hideAllOverlays();
    screenLevelClear.classList.remove('hidden');
    updateHud();
  }

  function triggerVictory(timeBonus = 0) {
    game.state = 'victory';
    sfx.stopBgm();
    sfx.victory();
    const rank = game.score >= 1800 ? 'LEGENDARY PIRATE KING' : game.score >= 1200 ? 'MASTER CORSAIR' : 'BRAVE BUCCANEER';
    victoryStats.innerHTML = `
      <div class="stat-row"><span>Final Score</span><span>${game.score}</span></div>
      <div class="stat-row"><span>Cave Coins</span><span>${game.coinsCollected}/${game.totalCoinsInLevel}</span></div>
      <div class="stat-row"><span>Boss Time Bonus</span><span>+${timeBonus}</span></div>
      <div class="stat-row"><span>Pirate Rank</span><span>${rank}</span></div>
    `;
    hideAllOverlays();
    screenVictory.classList.remove('hidden');
    updateHud();
  }

  function triggerGameOver(reason) {
    game.state = 'gameOver';
    sfx.stopBgm();
    sfx.hurt();
    gameOverReason.textContent = reason;
    gameOverStats.innerHTML = `
      <div class="stat-row"><span>Level</span><span>${game.levelNum} – ${game.level.name}</span></div>
      <div class="stat-row"><span>Score</span><span>${game.score}</span></div>
      <div class="stat-row"><span>Coins</span><span>${game.coinsCollected}/${game.totalCoinsInLevel}</span></div>
      <div class="stat-row"><span>Best Score</span><span>${saveData.bestScore}</span></div>
    `;
    hideAllOverlays();
    screenGameOver.classList.remove('hidden');
  }

  function renderLevelCards() {
    levelCardsEl.innerHTML = '';
    LEVEL_META.forEach((meta) => {
      const unlocked = meta.id <= saveData.unlockedLevel;
      const done = saveData.completed.includes(meta.id);
      const card = document.createElement('button');
      card.className = `level-card ${unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="level-card-top">
          <span class="level-card-title">Level ${meta.id}: ${meta.name}</span>
          <span class="diff-pill diff-${meta.difficulty}">${meta.difficulty}</span>
        </div>
        <div class="level-card-desc">${meta.subtitle}</div>
        <div class="level-card-status">${done ? '★ Completed' : unlocked ? '▶ Unlocked — Click to Sail' : '🔒 Complete previous level'}</div>
      `;
      if (unlocked) {
        card.addEventListener('click', () => startLevel(meta.id, meta.id === 1));
      }
      levelCardsEl.appendChild(card);
    });
  }

  // ---------- HUD UPDATE ----------
  function updateHud() {
    if (!game.level || !game.player) return;
    const p = game.player;
    const lvl = game.level;
    hudLevel.textContent = `LVL ${lvl.num} · ${lvl.name.toUpperCase()}`;
    hudHearts.textContent = '♥'.repeat(Math.max(0, p.hp)) + '♡'.repeat(Math.max(0, p.maxHp - p.hp));
    hudLives.textContent = `×${game.lives}`;
    hudCoins.textContent = lvl.num === 1 ? `${game.coinsCollected}/10` : `${game.coinsCollected}/${game.totalCoinsInLevel}`;
    hudKey.textContent = p.hasKey ? 'KEY FOUND' : 'KEY 0/1';
    hudKeyWrap.classList.toggle('unlocked', p.hasKey);

    if (lvl.capstan) {
      hudCapstanWrap.classList.remove('hidden');
      const pct = Math.round(lvl.capstan.progress * 100);
      hudCapstan.textContent = lvl.capstan.done ? 'OPEN!' : `${pct}%`;
      hudCapstanWrap.classList.toggle('done', lvl.capstan.done);
    } else {
      hudCapstanWrap.classList.add('hidden');
    }
    hudScore.textContent = game.score;
  }

  // ---------- PARTICLES & POPUPS ----------
  function spawnParticles(x, y, color, count = 10, speed = 130) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      game.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        size: 3 + Math.floor(Math.random() * 4),
        color,
      });
    }
  }

  function addPopup(x, y, text, color = '#ffe875') {
    game.popups.push({ x, y, text, color, life: 1.0 });
  }

  // ---------- PHYSICS & COLLISION HELPERS ----------
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function getSolidRects(lvl) {
    const solids = [];
    for (const p of lvl.platforms) {
      if (!p.fallen) solids.push(p);
    }
    for (const b of lvl.boxes) {
      solids.push(b);
    }
    if (lvl.vaultBarrier && !lvl.vaultBarrier.open) {
      solids.push(lvl.vaultBarrier);
    }
    return solids;
  }

  function damagePlayer(amount, knockDir, reason = 'Defeated by pirate foes!') {
    const p = game.player;
    if (p.invuln > 0 || game.state !== 'playing') return;
    p.hp -= amount;
    p.invuln = 1.15;
    p.vx = knockDir * 220;
    p.vy = -240;
    game.shake = 0.25;
    sfx.hurt();
    spawnParticles(p.x + p.w / 2, p.y + p.h / 2, '#ff4d5e', 14, 150);
    addPopup(p.x + 12, p.y - 8, `-${amount} HP`, '#ff5c6c');

    if (p.hp <= 0) {
      game.lives -= 1;
      if (game.lives <= 0) {
        p.hp = 0;
        updateHud();
        triggerGameOver(reason);
        return;
      }
      // Respawn at safe spot or level start
      p.hp = p.maxHp;
      p.x = p.safeX;
      p.y = p.safeY - 12;
      p.vx = 0;
      p.vy = 0;
      showObjectiveBanner(`Lost a life! ${game.lives} ${game.lives === 1 ? 'life' : 'lives'} remaining`, 2.5);
    }
    updateHud();
  }

  // ---------- UPDATE LOOP ----------
  let capstanSoundTimer = 0;

  function update(dt) {
    if (game.state !== 'playing') {
      clearJustPressed();
      return;
    }

    const lvl = game.level;
    const p = game.player;
    game.levelTime += dt;
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt);

    // 1. Update moving / bobbing / crumbling platforms
    for (const plat of lvl.platforms) {
      if (plat.vx) {
        const prevX = plat.x;
        plat.x += plat.vx * dt;
        if (plat.x < plat.minX) { plat.x = plat.minX; plat.vx = Math.abs(plat.vx); }
        if (plat.x > plat.maxX) { plat.x = plat.maxX; plat.vx = -Math.abs(plat.vx); }
        plat.dx = plat.x - prevX;
      } else {
        plat.dx = 0;
      }
      if (plat.bob) {
        plat.y = plat.origY + Math.sin(game.levelTime * 2.2 + (plat.phase || 0)) * plat.bob;
      }
      if (plat.crumble) {
        if (plat.crumbleTimer > 0 && !plat.fallen) {
          plat.crumbleTimer -= dt;
          if (plat.crumbleTimer <= 0) {
            plat.fallen = true;
            plat.respawnTimer = 2.5;
            spawnParticles(plat.x + plat.w / 2, plat.y + 10, '#8f5d38', 10, 90);
          }
        } else if (plat.fallen) {
          plat.respawnTimer -= dt;
          if (plat.respawnTimer <= 0) {
            plat.fallen = false;
            plat.crumbleTimer = 0;
          }
        }
      }
    }

    // 2. Player movement & jumping
    const moveLeft = keys.ArrowLeft || keys.KeyA;
    const moveRight = keys.ArrowRight || keys.KeyD;
    const jumpHeld = keys.Space || keys.ArrowUp || keys.KeyW;
    const jumpNew = justPressed.Space || justPressed.ArrowUp || justPressed.KeyW;

    const speed = 255;
    if (moveLeft && !moveRight) {
      p.vx = -speed;
      p.dir = -1;
    } else if (moveRight && !moveLeft) {
      p.vx = speed;
      p.dir = 1;
    } else {
      p.vx *= Math.pow(0.001, dt);
      if (Math.abs(p.vx) < 8) p.vx = 0;
    }

    if (p.onGround) p.coyote = 0.11;
    else p.coyote = Math.max(0, p.coyote - dt);

    if (jumpNew) p.jumpBuffer = 0.12;
    else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

    if (p.jumpBuffer > 0 && p.coyote > 0) {
      p.vy = -525;
      p.onGround = false;
      p.coyote = 0;
      p.jumpBuffer = 0;
      sfx.jump();
      spawnParticles(p.x + p.w / 2, p.y + p.h, '#d9c5a3', 5, 70);
    }

    // Variable jump height
    if (!jumpHeld && p.vy < -180) {
      p.vy *= 0.92;
    }

    // Gravity
    p.vy = Math.min(820, p.vy + 1320 * dt);

    // Horizontal move + collision
    const solids = getSolidRects(lvl);
    p.x += p.vx * dt;
    if (p.x < 0) p.x = 0;
    if (p.x + p.w > lvl.worldWidth) p.x = lvl.worldWidth - p.w;

    for (const s of solids) {
      if (rectsOverlap(p, s)) {
        if (p.vx > 0) p.x = s.x - p.w;
        else if (p.vx < 0) p.x = s.x + s.w;
      }
    }

    // Vertical move + collision
    p.y += p.vy * dt;
    p.onGround = false;
    let standingPlat = null;
    for (const s of solids) {
      if (rectsOverlap(p, s)) {
        if (p.vy > 0) {
          p.y = s.y - p.h;
          p.vy = 0;
          p.onGround = true;
          standingPlat = s;
        } else if (p.vy < 0) {
          p.y = s.y + s.h;
          p.vy = 0;
        }
      }
    }

    if (standingPlat) {
      if (standingPlat.dx) p.x += standingPlat.dx;
      if (standingPlat.crumble && standingPlat.crumbleTimer === 0) {
        standingPlat.crumbleTimer = 0.72;
      }
      if (!standingPlat.crumble && !standingPlat.vx) {
        p.safeX = Math.max(20, Math.min(lvl.worldWidth - 50, p.x));
        p.safeY = standingPlat.y - p.h;
      }
    }

    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.attackTimer > 0) p.attackTimer = Math.max(0, p.attackTimer - dt);
    p.animTimer += dt;

    // 3. Player Attack (X)
    if (justPressed.KeyX && p.attackCooldown <= 0) {
      p.attackTimer = 0.22;
      p.attackCooldown = 0.34;
      p.hitIds.clear();
      sfx.slash();
    }

    if (p.attackTimer > 0) {
      const slashBox = {
        x: p.dir === 1 ? p.x + p.w - 6 : p.x - 42,
        y: p.y + 4,
        w: 48,
        h: 36,
      };

      for (const e of lvl.enemies) {
        if (!e.alive || p.hitIds.has(e.id)) continue;
        if (rectsOverlap(slashBox, e)) {
          p.hitIds.add(e.id);
          e.hp -= 1;
          e.invuln = 0.25;
          sfx.hit();
          spawnParticles(e.x + e.w / 2, e.y + e.h / 2, '#ffd859', 10, 140);
          if (e.hp <= 0) {
            e.alive = false;
            game.enemiesDefeated += 1;
            game.score += 100;
            addPopup(e.x, e.y - 10, '+100', '#ffe875');
            spawnParticles(e.x + e.w / 2, e.y + e.h / 2, '#e85d5d', 16, 170);
          } else {
            addPopup(e.x, e.y - 8, 'HIT!', '#ffffff');
          }
          updateHud();
        }
      }

      if (lvl.boss && lvl.boss.alive && !p.hitIds.has('boss')) {
        if (rectsOverlap(slashBox, lvl.boss)) {
          p.hitIds.add('boss');
          lvl.boss.hp -= 1;
          lvl.boss.invuln = 0.35;
          game.shake = 0.16;
          sfx.bossHit();
          spawnParticles(lvl.boss.x + lvl.boss.w / 2, lvl.boss.y + 30, '#ffca3a', 14, 180);
          if (lvl.boss.hp <= 0) {
            lvl.boss.alive = false;
            game.enemiesDefeated += 1;
            game.score += 500;
            addPopup(lvl.boss.x, lvl.boss.y - 12, 'BOSS DEFEATED +500', '#ffe875');
            spawnParticles(lvl.boss.x + lvl.boss.w / 2, lvl.boss.y + 36, '#ffd43b', 35, 240);
            sfx.key();
            // Drop Master Key near boss
            lvl.keyItem = { x: lvl.boss.x + 16, y: 405, collected: false };
            showObjectiveBanner('Captain Dreadbeard fell! Grab the Key & hold E at the Ancient Capstan!', 5);
          } else {
            addPopup(lvl.boss.x + 12, lvl.boss.y - 8, `BOSS -1 (${lvl.boss.hp}/${lvl.boss.maxHp})`, '#ff9f43');
          }
          updateHud();
        }
      }
    }

    // 4. Capstan Operation (Hold E)
    p.cranking = false;
    if (lvl.capstan && !lvl.capstan.done) {
      const cap = lvl.capstan;
      const dist = Math.hypot((p.x + p.w / 2) - (cap.x + cap.w / 2), (p.y + p.h / 2) - (cap.y + cap.h / 2));
      const canOperate = !cap.requiresBoss || (lvl.boss && !lvl.boss.alive);
      if (dist < 76 && keys.KeyE && canOperate) {
        p.cranking = true;
        cap.progress = Math.min(1, cap.progress + dt * 0.56);
        cap.angle += dt * 5.8;
        capstanSoundTimer -= dt;
        if (capstanSoundTimer <= 0) {
          sfx.capstanTick();
          capstanSoundTimer = 0.16;
        }
        if (cap.progress >= 1) {
          cap.done = true;
          sfx.unlock();
          game.score += 200;
          addPopup(cap.x, cap.y - 14, 'CAPSTAN ACTIVATED +200', '#7dffb3');
          spawnParticles(cap.x + cap.w / 2, cap.y + 20, '#ffd43b', 22, 160);
          if (lvl.vaultBarrier) {
            lvl.vaultBarrier.open = true;
            showObjectiveBanner('Ancient Vault opened! Unlock the Treasure Chest!', 4.5);
          } else {
            showObjectiveBanner('Ship Gate unlocked! Head right to exit!', 4);
          }
        }
        updateHud();
      }
    }

    // 5. Collectibles: Coins, Key, Hearts
    for (const c of lvl.coins) {
      if (c.collected) continue;
      if (rectsOverlap(p, { x: c.x - 10, y: c.y - 10, w: 28, h: 28 })) {
        c.collected = true;
        game.coinsCollected += 1;
        game.score += 25;
        sfx.coin();
        spawnParticles(c.x + 8, c.y + 8, '#ffd43b', 8, 100);
        addPopup(c.x, c.y - 8, '+25', '#ffe875');
        updateHud();
      }
    }

    if (lvl.keyItem && !lvl.keyItem.collected) {
      const k = lvl.keyItem;
      if (rectsOverlap(p, { x: k.x - 8, y: k.y - 8, w: 32, h: 32 })) {
        k.collected = true;
        p.hasKey = true;
        game.score += 150;
        sfx.key();
        spawnParticles(k.x + 12, k.y + 12, '#fff07c', 18, 150);
        addPopup(k.x, k.y - 10, 'GOLDEN KEY!', '#fff07c');
        updateHud();
      }
    }

    for (const h of lvl.hearts) {
      if (h.collected) continue;
      if (rectsOverlap(p, { x: h.x - 6, y: h.y - 6, w: 28, h: 28 })) {
        h.collected = true;
        p.hp = Math.min(p.maxHp, p.hp + 1);
        sfx.key();
        addPopup(h.x, h.y - 8, '+1 HP', '#ff6b81');
        updateHud();
      }
    }

    // 6. Enemies AI
    for (const e of lvl.enemies) {
      if (!e.alive) continue;
      if (e.invuln > 0) e.invuln = Math.max(0, e.invuln - dt);

      const dxToPlayer = (p.x + p.w / 2) - (e.x + e.w / 2);
      const dyToPlayer = Math.abs(p.y - e.y);
      let spd = e.speed;
      if (Math.abs(dxToPlayer) < 150 && dyToPlayer < 50) {
        e.dir = dxToPlayer >= 0 ? 1 : -1;
        spd = e.speed * 1.35;
        e.attackTimer = 0.25;
      } else {
        e.attackTimer = Math.max(0, e.attackTimer - dt);
      }

      e.x += e.dir * spd * dt;
      if (e.x < e.minX) { e.x = e.minX; e.dir = 1; }
      if (e.x > e.maxX) { e.x = e.maxX; e.dir = -1; }

      if (rectsOverlap(p, e)) {
        damagePlayer(1, p.x < e.x ? -1 : 1, 'Cut down by enemy pirates!');
      }
    }

    // 7. Level 2 Moving Hazards (Rollers & Swinging Pulley)
    for (const hz of lvl.hazards) {
      if (hz.type === 'roller') {
        hz.x += hz.vx * dt;
        if (hz.x < hz.minX) { hz.x = hz.minX; hz.vx = Math.abs(hz.vx); }
        if (hz.x > hz.maxX) { hz.x = hz.maxX; hz.vx = -Math.abs(hz.vx); }
        const box = { x: hz.x - hz.r, y: hz.y - hz.r, w: hz.r * 2, h: hz.r * 2 };
        if (rectsOverlap(p, box)) {
          damagePlayer(1, p.x < hz.x ? -1 : 1, 'Crushed by a runaway cannonball!');
        }
      } else if (hz.type === 'swing') {
        const ang = Math.sin(game.levelTime * hz.speed) * hz.amp;
        hz.bx = hz.anchorX + Math.sin(ang) * hz.len;
        hz.by = hz.anchorY + Math.cos(ang) * hz.len;
        const box = { x: hz.bx - hz.r, y: hz.by - hz.r, w: hz.r * 2, h: hz.r * 2 };
        if (rectsOverlap(p, box)) {
          damagePlayer(1, p.x < hz.bx ? -1 : 1, 'Struck by swinging ship rigging!');
        }
      }
    }

    // 8. Level 3 Storm Waves & Falling Barrels
    if (lvl.hasWaves) {
      game.waveTime += dt;
      // Lightning flash occasionally
      if (game.lightningAlpha > 0) game.lightningAlpha = Math.max(0, game.lightningAlpha - dt * 2.4);
      else if (Math.random() < dt * 0.16) game.lightningAlpha = 0.55;

      const waveTop = getWaveHeightAt(p.x + p.w / 2);
      if (p.y + p.h - 6 > waveTop) {
        sfx.splash();
        damagePlayer(1, -p.dir, 'Swept away by the stormy sea waves!');
      }
    }

    if (lvl.fallingBarrelZones) {
      for (const z of lvl.fallingBarrelZones) {
        z.timer -= dt;
        if (z.timer <= 0) {
          z.timer = z.interval;
          // Only spawn if near camera
          if (Math.abs(z.x - (game.cameraX + W / 2)) < W * 0.75) {
            game.fallingBarrels.push({
              x: z.x + (Math.random() * 40 - 20),
              y: -36,
              w: 28,
              h: 32,
              vy: 230 + Math.random() * 60,
              warn: 0.45,
            });
          }
        }
      }
      for (let i = game.fallingBarrels.length - 1; i >= 0; i--) {
        const b = game.fallingBarrels[i];
        if (b.warn > 0) {
          b.warn -= dt;
        } else {
          b.y += b.vy * dt;
          if (rectsOverlap(p, b)) {
            damagePlayer(1, p.x < b.x ? -1 : 1, 'Hit by a falling storm barrel!');
            spawnParticles(b.x + 14, b.y + 16, '#8c532b', 10, 120);
            game.fallingBarrels.splice(i, 1);
            continue;
          }
          if (b.y > H + 40) game.fallingBarrels.splice(i, 1);
        }
      }
    }

    // 9. Level 4 Boss AI (Captain Dreadbeard)
    if (lvl.boss && lvl.boss.alive) {
      updateBoss(dt, lvl.boss, p);
    }

    // Projectiles (Boss cannonballs)
    for (let i = game.projectiles.length - 1; i >= 0; i--) {
      const pr = game.projectiles[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.vy += (pr.gravity || 0) * dt;
      if (pr.bounceY && pr.y + pr.r > pr.bounceY) {
        pr.y = pr.bounceY - pr.r;
        pr.vy = -Math.abs(pr.vy) * 0.68;
      }
      if (rectsOverlap(p, { x: pr.x - pr.r, y: pr.y - pr.r, w: pr.r * 2, h: pr.r * 2 })) {
        damagePlayer(1, pr.vx >= 0 ? 1 : -1, 'Blasted by Captain Dreadbeard!');
        spawnParticles(pr.x, pr.y, '#ff7b00', 10, 140);
        game.projectiles.splice(i, 1);
        continue;
      }
      if (pr.x < 0 || pr.x > lvl.worldWidth || pr.y > H + 50) {
        game.projectiles.splice(i, 1);
      }
    }

    // 10. Pit fall check
    if (p.y > H + 24) {
      sfx.splash();
      damagePlayer(1, -p.dir, 'Fell overboard into the deep sea!');
    }

    // 11. Goal / Level Completion Check
    if (lvl.goal && rectsOverlap(p, lvl.goal)) {
      if (lvl.num === 1) {
        if (!p.hasKey || game.coinsCollected < 10) {
          showObjectiveBanner(`Need Golden Key (${p.hasKey ? 'OK' : '0/1'}) & Coins (${game.coinsCollected}/10) to board!`, 2.0);
        } else {
          completeLevel();
        }
      } else if (lvl.num === 2) {
        if (!lvl.capstan.done || !p.hasKey) {
          showObjectiveBanner(`Spin the Capstan (${Math.round(lvl.capstan.progress * 100)}%) & grab the Key to unlock the Gate!`, 2.0);
        } else {
          completeLevel();
        }
      } else if (lvl.num === 3) {
        if (!p.hasKey) {
          showObjectiveBanner('Find the Golden Key before landing on the Final Island!', 2.0);
        } else {
          completeLevel();
        }
      } else if (lvl.num === 4) {
        if (lvl.capstan.done && !p.hasKey) {
          showObjectiveBanner('Grab Captain Dreadbeard\'s Golden Key to unlock the Treasure Chest!', 2.0);
        } else if (lvl.capstan.done && p.hasKey && !lvl.goal.opened) {
          lvl.goal.opened = true;
          sfx.unlock();
          spawnParticles(lvl.goal.x + 34, lvl.goal.y + 20, '#ffd43b', 40, 220);
          setTimeout(() => completeLevel(), 900);
        }
      }
    }

    // 12. Particles & Popups
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const pt = game.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
      if (pt.life <= 0) game.particles.splice(i, 1);
    }
    for (let i = game.popups.length - 1; i >= 0; i--) {
      const pp = game.popups[i];
      pp.y -= 36 * dt;
      pp.life -= dt;
      if (pp.life <= 0) game.popups.splice(i, 1);
    }

    // 13. Camera follow
    const targetCam = Math.max(0, Math.min(lvl.worldWidth - W, p.x - W * 0.36));
    game.cameraX += (targetCam - game.cameraX) * Math.min(1, dt * 8);

    clearJustPressed();
  }

  function updateBoss(dt, boss, p) {
    if (boss.invuln > 0) boss.invuln = Math.max(0, boss.invuln - dt);
    const dx = (p.x + p.w / 2) - (boss.x + boss.w / 2);
    boss.dir = dx >= 0 ? 1 : -1;

    boss.timer -= dt;
    if (boss.state === 'idle') {
      // Stalk towards player within arena
      if (Math.abs(dx) > 75 && p.x > 460) {
        boss.x += boss.dir * 95 * dt;
      }
      if (boss.timer <= 0 && p.x > 450) {
        const roll = Math.random();
        if (roll < 0.42) {
          boss.state = 'telegraph_dash';
          boss.timer = 0.48;
        } else if (roll < 0.78) {
          boss.state = 'throw';
          boss.timer = 0.4;
          game.projectiles.push({
            x: boss.x + boss.w / 2 + boss.dir * 24,
            y: boss.y + 28,
            vx: boss.dir * 270,
            vy: -210,
            r: 12,
            gravity: 540,
            bounceY: 450,
          });
          sfx.hit();
        } else {
          boss.state = 'jump_slam';
          boss.vy = -490;
          boss.vx = boss.dir * 210;
          boss.timer = 1.1;
          sfx.jump();
        }
      }
    } else if (boss.state === 'telegraph_dash') {
      if (boss.timer <= 0) {
        boss.state = 'dash';
        boss.timer = 0.45;
        boss.vx = boss.dir * 390;
        sfx.slash();
      }
    } else if (boss.state === 'dash') {
      boss.x += boss.vx * dt;
      if (boss.timer <= 0) {
        boss.state = 'idle';
        boss.timer = 1.05;
      }
    } else if (boss.state === 'throw') {
      if (boss.timer <= 0) {
        boss.state = 'idle';
        boss.timer = 1.0;
      }
    } else if (boss.state === 'jump_slam') {
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
      boss.vy += 1250 * dt;
      if (boss.y + boss.h >= 450) {
        boss.y = 450 - boss.h;
        boss.vy = 0;
        boss.vx = 0;
        game.shake = 0.22;
        sfx.hit();
        spawnParticles(boss.x + boss.w / 2, 448, '#ffd43b', 16, 170);
        boss.state = 'idle';
        boss.timer = 1.15;
      }
    }

    boss.x = Math.max(boss.arenaMinX, Math.min(boss.arenaMaxX, boss.x));
    if (rectsOverlap(p, boss)) {
      damagePlayer(1, p.x < boss.x ? -1 : 1, 'Defeated by Captain Dreadbeard!');
    }
  }

  function getWaveHeightAt(worldX) {
    const base = game.level.waveBaseY || 472;
    const surge = Math.sin(game.waveTime * 1.4) * 28; // periodic dangerous swell
    const ripple = Math.sin(worldX * 0.025 + game.waveTime * 4.5) * 10;
    return base - Math.max(0, surge) + ripple;
  }

  function clearJustPressed() {
    for (const k of Object.keys(justPressed)) justPressed[k] = false;
  }

  // ---------- RENDERING ----------
  function render() {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);

    const lvl = game.level || buildLevelData(1);
    const camX = game.cameraX || 0;

    ctx.save();
    if (game.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    // 1. Background per level theme
    drawBackground(lvl, camX);

    ctx.save();
    ctx.translate(-Math.round(camX), 0);

    // 2. World hints
    for (const h of lvl.hints || []) {
      ctx.fillStyle = 'rgba(18, 10, 6, 0.72)';
      ctx.font = 'bold 12px "Courier New", monospace';
      const tw = ctx.measureText(h.text).width;
      ctx.fillRect(h.x - 8, h.y - 14, tw + 16, 22);
      ctx.strokeStyle = '#a87314';
      ctx.strokeRect(h.x - 8, h.y - 14, tw + 16, 22);
      ctx.fillStyle = '#ffe885';
      ctx.fillText(h.text, h.x, h.y + 1);
    }

    // 3. Platforms & Wooden Boxes
    for (const plat of lvl.platforms) {
      if (!plat.fallen) drawPlatform(plat);
    }
    for (const box of lvl.boxes) {
      drawBox(box);
    }

    // 4. Vault barrier (Level 4)
    if (lvl.vaultBarrier && !lvl.vaultBarrier.open) {
      const vb = lvl.vaultBarrier;
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(vb.x, vb.y, vb.w, vb.h);
      ctx.fillStyle = '#e0ac34';
      for (let yy = vb.y + 12; yy < vb.y + vb.h; yy += 28) {
        ctx.fillRect(vb.x + 2, yy, vb.w - 4, 6);
      }
      ctx.strokeStyle = '#120905';
      ctx.lineWidth = 2;
      ctx.strokeRect(vb.x, vb.y, vb.w, vb.h);
    }

    // 5. Goal / Ship / Gate / Treasure Chest
    drawGoal(lvl);

    // 6. Capstan
    if (lvl.capstan) {
      drawCapstan(lvl.capstan);
    }

    // 7. Coins, Key, Hearts
    for (const c of lvl.coins) {
      if (!c.collected) drawCoin(c);
    }
    if (lvl.keyItem && !lvl.keyItem.collected) {
      drawKey(lvl.keyItem);
    }
    for (const h of lvl.hearts || []) {
      if (!h.collected) drawHeartPickup(h);
    }

    // 8. Level 2 Hazards & Level 3 Falling Barrels
    for (const hz of lvl.hazards || []) {
      if (hz.type === 'roller') {
        ctx.fillStyle = '#252a34';
        ctx.beginPath();
        ctx.arc(hz.x, hz.y, hz.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6c7687';
        ctx.fillRect(hz.x - 5, hz.y - 6, 5, 5);
        ctx.strokeStyle = '#ff4d5e';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (hz.type === 'swing' && hz.bx !== undefined) {
        ctx.strokeStyle = '#c29b61';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(hz.anchorX, hz.anchorY);
        ctx.lineTo(hz.bx, hz.by);
        ctx.stroke();
        ctx.fillStyle = '#6b3d1e';
        ctx.fillRect(hz.bx - hz.r, hz.by - hz.r, hz.r * 2, hz.r * 2);
        ctx.strokeStyle = '#e0ac34';
        ctx.strokeRect(hz.bx - hz.r, hz.by - hz.r, hz.r * 2, hz.r * 2);
      }
    }

    for (const b of game.fallingBarrels) {
      if (b.warn > 0) {
        ctx.fillStyle = 'rgba(255, 70, 70, 0.85)';
        ctx.font = 'bold 20px "Courier New", monospace';
        ctx.fillText('!', b.x + 8, 36);
      } else {
        ctx.fillStyle = '#734222';
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.fillStyle = '#3d4554';
        ctx.fillRect(b.x, b.y + 6, b.w, 4);
        ctx.fillRect(b.x, b.y + b.h - 10, b.w, 4);
        ctx.strokeStyle = '#1a0e08';
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }
    }

    // 9. Enemies & Boss
    for (const e of lvl.enemies) {
      if (e.alive) drawEnemy(e);
    }
    if (lvl.boss && lvl.boss.alive) {
      drawBoss(lvl.boss);
    }

    // Boss Cannonballs
    for (const pr of game.projectiles) {
      ctx.fillStyle = '#1f232b';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff6b35';
      ctx.fillRect(pr.x - 3, pr.y - 3, 5, 5);
    }

    // 10. Player
    if (game.player) drawPlayer(game.player);

    // 11. Particles & Popups
    for (const pt of game.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    for (const pp of game.popups) {
      ctx.globalAlpha = Math.min(1, pp.life * 1.4);
      ctx.font = 'bold 13px "Courier New", monospace';
      ctx.fillStyle = '#120905';
      ctx.fillText(pp.text, pp.x + 1, pp.y + 1);
      ctx.fillStyle = pp.color;
      ctx.fillText(pp.text, pp.x, pp.y);
    }
    ctx.globalAlpha = 1;

    // 12. Stormy Sea Waves (foreground)
    if (lvl.hasWaves) {
      drawStormWaves(camX);
    }

    ctx.restore(); // end camera transform

    // 13. Rain & Lightning overlay in Level 3
    if (lvl.theme === 'storm') {
      ctx.strokeStyle = 'rgba(180, 220, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const r of game.rain) {
        r.x -= 90 * 0.016;
        r.y += r.spd * 0.016;
        if (r.y > H) { r.y = -20; r.x = Math.random() * (W + 100); }
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - 4, r.y + r.len);
      }
      ctx.stroke();
      if (game.lightningAlpha > 0) {
        ctx.fillStyle = `rgba(235, 245, 255, ${game.lightningAlpha})`;
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 14. Boss Health Bar (Level 4)
    if (lvl.boss && lvl.boss.alive && game.state === 'playing') {
      drawBossHealthBar(lvl.boss);
    }

    ctx.restore();
  }

  function drawBackground(lvl, camX) {
    if (lvl.theme === 'island' || lvl.theme === 'deck') {
      if (assets.background.complete && assets.background.naturalWidth > 0) {
        const tileW = W;
        const offset = -((camX * 0.25) % tileW);
        ctx.drawImage(assets.background, offset, 0, tileW, H);
        ctx.drawImage(assets.background, offset + tileW, 0, tileW, H);
      } else {
        ctx.fillStyle = '#29406e';
        ctx.fillRect(0, 0, W, H);
      }
      if (lvl.theme === 'deck') {
        // Draw tall ship masts & rigging in parallax
        const mastXs = [240, 740, 1240];
        for (const mx of mastXs) {
          const sx = mx - (camX * 0.5) % 1400;
          ctx.fillStyle = '#4a2a17';
          ctx.fillRect(sx, 20, 18, 430);
          ctx.fillStyle = 'rgba(240, 228, 205, 0.22)';
          ctx.fillRect(sx - 90, 50, 198, 210);
        }
      }
    } else if (lvl.theme === 'storm') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#0a1220');
      grad.addColorStop(0.6, '#182b42');
      grad.addColorStop(1, '#0e2438');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      // Storm clouds
      ctx.fillStyle = '#1b2638';
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 230 - camX * 0.2) % (W + 240)) - 120;
        ctx.fillRect(cx, 24 + (i % 2) * 18, 160, 38);
      }
    } else if (lvl.theme === 'cave') {
      ctx.fillStyle = '#140f17';
      ctx.fillRect(0, 0, W, H);
      // Stalactites & cave arches
      ctx.fillStyle = '#241b29';
      for (let i = 0; i < 12; i++) {
        const sx = ((i * 110 - camX * 0.3) % (W + 140)) - 60;
        ctx.fillRect(sx, 0, 38, 65 + (i % 3) * 28);
      }
      // Cave torches
      for (let tx = 140; tx < W + 200; tx += 220) {
        const rx = tx - (camX * 0.65) % 440;
        ctx.fillStyle = '#4a2b18';
        ctx.fillRect(rx, 240, 8, 34);
        const flicker = Math.sin(performance.now() * 0.015 + tx) * 3;
        ctx.fillStyle = 'rgba(255, 160, 40, 0.22)';
        ctx.beginPath();
        ctx.arc(rx + 4, 234, 28 + flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9f1c';
        ctx.fillRect(rx, 228, 8, 12);
        ctx.fillStyle = '#fff394';
        ctx.fillRect(rx + 2, 232, 4, 6);
      }
    }
  }

  function drawPlatform(p) {
    if (p.kind === 'sand') {
      ctx.fillStyle = '#e0b86e';
      ctx.fillRect(p.x, p.y, p.w, 16);
      ctx.fillStyle = '#b88b44';
      ctx.fillRect(p.x, p.y + 16, p.w, p.h - 16);
      ctx.fillStyle = '#529e47';
      ctx.fillRect(p.x, p.y, p.w, 5);
    } else if (p.kind === 'deck' || p.kind === 'pier' || p.kind === 'wood' || p.kind === 'plank') {
      ctx.fillStyle = '#7c4b28';
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = '#9e6237';
      ctx.fillRect(p.x, p.y, p.w, 6);
      ctx.fillStyle = '#4d2b15';
      for (let x = p.x + 28; x < p.x + p.w; x += 32) {
        ctx.fillRect(x, p.y, 2, Math.min(p.h, 24));
      }
    } else if (p.kind === 'broken' || p.kind === 'wreck') {
      const shakeX = p.crumbleTimer > 0 ? (Math.random() - 0.5) * 4 : 0;
      ctx.fillStyle = p.crumble ? '#8c4c2e' : '#633c22';
      ctx.fillRect(p.x + shakeX, p.y, p.w, p.h);
      ctx.fillStyle = '#3b2112';
      ctx.fillRect(p.x + shakeX + 18, p.y + 2, 4, 8);
      ctx.fillRect(p.x + shakeX + p.w - 30, p.y + 4, 4, 8);
    } else if (p.kind === 'stone' || p.kind === 'goldstone') {
      ctx.fillStyle = p.kind === 'goldstone' ? '#4f4024' : '#332b3b';
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = p.kind === 'goldstone' ? '#e6b83c' : '#574a63';
      ctx.fillRect(p.x, p.y, p.w, 6);
    }
    ctx.strokeStyle = '#140b07';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x, p.y, p.w, p.h);
  }

  function drawBox(b) {
    ctx.fillStyle = '#8f5930';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = '#2a160a';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = '#5c3419';
    ctx.beginPath();
    ctx.moveTo(b.x + 4, b.y + 4);
    ctx.lineTo(b.x + b.w - 4, b.y + b.h - 4);
    ctx.moveTo(b.x + b.w - 4, b.y + 4);
    ctx.lineTo(b.x + 4, b.y + b.h - 4);
    ctx.stroke();
  }

  function drawCoin(c) {
    const frame = Math.floor(performance.now() / 130 + c.bob) % 4;
    const bobY = Math.sin(performance.now() / 260 + c.bob) * 3;
    if (assets.coin.complete && assets.coin.naturalWidth > 0) {
      ctx.drawImage(assets.coin, frame * 16, 0, 16, 16, c.x, c.y + bobY, 22, 22);
    } else {
      ctx.fillStyle = '#ffd43b';
      ctx.fillRect(c.x, c.y + bobY, 16, 16);
    }
  }

  function drawKey(k) {
    const bobY = Math.sin(performance.now() / 220) * 4;
    const x = k.x;
    const y = k.y + bobY;
    ctx.fillStyle = 'rgba(255, 225, 80, 0.28)';
    ctx.beginPath();
    ctx.arc(x + 12, y + 12, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd43b';
    ctx.fillRect(x + 2, y + 4, 12, 12);
    ctx.fillStyle = '#24140c';
    ctx.fillRect(x + 6, y + 8, 4, 4);
    ctx.fillStyle = '#ffd43b';
    ctx.fillRect(x + 14, y + 8, 12, 4);
    ctx.fillRect(x + 20, y + 12, 3, 5);
    ctx.fillRect(x + 24, y + 12, 3, 4);
  }

  function drawHeartPickup(h) {
    const bobY = Math.sin(performance.now() / 240) * 3;
    ctx.fillStyle = '#ff4757';
    ctx.font = 'bold 24px monospace';
    ctx.fillText('♥', h.x, h.y + 20 + bobY);
  }

  function drawCapstan(cap) {
    if (assets.capstan.complete && assets.capstan.naturalWidth > 0) {
      // Base drum (left 48x48)
      ctx.drawImage(assets.capstan, 0, 0, 48, 48, cap.x, cap.y, 64, 64);
      // Rotating wheel (right 48x48)
      ctx.save();
      ctx.translate(cap.x + 32, cap.y + 20);
      ctx.rotate(cap.angle);
      ctx.drawImage(assets.capstan, 48, 0, 48, 48, -26, -26, 52, 52);
      ctx.restore();
    } else {
      ctx.fillStyle = '#8c532b';
      ctx.fillRect(cap.x + 12, cap.y + 12, 40, 52);
    }

    // Progress bar / prompt above capstan
    if (!cap.done) {
      const canOperate = !cap.requiresBoss || (game.level.boss && !game.level.boss.alive);
      const label = canOperate ? '[Hold E] Spin Capstan' : 'Defeat Boss First!';
      ctx.fillStyle = 'rgba(18, 10, 6, 0.85)';
      ctx.fillRect(cap.x - 42, cap.y - 34, 150, 22);
      ctx.fillStyle = canOperate ? '#ffe885' : '#ff8a8a';
      ctx.font = 'bold 11px "Courier New", monospace';
      ctx.fillText(label, cap.x - 36, cap.y - 19);
      if (cap.progress > 0) {
        ctx.fillStyle = '#24140c';
        ctx.fillRect(cap.x - 10, cap.y - 9, 84, 7);
        ctx.fillStyle = '#2ec98a';
        ctx.fillRect(cap.x - 10, cap.y - 9, 84 * cap.progress, 7);
      }
    }
  }

  function drawGoal(lvl) {
    const g = lvl.goal;
    if (g.type === 'ship' || g.type === 'island') {
      if (assets.ship.complete && assets.ship.naturalWidth > 0) {
        ctx.drawImage(assets.ship, g.x - 10, g.y - 10, 130, 110);
      }
      ctx.fillStyle = '#ffe885';
      ctx.font = 'bold 12px "Courier New", monospace';
      ctx.fillText(g.type === 'island' ? 'FINAL ISLAND' : 'BOARD SHIP →', g.x + 12, g.y - 14);
    } else if (g.type === 'gate') {
      const unlocked = lvl.capstan && lvl.capstan.done && game.player && game.player.hasKey;
      ctx.fillStyle = unlocked ? '#1b3b2c' : '#3d2214';
      ctx.fillRect(g.x, g.y, g.w, g.h);
      ctx.strokeStyle = unlocked ? '#2ec98a' : '#f5c542';
      ctx.lineWidth = 3;
      ctx.strokeRect(g.x, g.y, g.w, g.h);
      ctx.fillStyle = unlocked ? '#7dffb3' : '#ffd43b';
      ctx.font = 'bold 12px "Courier New", monospace';
      ctx.fillText(unlocked ? 'OPEN!' : 'GATE LOCKED', g.x - 8, g.y - 10);
    } else if (g.type === 'treasure') {
      const frame = g.opened ? 1 : 0;
      if (assets.treasure.complete && assets.treasure.naturalWidth > 0) {
        ctx.drawImage(assets.treasure, frame * 48, 0, 48, 48, g.x, g.y, 68, 68);
      } else {
        ctx.fillStyle = '#f5c542';
        ctx.fillRect(g.x, g.y, g.w, g.h);
      }
    }
  }

  function drawPlayer(p) {
    if (p.invuln > 0 && Math.floor(p.invuln * 16) % 2 === 0) return;

    let frame = 0;
    if (p.attackTimer > 0) frame = 3;
    else if (!p.onGround) frame = 2;
    else if (Math.abs(p.vx) > 20 || p.cranking) frame = Math.floor(p.animTimer * 10) % 2 === 0 ? 1 : 2;

    ctx.save();
    const cx = Math.round(p.x + p.w / 2);
    const cy = Math.round(p.y + p.h / 2);
    ctx.translate(cx, cy);
    ctx.scale(p.dir, 1);

    if (assets.player.complete && assets.player.naturalWidth > 0) {
      ctx.drawImage(assets.player, frame * 32, 0, 32, 32, -24, -26, 48, 48);
    } else {
      ctx.fillStyle = '#1f4e78';
      ctx.fillRect(-16, -22, 32, 44);
    }

    // Slash arc visual
    if (p.attackTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 240, 150, 0.9)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(14, 0, 26, -0.9, 0.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    if (e.invuln > 0 && Math.floor(e.invuln * 20) % 2 === 0) return;
    const frame = e.attackTimer > 0 ? 2 : Math.floor(performance.now() / 180) % 2;
    ctx.save();
    ctx.translate(Math.round(e.x + e.w / 2), Math.round(e.y + e.h / 2));
    // enemy.png faces left by default
    ctx.scale(e.dir === -1 ? 1 : -1, 1);
    if (assets.enemy.complete && assets.enemy.naturalWidth > 0) {
      ctx.drawImage(assets.enemy, frame * 32, 0, 32, 32, -24, -26, 48, 48);
    } else {
      ctx.fillStyle = '#c93232';
      ctx.fillRect(-16, -22, 32, 44);
    }
    ctx.restore();

    // Small HP pips above wounded enemies
    if (e.hp < e.maxHp) {
      ctx.fillStyle = '#140b07';
      ctx.fillRect(e.x + 4, e.y - 10, 28, 5);
      ctx.fillStyle = '#ff4757';
      ctx.fillRect(e.x + 5, e.y - 9, (26 * e.hp) / e.maxHp, 3);
    }
  }

  function drawBoss(boss) {
    if (boss.invuln > 0 && Math.floor(boss.invuln * 20) % 2 === 0) return;
    const frame = boss.state === 'dash' || boss.state === 'telegraph_dash' ? 2 : Math.floor(performance.now() / 200) % 2;

    ctx.save();
    ctx.translate(Math.round(boss.x + boss.w / 2), Math.round(boss.y + boss.h / 2));
    ctx.scale(boss.dir === -1 ? 1 : -1, 1);

    // Aura telegraph
    if (boss.state === 'telegraph_dash') {
      ctx.fillStyle = 'rgba(255, 60, 60, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
    }

    if (assets.enemy.complete && assets.enemy.naturalWidth > 0) {
      ctx.drawImage(assets.enemy, frame * 32, 0, 32, 32, -42, -44, 84, 84);
    }
    // Captain Dreadbeard's Golden Crown / Plume
    ctx.fillStyle = '#f5c542';
    ctx.fillRect(-16, -42, 32, 8);
    ctx.fillStyle = '#d92638';
    ctx.fillRect(-8, -52, 16, 10);
    ctx.restore();
  }

  function drawBossHealthBar(boss) {
    const bw = 380;
    const bx = (W - bw) / 2;
    const by = 44;
    ctx.fillStyle = 'rgba(18, 10, 6, 0.88)';
    ctx.fillRect(bx - 6, by - 22, bw + 12, 38);
    ctx.strokeStyle = '#f5c542';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx - 6, by - 22, bw + 12, 38);
    ctx.fillStyle = '#ffe885';
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.fillText('CAPTAIN DREADBEARD', bx, by - 6);
    ctx.fillStyle = '#2d1216';
    ctx.fillRect(bx, by, bw, 10);
    ctx.fillStyle = '#e63946';
    ctx.fillRect(bx, by, (bw * Math.max(0, boss.hp)) / boss.maxHp, 10);
  }

  function drawStormWaves(camX) {
    ctx.fillStyle = 'rgba(24, 92, 138, 0.78)';
    ctx.beginPath();
    const startX = Math.floor(camX / 20) * 20;
    ctx.moveTo(startX, H);
    for (let x = startX; x <= camX + W + 40; x += 20) {
      ctx.lineTo(x, getWaveHeightAt(x));
    }
    ctx.lineTo(camX + W + 40, H);
    ctx.closePath();
    ctx.fill();

    // Foam crest
    ctx.strokeStyle = '#9ee4ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = startX; x <= camX + W + 40; x += 20) {
      const y = getWaveHeightAt(x);
      if (x === startX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // ---------- BUTTON WIRING ----------
  document.getElementById('btnStartGame').addEventListener('click', () => {
    sfx.init();
    startLevel(1, true);
  });
  document.getElementById('btnOpenLevels').addEventListener('click', showLevelSelect);
  document.getElementById('btnBackMenu').addEventListener('click', showMenu);

  document.getElementById('btnResume').addEventListener('click', resumeGame);
  document.getElementById('btnPauseRestart').addEventListener('click', () => startLevel(game.levelNum, false));
  document.getElementById('btnPauseLevels').addEventListener('click', showLevelSelect);
  document.getElementById('btnPauseMenu').addEventListener('click', showMenu);

  document.getElementById('btnNextLevel').addEventListener('click', () => startLevel(Math.min(4, game.levelNum + 1), false));
  document.getElementById('btnReplayLevel').addEventListener('click', () => startLevel(game.levelNum, false));

  document.getElementById('btnRetry').addEventListener('click', () => {
    if (game.lives <= 0) game.lives = 3;
    startLevel(game.levelNum, false);
  });
  document.getElementById('btnGameOverMenu').addEventListener('click', showMenu);

  document.getElementById('btnPlayAgain').addEventListener('click', () => startLevel(1, true));
  document.getElementById('btnVictoryLevels').addEventListener('click', showLevelSelect);

  btnMute.addEventListener('click', () => sfx.toggleMute());
  btnPause.addEventListener('click', () => {
    if (game.state === 'playing') pauseGame();
    else if (game.state === 'paused') resumeGame();
  });
  btnRestart.addEventListener('click', () => {
    if (game.level) startLevel(game.levelNum, false);
  });
  btnMenu.addEventListener('click', showMenu);

  // ---------- MAIN LOOP ----------
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.04, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  game.level = buildLevelData(1);
  game.player = createPlayer(game.level.spawn);
  updateHud();
  requestAnimationFrame(loop);
})();
