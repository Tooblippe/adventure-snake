const canvas = document.getElementById("game");
const context = canvas.getContext("2d");
const editorCanvas = document.getElementById("editor");
const editorContext = editorCanvas.getContext("2d");
const levelSplashElement = document.getElementById("level-splash");
const levelSplashTextElement = document.getElementById("level-splash-text");
const scoreElement = document.getElementById("score");
const bestScoreElement = document.getElementById("best-score");
const targetScoreElement = document.getElementById("target-score");
const levelIndicatorElement = document.getElementById("level-indicator");
const statusElement = document.getElementById("status");
const editorStatusElement = document.getElementById("editor-status");
const restartButton = document.getElementById("restart");
const restartLevelZeroButton = document.getElementById("restart-level-0");
const gameOverOverlayElement = document.getElementById("game-over-overlay");
const gameOverScoreElement = document.getElementById("game-over-score");
const gameOverOkButton = document.getElementById("game-over-ok");
const musicToggleButton = document.getElementById("music-toggle");
const playTabButton = document.getElementById("play-tab");
const editorTabButton = document.getElementById("editor-tab");
const settingsTabButton = document.getElementById("settings-tab");
const playPanel = document.getElementById("play-panel");
const editorPanel = document.getElementById("editor-panel");
const settingsPanel = document.getElementById("settings-panel");
const levelNumberInput = document.getElementById("level-number");
const editorTargetScoreInput = document.getElementById("editor-target-score");
const editorBackgroundColorInput = document.getElementById("editor-background-color");
const loadLevelButton = document.getElementById("load-level");
const saveLevelButton = document.getElementById("save-level");
const newLevelButton = document.getElementById("new-level");
const clearWallsButton = document.getElementById("clear-walls");
const speedSlider = document.getElementById("speed-slider");
const speedSettingValueElement = document.getElementById("speed-setting-value");

const gridSize = 25;
const tileCount = canvas.width / gridSize;
const baseTickMs = 120;
const defaultBoardBackground = "#132238";
const speedStorageKey = "snake-speed-step";
const levelsStorageKey = "snake-levels";
const activeLevelStorageKey = "snake-active-level";
const bestScoreStorageKey = "snake-best-score";
const musicEnabledStorageKey = "snake-music-enabled";
const baseSnakeColors = {
  body: [128, 237, 153],
  head: [87, 204, 153],
  accent: [209, 255, 224],
};
const waveDurationMs = 1100;
const waveSegmentLag = 0.45;
const waveCycles = 2.6;
const restrictedFoodChance = 0.28;
const maxFoodBatchSize = 5;
const portalSpawnChance = 0.025;
const spawnSnake = [
  { x: 10, y: 10 },
  { x: 9, y: 10 },
  { x: 8, y: 10 },
];
const defaultLevels = [
  { id: 0, targetScore: 20, backgroundColor: defaultBoardBackground, walls: [] },
];
const entryDirections = [
  { side: "left", vector: { x: 1, y: 0 } },
  { side: "right", vector: { x: -1, y: 0 } },
  { side: "top", vector: { x: 0, y: 1 } },
  { side: "bottom", vector: { x: 0, y: -1 } },
];
const soundtrackStepDuration = 0.19;
const soundtrackLookAhead = 0.12;
const soundtrackSchedulerMs = 90;
const soundtrackSteps = [
  { lead: 76, harmony: 64, bass: 45, kick: true },
  { lead: 79, hat: true },
  { lead: 81, harmony: 69, bass: 48, snare: true },
  { lead: 84, arp: 88, hat: true },
  { lead: 81, harmony: 69, bass: 50, kick: true },
  { lead: 79, arp: 83, hat: true },
  { lead: 76, harmony: 64, bass: 48, snare: true },
  { lead: 72, hat: true },
  { lead: 74, harmony: 62, bass: 43, kick: true },
  { lead: 77, arp: 81, hat: true },
  { lead: 79, harmony: 67, bass: 47, snare: true },
  { lead: 81, arp: 84, hat: true },
  { lead: 79, harmony: 67, bass: 48, kick: true },
  { lead: 77, arp: 81, hat: true },
  { lead: 74, harmony: 62, bass: 47, snare: true },
  { lead: 72, hat: true },
];

let bestScore = Number(localStorage.getItem(bestScoreStorageKey) || 0);
let musicEnabled = localStorage.getItem(musicEnabledStorageKey) !== "off";
let speedStep = Math.max(-5, Math.min(5, Number(localStorage.getItem(speedStorageKey) || 0)));
let levels = [];
let currentLevelId = 0;
let currentLevel = null;
let currentWallSet = new Set();
let editorLevel = null;
let editorWallSet = new Set();
let editorDrawMode = "add";
let editorPointerDown = false;
let snake;
let direction;
let nextDirection;
let foodItems;
let score;
let started;
let gameOver;
let levelTransitioning;
let colorWaveStart;
let portal;
let levelAdvanceTimeoutId = null;
let levelSplashTimeoutId = null;
let audioContext = null;
let soundtrackTimerId = null;
let soundtrackStarted = false;
let soundtrackStepIndex = 0;
let soundtrackNextNoteTime = 0;
let noiseBuffer = null;
let stepTimerId = null;

bestScoreElement.textContent = String(bestScore);
musicToggleButton.textContent = `Music: ${musicEnabled ? "On" : "Off"}`;
speedSlider.value = String(speedStep);

function getTickMs() {
  return baseTickMs - speedStep * 10;
}

function updateSpeedLabel() {
  if (speedStep === 0) {
    speedSettingValueElement.textContent = "Normal (0)";
    return;
  }

  const directionLabel = speedStep > 0 ? "Faster" : "Slower";
  const sign = speedStep > 0 ? "+" : "";
  speedSettingValueElement.textContent = `${directionLabel} (${sign}${speedStep})`;
}

updateSpeedLabel();

function tileKey(x, y) {
  return `${x},${y}`;
}

function parseTileKey(key) {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
}

function isProtectedSpawnTile(x, y) {
  return spawnSnake.some((segment) => segment.x === x && segment.y === y);
}

function sanitizeWalls(walls = []) {
  const unique = new Set();

  walls.forEach((wall) => {
    if (
      Number.isInteger(wall.x) &&
      Number.isInteger(wall.y) &&
      wall.x >= 0 &&
      wall.x < tileCount &&
      wall.y >= 0 &&
      wall.y < tileCount &&
      !isProtectedSpawnTile(wall.x, wall.y)
    ) {
      unique.add(tileKey(wall.x, wall.y));
    }
  });

  return [...unique].map(parseTileKey);
}

function normalizeLevel(level) {
  const backgroundColor =
    typeof level.backgroundColor === "string" && /^#[0-9a-fA-F]{6}$/.test(level.backgroundColor)
      ? level.backgroundColor
      : defaultBoardBackground;

  return {
    id: Math.max(0, Number(level.id) || 0),
    targetScore: Math.max(1, Number(level.targetScore) || 20),
    backgroundColor,
    walls: sanitizeWalls(level.walls),
  };
}

function sortLevels(left, right) {
  return left.id - right.id;
}

function loadLevels() {
  try {
    const parsed = JSON.parse(localStorage.getItem(levelsStorageKey) || "null");

    if (!Array.isArray(parsed) || parsed.length === 0) {
      return defaultLevels.map(normalizeLevel).sort(sortLevels);
    }

    const deduped = new Map();

    parsed.forEach((level) => {
      const normalized = normalizeLevel(level);
      deduped.set(normalized.id, normalized);
    });

    if (!deduped.has(0)) {
      deduped.set(0, normalizeLevel(defaultLevels[0]));
    }

    return [...deduped.values()].sort(sortLevels);
  } catch {
    return defaultLevels.map(normalizeLevel).sort(sortLevels);
  }
}

function saveLevels() {
  localStorage.setItem(levelsStorageKey, JSON.stringify(levels));
}

function getLevelById(levelId) {
  return levels.find((level) => level.id === levelId) || null;
}

function ensureLevel(levelId) {
  const existing = getLevelById(levelId);

  if (existing) {
    return existing;
  }

  const created = normalizeLevel({
    id: levelId,
    targetScore: 20,
    backgroundColor: defaultBoardBackground,
    walls: [],
  });
  levels.push(created);
  levels.sort(sortLevels);
  saveLevels();
  return created;
}

function upsertLevel(level) {
  const normalized = normalizeLevel(level);
  const index = levels.findIndex((item) => item.id === normalized.id);

  if (index === -1) {
    levels.push(normalized);
  } else {
    levels[index] = normalized;
  }

  levels.sort(sortLevels);
  saveLevels();
  return normalized;
}

function setCurrentLevel(levelId) {
  const level = ensureLevel(levelId);

  currentLevelId = level.id;
  currentLevel = normalizeLevel(level);
  currentWallSet = new Set(currentLevel.walls.map((wall) => tileKey(wall.x, wall.y)));
  localStorage.setItem(activeLevelStorageKey, String(currentLevelId));
  levelIndicatorElement.textContent = String(currentLevelId);
  targetScoreElement.textContent = String(currentLevel.targetScore);
}

function clearPendingLevelAdvance() {
  if (levelAdvanceTimeoutId !== null) {
    window.clearTimeout(levelAdvanceTimeoutId);
    levelAdvanceTimeoutId = null;
  }
}

function restartStepTimer() {
  if (stepTimerId !== null) {
    window.clearInterval(stepTimerId);
  }

  stepTimerId = window.setInterval(step, getTickMs());
}

function hideLevelSplash() {
  if (levelSplashTimeoutId !== null) {
    window.clearTimeout(levelSplashTimeoutId);
    levelSplashTimeoutId = null;
  }

  levelSplashElement.hidden = true;
}

function showLevelSplash(levelId) {
  hideLevelSplash();
  levelSplashTextElement.textContent = `Level ${levelId}`;
  levelSplashElement.hidden = false;

  const star = levelSplashElement.querySelector(".level-splash-star");
  star.style.animation = "none";
  star.offsetHeight;
  star.style.animation = "";

  levelSplashTimeoutId = window.setTimeout(() => {
    levelSplashElement.hidden = true;
    levelSplashTimeoutId = null;
  }, 1550);
}

function midiToFrequency(note) {
  return 440 * (2 ** ((note - 69) / 12));
}

function ensureAudioContext() {
  if (!audioContext) {
    audioContext = new window.AudioContext();
  }

  return audioContext;
}

function ensureNoiseBuffer() {
  const activeAudioContext = ensureAudioContext();

  if (noiseBuffer) {
    return noiseBuffer;
  }

  noiseBuffer = activeAudioContext.createBuffer(1, activeAudioContext.sampleRate * 0.2, activeAudioContext.sampleRate);
  const channel = noiseBuffer.getChannelData(0);

  for (let index = 0; index < channel.length; index += 1) {
    channel[index] = Math.random() * 2 - 1;
  }

  return noiseBuffer;
}

function playChipNote(note, startTime, duration, type, volume) {
  const activeAudioContext = ensureAudioContext();
  const oscillator = activeAudioContext.createOscillator();
  const gainNode = activeAudioContext.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(midiToFrequency(note), startTime);
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(volume, startTime + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  oscillator.connect(gainNode);
  gainNode.connect(activeAudioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.02);
}

function playNoiseHit(startTime, duration, volume, highpassFrequency) {
  const activeAudioContext = ensureAudioContext();
  const source = activeAudioContext.createBufferSource();
  const filter = activeAudioContext.createBiquadFilter();
  const gainNode = activeAudioContext.createGain();

  source.buffer = ensureNoiseBuffer();
  filter.type = "highpass";
  filter.frequency.setValueAtTime(highpassFrequency, startTime);
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(volume, startTime + 0.005);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  source.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(activeAudioContext.destination);
  source.start(startTime);
  source.stop(startTime + duration + 0.02);
}

function playKick(startTime) {
  const activeAudioContext = ensureAudioContext();
  const oscillator = activeAudioContext.createOscillator();
  const gainNode = activeAudioContext.createGain();

  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(150, startTime);
  oscillator.frequency.exponentialRampToValueAtTime(48, startTime + 0.12);
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(0.075, startTime + 0.003);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.14);

  oscillator.connect(gainNode);
  gainNode.connect(activeAudioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + 0.16);
}

function playCrunchSound(startTime = ensureAudioContext().currentTime) {
  playChipNote(84, startTime, 0.06, "square", 0.05);
  playChipNote(79, startTime + 0.035, 0.08, "sawtooth", 0.04);
  playChipNote(72, startTime + 0.075, 0.1, "triangle", 0.025);
  playNoiseHit(startTime, 0.09, 0.03, 1400);
}

function scheduleSoundtrack() {
  if (!audioContext || !musicEnabled) {
    return;
  }

  while (soundtrackNextNoteTime < audioContext.currentTime + soundtrackLookAhead) {
    const step = soundtrackSteps[soundtrackStepIndex];

    if (typeof step.bass === "number") {
      playChipNote(step.bass, soundtrackNextNoteTime, soundtrackStepDuration * 0.92, "triangle", 0.045);
    }

    if (typeof step.lead === "number") {
      playChipNote(step.lead, soundtrackNextNoteTime, soundtrackStepDuration * 0.72, "square", 0.032);
    }

    if (typeof step.harmony === "number") {
      playChipNote(step.harmony, soundtrackNextNoteTime, soundtrackStepDuration * 0.58, "square", 0.016);
    }

    if (typeof step.arp === "number") {
      playChipNote(step.arp, soundtrackNextNoteTime + soundtrackStepDuration * 0.48, soundtrackStepDuration * 0.2, "square", 0.014);
    }

    if (step.kick) {
      playKick(soundtrackNextNoteTime);
    }

    if (step.snare) {
      playNoiseHit(soundtrackNextNoteTime + soundtrackStepDuration * 0.02, soundtrackStepDuration * 0.14, 0.022, 1700);
    }

    if (step.hat) {
      playNoiseHit(soundtrackNextNoteTime + soundtrackStepDuration * 0.55, soundtrackStepDuration * 0.05, 0.009, 4800);
    }

    soundtrackNextNoteTime += soundtrackStepDuration;
    soundtrackStepIndex = (soundtrackStepIndex + 1) % soundtrackSteps.length;
  }
}

function startSoundtrack() {
  if (!musicEnabled || soundtrackStarted) {
    return;
  }

  const activeAudioContext = ensureAudioContext();
  soundtrackStarted = true;
  soundtrackStepIndex = 0;
  soundtrackNextNoteTime = activeAudioContext.currentTime + 0.03;
  scheduleSoundtrack();
  soundtrackTimerId = window.setInterval(scheduleSoundtrack, soundtrackSchedulerMs);
}

function stopSoundtrack() {
  if (soundtrackTimerId !== null) {
    window.clearInterval(soundtrackTimerId);
    soundtrackTimerId = null;
  }

  soundtrackStarted = false;
}

async function unlockAudio() {
  const activeAudioContext = ensureAudioContext();

  if (activeAudioContext.state === "suspended") {
    await activeAudioContext.resume();
  }

  if (musicEnabled) {
    startSoundtrack();
  }
}

async function toggleMusic() {
  musicEnabled = !musicEnabled;
  localStorage.setItem(musicEnabledStorageKey, musicEnabled ? "on" : "off");
  musicToggleButton.textContent = `Music: ${musicEnabled ? "On" : "Off"}`;

  if (!musicEnabled) {
    stopSoundtrack();
    return;
  }

  await unlockAudio();
}

function isWallTile(x, y, wallSet = currentWallSet) {
  return wallSet.has(tileKey(x, y));
}

function isOccupiedTile(tile, occupied = []) {
  const snakeOccupiesTile = snake.some((segment) => segment.x === tile.x && segment.y === tile.y);
  const foodOccupiesTile = occupied.some((item) => item.x === tile.x && item.y === tile.y);

  return snakeOccupiesTile || foodOccupiesTile || isWallTile(tile.x, tile.y);
}

function randomTile() {
  return {
    x: Math.floor(Math.random() * tileCount),
    y: Math.floor(Math.random() * tileCount),
  };
}

function randomInteriorTile() {
  return {
    x: Math.floor(Math.random() * (tileCount - 2)) + 1,
    y: Math.floor(Math.random() * (tileCount - 2)) + 1,
  };
}

function randomEntryRule() {
  return entryDirections[Math.floor(Math.random() * entryDirections.length)];
}

function hasAdjacentWall(tile) {
  return entryDirections.some((directionRule) =>
    isWallTile(tile.x + directionRule.vector.x, tile.y + directionRule.vector.y)
  );
}

function createFoodItem(order, occupied) {
  const restricted = Math.random() < restrictedFoodChance;
  let candidate = restricted ? randomInteriorTile() : randomTile();
  let attempts = 0;

  while (
    (isOccupiedTile(candidate, occupied) || (restricted && hasAdjacentWall(candidate))) &&
    attempts < tileCount * tileCount * 2
  ) {
    candidate = restricted ? randomInteriorTile() : randomTile();
    attempts += 1;
  }

  return {
    ...candidate,
    order,
    restricted,
    entryRule: restricted ? randomEntryRule() : null,
  };
}

function placeFoodBatch() {
  const batchSize = Math.floor(Math.random() * maxFoodBatchSize) + 1;
  const nextItems = [];

  for (let order = 1; order <= batchSize; order += 1) {
    nextItems.push(createFoodItem(order, nextItems));
  }

  foodItems = nextItems;
}

function getNextFood() {
  return foodItems[0] || null;
}

function getFoodStatusMessage() {
  const nextFood = getNextFood();

  if (!nextFood) {
    return "Keep going.";
  }

  const entryText = nextFood.restricted ? ` Enter from the ${nextFood.entryRule.side}.` : "";
  return `Level ${currentLevelId}: eat ${nextFood.order} next.${entryText}`;
}

function getStatusMessage() {
  const baseMessage = getFoodStatusMessage();

  if (!portal) {
    return baseMessage;
  }

  return `${baseMessage} Portal open on the ${portal.side} wall.`;
}

function getLevelIntroMessage() {
  return `Level ${currentLevelId}. Reach ${currentLevel.targetScore} points to continue. Press any direction key to start.`;
}

function updateEditorStatus(message) {
  editorStatusElement.textContent = message;
}

function hideGameOverOverlay() {
  gameOverOverlayElement.hidden = true;
}

function showGameOverOverlay() {
  gameOverScoreElement.textContent = `Score: ${score}`;
  gameOverOverlayElement.hidden = false;
}

function resetGame() {
  clearPendingLevelAdvance();
  hideGameOverOverlay();
  snake = spawnSnake.map((segment) => ({ ...segment }));
  direction = { x: 0, y: 0 };
  nextDirection = { x: 0, y: 0 };
  score = 0;
  started = false;
  gameOver = false;
  levelTransitioning = false;
  colorWaveStart = null;
  portal = null;
  scoreElement.textContent = "0";
  targetScoreElement.textContent = String(currentLevel.targetScore);
  levelIndicatorElement.textContent = String(currentLevelId);
  placeFoodBatch();
  statusElement.textContent = getLevelIntroMessage();
  drawGame();
}

function applyLevel(levelId) {
  setCurrentLevel(levelId);
  resetGame();
  showLevelSplash(levelId);
}

function drawCell(targetContext, x, y, color, inset = 2) {
  targetContext.fillStyle = color;
  targetContext.fillRect(
    x * gridSize + inset,
    y * gridSize + inset,
    gridSize - inset * 2,
    gridSize - inset * 2
  );
}

function drawBoardGrid(targetContext, targetCanvas, backgroundColor = defaultBoardBackground) {
  targetContext.fillStyle = backgroundColor;
  targetContext.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
  targetContext.strokeStyle = "rgba(168, 218, 220, 0.08)";
  targetContext.lineWidth = 1;
  targetContext.beginPath();

  for (let position = 0; position <= targetCanvas.width; position += gridSize) {
    targetContext.moveTo(position + 0.5, 0);
    targetContext.lineTo(position + 0.5, targetCanvas.height);
  }

  for (let position = 0; position <= targetCanvas.height; position += gridSize) {
    targetContext.moveTo(0, position + 0.5);
    targetContext.lineTo(targetCanvas.width, position + 0.5);
  }

  targetContext.stroke();
}

function drawWalls(targetContext, walls, fillColor = "#314c68") {
  walls.forEach((wall) => {
    drawCell(targetContext, wall.x, wall.y, fillColor, 1);
  });
}

function getHeadVector() {
  if (snake.length > 1) {
    const dx = snake[0].x - snake[1].x;
    const dy = snake[0].y - snake[1].y;

    if (dx !== 0 || dy !== 0) {
      return { x: dx, y: dy };
    }
  }

  if (nextDirection.x !== 0 || nextDirection.y !== 0) {
    return nextDirection;
  }

  return { x: 1, y: 0 };
}

function drawRoundedRect(x, y, width, height, radius, color) {
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.fill();
}

function toRgbString(rgb) {
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function mixColor(base, target, amount) {
  return base.map((channel, index) =>
    Math.round(channel + (target[index] - channel) * amount)
  );
}

function hslToRgb(hue, saturation, lightness) {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const huePrime = hue / 60;
  const second = chroma * (1 - Math.abs((huePrime % 2) - 1));
  let red = 0;
  let green = 0;
  let blue = 0;

  if (huePrime >= 0 && huePrime < 1) {
    red = chroma;
    green = second;
  } else if (huePrime < 2) {
    red = second;
    green = chroma;
  } else if (huePrime < 3) {
    green = chroma;
    blue = second;
  } else if (huePrime < 4) {
    green = second;
    blue = chroma;
  } else if (huePrime < 5) {
    red = second;
    blue = chroma;
  } else {
    red = chroma;
    blue = second;
  }

  const match = lightness - chroma / 2;
  return [red, green, blue].map((channel) => Math.round((channel + match) * 255));
}

function getWaveColors(segmentIndex, now) {
  if (colorWaveStart === null) {
    return {
      body: toRgbString(baseSnakeColors.body),
      head: toRgbString(baseSnakeColors.head),
      accent: "rgba(209, 255, 224, 0.18)",
    };
  }

  const elapsed = now - colorWaveStart;

  if (elapsed >= waveDurationMs) {
    colorWaveStart = null;
    return {
      body: toRgbString(baseSnakeColors.body),
      head: toRgbString(baseSnakeColors.head),
      accent: "rgba(209, 255, 224, 0.18)",
    };
  }

  const progress = elapsed / waveDurationMs;
  const envelope = Math.sin(progress * Math.PI);
  const phase = progress * Math.PI * waveCycles - segmentIndex * waveSegmentLag;
  const waveAmount = ((Math.sin(phase) + 1) / 2) * envelope;
  const hue = (progress * 360 + segmentIndex * 24) % 360;
  const rainbow = hslToRgb(hue, 0.95, 0.62);
  const body = mixColor(baseSnakeColors.body, rainbow, waveAmount);
  const head = mixColor(baseSnakeColors.head, rainbow, Math.min(1, waveAmount * 0.9 + envelope * 0.1));
  const accent = mixColor(baseSnakeColors.accent, [255, 255, 255], waveAmount * 0.55);

  return {
    body: toRgbString(body),
    head: toRgbString(head),
    accent: `rgba(${accent[0]}, ${accent[1]}, ${accent[2]}, 0.22)`,
  };
}

function drawSnakeHead(segment, colors) {
  const vector = getHeadVector();
  const angle = Math.atan2(vector.y, vector.x);
  const centerX = segment.x * gridSize + gridSize / 2;
  const centerY = segment.y * gridSize + gridSize / 2;
  const unit = gridSize / 20;

  context.save();
  context.translate(centerX, centerY);
  context.rotate(angle);

  drawRoundedRect(-8 * unit, -8 * unit, 16 * unit, 16 * unit, 6 * unit, colors.head);
  drawRoundedRect(1 * unit, -6 * unit, 8 * unit, 12 * unit, 5 * unit, colors.body);
  drawRoundedRect(-1 * unit, -4 * unit, 7 * unit, 8 * unit, 4 * unit, colors.accent);

  context.fillStyle = "#f8f9fa";
  context.beginPath();
  context.arc(3 * unit, -4 * unit, 2.2 * unit, 0, Math.PI * 2);
  context.arc(3 * unit, 4 * unit, 2.2 * unit, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#081c15";
  context.beginPath();
  context.arc(4.2 * unit, -4 * unit, 1 * unit, 0, Math.PI * 2);
  context.arc(4.2 * unit, 4 * unit, 1 * unit, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = "#ff758f";
  context.lineWidth = 1.5 * unit;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(8 * unit, 0);
  context.lineTo(12 * unit, 0);
  context.moveTo(12 * unit, 0);
  context.lineTo(15 * unit, -2 * unit);
  context.moveTo(12 * unit, 0);
  context.lineTo(15 * unit, 2 * unit);
  context.stroke();

  context.restore();
}

function drawFoodBarrier(side, x, y) {
  const padding = 1.5;
  const edgeInset = 2;

  context.strokeStyle = "#ffd60a";
  context.lineWidth = 4.5;
  context.lineCap = "round";
  context.beginPath();

  if (side === "top") {
    context.moveTo(x + padding, y + edgeInset);
    context.lineTo(x + gridSize - padding, y + edgeInset);
  } else if (side === "bottom") {
    context.moveTo(x + padding, y + gridSize - edgeInset);
    context.lineTo(x + gridSize - padding, y + gridSize - edgeInset);
  } else if (side === "left") {
    context.moveTo(x + edgeInset, y + padding);
    context.lineTo(x + edgeInset, y + gridSize - padding);
  } else if (side === "right") {
    context.moveTo(x + gridSize - edgeInset, y + padding);
    context.lineTo(x + gridSize - edgeInset, y + gridSize - padding);
  }

  context.stroke();
}

function drawFoodLabel(food) {
  context.fillStyle = "#ffd60a";
  context.font = `bold ${Math.floor(gridSize * 0.62)}px Trebuchet MS`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.strokeStyle = "rgba(11, 19, 43, 0.9)";
  context.lineWidth = 2;
  context.strokeText(
    String(food.order),
    food.x * gridSize + gridSize / 2,
    food.y * gridSize + gridSize / 2
  );
  context.fillText(String(food.order), food.x * gridSize + gridSize / 2, food.y * gridSize + gridSize / 2);
}

function drawRestrictedFood(food) {
  const tileX = food.x * gridSize;
  const tileY = food.y * gridSize;
  const blockedSides = entryDirections
    .filter((rule) => rule.side !== food.entryRule.side)
    .map((rule) => rule.side);

  drawCell(context, food.x, food.y, "#ff4d6d", 2);

  context.save();
  context.shadowColor = "rgba(255, 214, 10, 0.85)";
  context.shadowBlur = 14;
  blockedSides.forEach((side) => drawFoodBarrier(side, tileX, tileY));
  context.restore();

  context.save();
  context.translate(tileX + gridSize / 2, tileY + gridSize / 2);
  context.fillStyle = "#f7f7ff";
  context.beginPath();

  if (food.entryRule.side === "left") {
    context.moveTo(-8, 0);
    context.lineTo(-2, -4);
    context.lineTo(-2, 4);
  } else if (food.entryRule.side === "right") {
    context.moveTo(8, 0);
    context.lineTo(2, -4);
    context.lineTo(2, 4);
  } else if (food.entryRule.side === "top") {
    context.moveTo(0, -8);
    context.lineTo(-4, -2);
    context.lineTo(4, -2);
  } else if (food.entryRule.side === "bottom") {
    context.moveTo(0, 8);
    context.lineTo(-4, 2);
    context.lineTo(4, 2);
  }

  context.closePath();
  context.fill();
  context.restore();

  drawFoodLabel(food);
}

function randomPortal() {
  const candidates = [];

  for (let offset = 0; offset < tileCount; offset += 1) {
    candidates.push({ side: "left", offset, x: 0, y: offset, exitX: tileCount - 1, exitY: offset });
    candidates.push({ side: "right", offset, x: tileCount - 1, y: offset, exitX: 0, exitY: offset });
    candidates.push({ side: "top", offset, x: offset, y: 0, exitX: offset, exitY: tileCount - 1 });
    candidates.push({ side: "bottom", offset, x: offset, y: tileCount - 1, exitX: offset, exitY: 0 });
  }

  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
  }

  return candidates.find((candidate) => !isWallTile(candidate.exitX, candidate.exitY)) || null;
}

function drawPortal() {
  if (!portal) {
    return;
  }

  const margin = 3;
  const startX = portal.x * gridSize;
  const startY = portal.y * gridSize;

  context.save();
  context.strokeStyle = "#4cc9f0";
  context.lineWidth = 6;
  context.lineCap = "round";
  context.shadowColor = "rgba(76, 201, 240, 0.7)";
  context.shadowBlur = 12;
  context.beginPath();

  if (portal.side === "left") {
    context.moveTo(margin, startY + margin);
    context.lineTo(margin, startY + gridSize - margin);
  } else if (portal.side === "right") {
    context.moveTo(canvas.width - margin, startY + margin);
    context.lineTo(canvas.width - margin, startY + gridSize - margin);
  } else if (portal.side === "top") {
    context.moveTo(startX + margin, margin);
    context.lineTo(startX + gridSize - margin, margin);
  } else if (portal.side === "bottom") {
    context.moveTo(startX + margin, canvas.height - margin);
    context.lineTo(startX + gridSize - margin, canvas.height - margin);
  }

  context.stroke();
  context.restore();
}

function drawGame(now = performance.now()) {
  drawBoardGrid(context, canvas, currentLevel.backgroundColor);
  drawWalls(context, currentLevel.walls);

  foodItems.forEach((food) => {
    if (food.restricted) {
      drawRestrictedFood(food);
    } else {
      drawCell(context, food.x, food.y, "#ff4d6d", 2);
      drawFoodLabel(food);
    }
  });

  drawPortal();

  snake.forEach((segment, index) => {
    const colors = getWaveColors(index, now);

    if (index === 0) {
      drawSnakeHead(segment, colors);
      return;
    }

    drawCell(context, segment.x, segment.y, colors.body);
  });
}

function drawEditor() {
  drawBoardGrid(editorContext, editorCanvas, editorLevel.backgroundColor);
  drawWalls(editorContext, editorLevel.walls, "#496a87");

  spawnSnake.forEach((segment) => {
    drawCell(editorContext, segment.x, segment.y, "rgba(128, 237, 153, 0.75)", 3);
  });
}

function endGame(message = "Game over. Press Restart or any direction key to play again.") {
  clearPendingLevelAdvance();
  gameOver = true;
  started = false;
  levelTransitioning = false;
  statusElement.textContent = message;
  showGameOverOverlay();
}

function updateBestScore() {
  if (score <= bestScore) {
    return;
  }

  bestScore = score;
  localStorage.setItem(bestScoreStorageKey, String(bestScore));
  bestScoreElement.textContent = String(bestScore);
}

function maybeSpawnPortal() {
  if (portal || Math.random() >= portalSpawnChance) {
    return;
  }

  portal = randomPortal();

  if (portal) {
    statusElement.textContent = getStatusMessage();
  }
}

function getPortalExit(head) {
  if (!portal) {
    return null;
  }

  if (portal.side === "left" && head.x === -1 && head.y === portal.offset) {
    return { x: tileCount - 1, y: portal.offset };
  }

  if (portal.side === "right" && head.x === tileCount && head.y === portal.offset) {
    return { x: 0, y: portal.offset };
  }

  if (portal.side === "top" && head.y === -1 && head.x === portal.offset) {
    return { x: portal.offset, y: tileCount - 1 };
  }

  if (portal.side === "bottom" && head.y === tileCount && head.x === portal.offset) {
    return { x: portal.offset, y: 0 };
  }

  return null;
}

function triggerVictory() {
  clearPendingLevelAdvance();
  gameOver = true;
  started = false;
  levelTransitioning = true;
  portal = null;
  const nextLevelId = currentLevelId + 1;

  statusElement.textContent = `Victory! Loading level ${nextLevelId}...`;
  levelAdvanceTimeoutId = window.setTimeout(() => {
    ensureLevel(nextLevelId);
    applyLevel(nextLevelId);
  }, 1400);
}

function step() {
  if (gameOver || !started) {
    drawGame();
    return;
  }

  direction = nextDirection;

  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y,
  };
  const portalExit = getPortalExit(head);
  const resolvedHead = portalExit || head;
  const portalUsed = Boolean(portalExit);

  if (portalExit) {
    portal = null;
  }

  const collidedFood = foodItems.find((food) => food.x === resolvedHead.x && food.y === resolvedHead.y);
  const nextFood = getNextFood();
  const hitWall =
    resolvedHead.x < 0 ||
    resolvedHead.x >= tileCount ||
    resolvedHead.y < 0 ||
    resolvedHead.y >= tileCount ||
    isWallTile(resolvedHead.x, resolvedHead.y);

  if (hitWall) {
    endGame();
    drawGame();
    return;
  }

  snake.unshift(resolvedHead);

  if (collidedFood) {
    if (collidedFood.order !== nextFood.order) {
      endGame(
        `Wrong order. Eat ${nextFood.order} next. Press Restart or any direction key to play again.`
      );
    } else if (
      collidedFood.restricted &&
      (direction.x !== collidedFood.entryRule.vector.x || direction.y !== collidedFood.entryRule.vector.y)
    ) {
      endGame(
        `Blocked side. Enter ${collidedFood.order} from the ${collidedFood.entryRule.side}. Press Restart or any direction key to play again.`
      );
    } else {
      score += 1;
      playCrunchSound();
      colorWaveStart = performance.now();
      scoreElement.textContent = String(score);
      updateBestScore();
      foodItems = foodItems.filter((food) => food.order !== collidedFood.order);

      if (score >= currentLevel.targetScore) {
        triggerVictory();
        return;
      }

      if (foodItems.length === 0) {
        placeFoodBatch();
      }

      statusElement.textContent = getStatusMessage();
    }
  } else {
    snake.pop();
  }

  const hitSelf = snake
    .slice(1)
    .some((segment) => segment.x === resolvedHead.x && segment.y === resolvedHead.y);

  if (hitSelf) {
    endGame();
    return;
  }

  if (!portalUsed) {
    maybeSpawnPortal();
  }

  statusElement.textContent = getStatusMessage();
}

function setDirection(x, y) {
  if (levelTransitioning) {
    return;
  }

  if (gameOver) {
    resetGame();
  }

  const oppositeDirection = nextDirection.x === -x && nextDirection.y === -y;
  const stationary = nextDirection.x === 0 && nextDirection.y === 0;

  if (!stationary && oppositeDirection) {
    return;
  }

  nextDirection = { x, y };
  started = true;
  statusElement.textContent = getStatusMessage();
}

function setActiveTab(tabName) {
  const showEditor = tabName === "editor";
  const showSettings = tabName === "settings";
  const showPlay = !showEditor && !showSettings;

  playPanel.hidden = !showPlay;
  editorPanel.hidden = !showEditor;
  settingsPanel.hidden = !showSettings;
  playTabButton.classList.toggle("active", showPlay);
  editorTabButton.classList.toggle("active", showEditor);
  settingsTabButton.classList.toggle("active", showSettings);

  if (showEditor) {
    drawEditor();
  } else if (showPlay) {
    drawGame();
  }
}

function getTileFromPointerEvent(event, targetCanvas) {
  const rect = targetCanvas.getBoundingClientRect();
  const scaleX = targetCanvas.width / rect.width;
  const scaleY = targetCanvas.height / rect.height;
  const x = Math.floor(((event.clientX - rect.left) * scaleX) / gridSize);
  const y = Math.floor(((event.clientY - rect.top) * scaleY) / gridSize);

  if (x < 0 || x >= tileCount || y < 0 || y >= tileCount) {
    return null;
  }

  return { x, y };
}

function syncEditorLevelFromInputs() {
  editorLevel.id = Math.max(0, Number(levelNumberInput.value) || 0);
  editorLevel.targetScore = Math.max(1, Number(editorTargetScoreInput.value) || 20);
  editorLevel.backgroundColor = editorBackgroundColorInput.value || defaultBoardBackground;
}

function refreshEditorWallsFromSet() {
  editorLevel.walls = [...editorWallSet].map(parseTileKey);
}

function loadEditorLevel(levelId) {
  const savedLevel = getLevelById(levelId);

  editorLevel = normalizeLevel(
    savedLevel || {
      id: levelId,
      targetScore: 20,
      backgroundColor: defaultBoardBackground,
      walls: [],
    }
  );
  editorWallSet = new Set(editorLevel.walls.map((wall) => tileKey(wall.x, wall.y)));
  levelNumberInput.value = String(editorLevel.id);
  editorTargetScoreInput.value = String(editorLevel.targetScore);
  editorBackgroundColorInput.value = editorLevel.backgroundColor;
  updateEditorStatus(`Editing level ${editorLevel.id}. Drag to add or remove walls.`);
  drawEditor();
}

function paintEditorTile(tile) {
  if (isProtectedSpawnTile(tile.x, tile.y)) {
    updateEditorStatus("The snake spawn cells are reserved and cannot become walls.");
    return;
  }

  const key = tileKey(tile.x, tile.y);

  if (editorDrawMode === "add") {
    editorWallSet.add(key);
  } else {
    editorWallSet.delete(key);
  }

  refreshEditorWallsFromSet();
  drawEditor();
}

function handleEditorPointerDown(event) {
  const tile = getTileFromPointerEvent(event, editorCanvas);

  if (!tile) {
    return;
  }

  editorPointerDown = true;
  const key = tileKey(tile.x, tile.y);
  editorDrawMode = editorWallSet.has(key) ? "remove" : "add";
  paintEditorTile(tile);
}

function handleEditorPointerMove(event) {
  if (!editorPointerDown) {
    return;
  }

  const tile = getTileFromPointerEvent(event, editorCanvas);

  if (tile) {
    paintEditorTile(tile);
  }
}

function stopEditorPointer() {
  editorPointerDown = false;
}

function saveEditorLevel() {
  syncEditorLevelFromInputs();
  refreshEditorWallsFromSet();
  const savedLevel = upsertLevel(editorLevel);

  updateEditorStatus(`Saved level ${savedLevel.id} with target score ${savedLevel.targetScore}.`);

  if (savedLevel.id === currentLevelId) {
    applyLevel(savedLevel.id);
  }
}

document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();

  if (event.key === "Enter" && !gameOverOverlayElement.hidden) {
    event.preventDefault();
    void unlockAudio();
    resetGame();
    return;
  }

  if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
  }

  void unlockAudio();

  if (key === "arrowup" || key === "w") {
    setDirection(0, -1);
  } else if (key === "arrowdown" || key === "s") {
    setDirection(0, 1);
  } else if (key === "arrowleft" || key === "a") {
    setDirection(-1, 0);
  } else if (key === "arrowright" || key === "d") {
    setDirection(1, 0);
  }
});

restartButton.addEventListener("click", resetGame);
restartButton.addEventListener("click", () => {
  void unlockAudio();
});
restartLevelZeroButton.addEventListener("click", () => {
  void unlockAudio();
  applyLevel(0);
});
gameOverOkButton.addEventListener("click", () => {
  void unlockAudio();
  resetGame();
});
musicToggleButton.addEventListener("click", () => {
  void toggleMusic();
});
playTabButton.addEventListener("click", () => setActiveTab("play"));
editorTabButton.addEventListener("click", () => setActiveTab("editor"));
settingsTabButton.addEventListener("click", () => setActiveTab("settings"));

loadLevelButton.addEventListener("click", () => {
  void unlockAudio();
  const levelId = Math.max(0, Number(levelNumberInput.value) || 0);
  loadEditorLevel(levelId);
});

saveLevelButton.addEventListener("click", () => {
  void unlockAudio();
  saveEditorLevel();
});

newLevelButton.addEventListener("click", () => {
  void unlockAudio();
  const levelId = Math.max(0, Number(levelNumberInput.value) || 0);
  editorLevel = normalizeLevel({
    id: levelId,
    targetScore: Number(editorTargetScoreInput.value) || 20,
    backgroundColor: editorBackgroundColorInput.value || defaultBoardBackground,
    walls: [],
  });
  editorWallSet = new Set();
  updateEditorStatus(`Started a blank level ${editorLevel.id}. Drag to paint walls, then save.`);
  drawEditor();
});

clearWallsButton.addEventListener("click", () => {
  void unlockAudio();
  editorWallSet.clear();
  refreshEditorWallsFromSet();
  updateEditorStatus(`Cleared all walls for level ${editorLevel.id}.`);
  drawEditor();
});

speedSlider.addEventListener("input", () => {
  speedStep = Number(speedSlider.value);
  localStorage.setItem(speedStorageKey, String(speedStep));
  updateSpeedLabel();
  restartStepTimer();
});

editorBackgroundColorInput.addEventListener("input", () => {
  editorLevel.backgroundColor = editorBackgroundColorInput.value || defaultBoardBackground;
  drawEditor();
});

editorCanvas.addEventListener("pointerdown", handleEditorPointerDown);
editorCanvas.addEventListener("pointermove", handleEditorPointerMove);
editorCanvas.addEventListener("pointerup", stopEditorPointer);
editorCanvas.addEventListener("pointerleave", stopEditorPointer);
editorCanvas.addEventListener("pointercancel", stopEditorPointer);

function render() {
  drawGame();
  window.requestAnimationFrame(render);
}

levels = loadLevels();
const savedActiveLevel = Math.max(0, Number(localStorage.getItem(activeLevelStorageKey) || 0));
applyLevel(savedActiveLevel);
loadEditorLevel(savedActiveLevel);
setActiveTab("play");
restartStepTimer();
window.requestAnimationFrame(render);
