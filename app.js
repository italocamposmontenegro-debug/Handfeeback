// ===== Utilidades =====
const $ = (sel) => document.querySelector(sel);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const dist = (x1,y1,x2,y2) => Math.hypot(x2 - x1, y2 - y1);

// ===== DOM =====
const videoEl = "#inputVideo";
const canvasSel = "#gameCanvas";
const startBtnSel = "#startBtn";
const resetBtnSel = "#resetBtn";
const exportBtnSel = "#exportBtn";
const timeSel = "#time";
const scoreSel = "#score";
const accuracySel = "#accuracy";
const attemptsSel = "#attempts";
const difficultySel = "#difficulty";

const canvas = $(canvasSel);
const ctx = canvas.getContext("2d");
const video = $(videoEl);
const startBtn = $(startBtnSel);
const resetBtn = $(resetBtnSel);
const exportBtn = $(exportBtnSel);
const timeEl = $(timeSel);
const scoreEl = $(scoreSel);
const accuracyEl = $(accuracySel);
const attemptsEl = $(attemptsSel);
const difficultyEl = $(difficultySel);

// ===== Estado del juego =====
let W = 0, H = 0;
let running = false;
let t0 = null;
let frameId = null;

const state = {
  object: { x: 0, y: 0, r: 18 },    // objeto controlado por la mano
  goal:   { x: 0, y: 0, r: 26 },    // objetivo
  pathStart: { x: 0, y: 0 },        // inicio de trayectoria ideal
  pathEnd:   { x: 0, y: 0 },        // fin de trayectoria ideal
  score: 0,
  attempts: 0,
  // buffer de métricas por frame:
  log: [],
  // configuración dependiente de dificultad:
  snap: 0.22,        // suavizado (menos = más responsivo)
  goalTol: 28,       // tolerancia de colisión
  obstacleCount: 0,  // número de obstáculos
  obstacles: []
};

// ===== Resize canvas =====
function resize() {
  const rect = canvas.getBoundingClientRect();
  W = canvas.width  = Math.floor(rect.width  * devicePixelRatio);
  H = canvas.height = Math.floor((rect.height) * devicePixelRatio);
  ctx.setTransform(1,0,0,1,0,0);
  ctx.scale(devicePixelRatio, devicePixelRatio);
}
window.addEventListener("resize", resize);
resize();

// ===== Configurar dificultad =====
function applyDifficulty(level) {
  if (level === "easy") {
    state.snap = 0.35;
    state.goalTol = 34;
    state.obstacleCount = 0;
  } else if (level === "medium") {
    state.snap = 0.22;
    state.goalTol = 28;
    state.obstacleCount = 2;
  } else { // hard
    state.snap = 0.14;
    state.goalTol = 22;
    state.obstacleCount = 4;
  }
  // Obstáculos aleatorios (círculos)
  state.obstacles = Array.from({ length: state.obstacleCount }, () => ({
    x: 60 + Math.random() * (canvas.clientWidth - 120),
    y: 80 + Math.random() * (canvas.clientHeight - 160),
    r: 18 + Math.random() * 22
  }));
}

// ===== Inicializar posiciones =====
function resetPositions() {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  state.pathStart = { x: Math.round(cw * 0.15), y: Math.round(ch * 0.75) };
  state.pathEnd   = { x: Math.round(cw * 0.85), y: Math.round(ch * 0.25) };
  state.object.x  = state.pathStart.x;
  state.object.y  = state.pathStart.y;
  state.goal.x    = state.pathEnd.x;
  state.goal.y    = state.pathEnd.y;
}

// ===== Métricas =====
function resetMetrics() {
  state.log = [];
  state.score = 0;
  state.attempts = 0;
  t0 = null;
  updateHUD();
}

function updateHUD() {
  const t = t0 ? ((performance.now() - t0)/1000).toFixed(1) : "0.0";
  timeEl.textContent = `${t} s`;
  scoreEl.textContent = state.score.toString();
  attemptsEl.textContent = state.attempts.toString();

  // precisión promedio (distancia a la línea ideal)
  if (state.log.length > 0) {
    const avgErr = state.log.reduce((a,f)=>a+(f.path_error||0),0)/state.log.length;
    accuracyEl.textContent = `${(Math.max(0, 100 - avgErr)).toFixed(0)}%`;
  } else {
    accuracyEl.textContent = "—";
  }
}

// ===== Línea ideal (para precisión) =====
function pointLineDistance(px, py, x1, y1, x2, y2) {
  const A = px - x1;
  const B = py - y1;
  const C = x2 - x1;
  const D = y2 - y1;
  const dot = A*C + B*D;
  const len = C*C + D*D || 1;
  const t = clamp(dot / len, 0, 1);
  const lx = x1 + t*C;
  const ly = y1 + t*D;
  return dist(px, py, lx, ly); // distancia mínima a la línea segmentada
}

// ===== Dibujar =====
function drawScene(handPt=null) {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  ctx.clearRect(0,0,cw,ch);

  // trayectoria ideal
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#34495e";
  ctx.beginPath();
  ctx.moveTo(state.pathStart.x, state.pathStart.y);
  ctx.lineTo(state.pathEnd.x, state.pathEnd.y);
  ctx.stroke();

  // obstáculos
  for (const o of state.obstacles) {
    ctx.fillStyle = "#2b1f1f";
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r, 0, Math.PI*2);
    ctx.fill();
  }

  // objetivo
  ctx.fillStyle = "#2ecc71";
  ctx.beginPath();
  ctx.arc(state.goal.x, state.goal.y, 26, 0, Math.PI*2);
  ctx.fill();

  // objeto
  ctx.fillStyle = "#f2c14e";
  ctx.beginPath();
  ctx.arc(state.object.x, state.object.y, state.object.r, 0, Math.PI*2);
  ctx.fill();

  // cursor mano (debug)
  if (handPt) {
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.beginPath();
    ctx.arc(handPt.x, handPt.y, 12, 0, Math.PI*2);
    ctx.stroke();
  }
}

// ===== Lógica de juego por frame =====
function updateGame(handPt) {
  const cw = canvas.clientWidth, ch = canvas.clientHeight;

  // Suavizado: mover objeto hacia handPt
  if (handPt) {
    state.object.x += (handPt.x - state.object.x) * state.snap;
    state.object.y += (handPt.y - state.object.y) * state.snap;
  }

  // Colisión con obstáculos: penaliza
  let collided = false;
  for (const o of state.obstacles) {
    if (dist(state.object.x, state.object.y, o.x, o.y) < (state.object.r + o.r)) {
      collided = true;
      // empuja suavemente el objeto hacia el inicio
      state.object.x += (state.pathStart.x - state.object.x) * 0.15;
      state.object.y += (state.pathStart.y - state.object.y) * 0.15;
    }
  }

  // ¿llegó al objetivo?
  const reached = dist(state.object.x, state.object.y, state.goal.x, state.goal.y) < state.goalTol;

  // Precisión: distancia a línea ideal (0 = perfecto)
  const err = pointLineDistance(
    state.object.x, state.object.y,
    state.pathStart.x, state.pathStart.y,
    state.pathEnd.x, state.pathEnd.y
  );

  // Log por frame (para análisis clínico)
  state.log.push({
    t_ms: t0 ? Math.round(performance.now() - t0) : 0,
    obj_x: Math.round(state.object.x),
    obj_y: Math.round(state.object.y),
    path_error: Math.round(err),       // px
    collided,
    reached
  });

  // Reglas de puntaje simples
  if (reached) {
    state.score += 100 - Math.min(90, Math.round(err));
    state.attempts += 1;
    // Nuevo objetivo invertido (ida y vuelta)
    const tmp = { ...state.pathStart };
    state.pathStart = { ...state.pathEnd };
    state.pathEnd   = tmp;
    state.goal.x = state.pathEnd.x;
    state.goal.y = state.pathEnd.y;
  }

  updateHUD();
  drawScene(handPt);
}

// ===== Bucle principal =====
let lastHandPt = null;
function loop() {
  frameId = requestAnimationFrame(loop);
  updateGame(lastHandPt);
}

// ===== MediaPipe Hands =====
let camera = null;
let hands = null;

async function initHands() {
  hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
  });
  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.6,
    minTrackingConfidence: 0.6
  });
  hands.onResults(onResults);

  // Cámara
  camera = new Camera($(videoEl), {
    onFrame: async () => {
      await hands.send({ image: $(videoEl) });
    },
    width: 640,
    height: 480
  });
  await camera.start();
}

function onResults(results) {
  // Tomamos el dedo índice (landmark 8) si existe
  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const lm = results.multiHandLandmarks[0];
    const tip = lm[8]; // índice
    // Convertimos a coordenadas del canvas (en px del elemento, no del buffer)
    const cw = canvas.clientWidth, ch = canvas.clientHeight;
    lastHandPt = {
      x: Math.round(tip.x * cw),
      y: Math.round(tip.y * ch)
    };
  } else {
    lastHandPt = null;
  }
}

// ===== Controles =====
$(startBtnSel).addEventListener("click", async () => {
  if (running) return;
  applyDifficulty($(difficultySel).value);
  resetPositions();
  resetMetrics();
  if (!hands) await initHands();
  t0 = performance.now();
  running = true;
  loop();
});

$(resetBtnSel).addEventListener("click", () => {
  if (!running) return;
  state.attempts += 1; // cuenta como intento abortado
  resetPositions();
  updateHUD();
});

$(exportBtnSel).addEventListener("click", () => {
  if (!state.log.length) return;

  // JSON
  const jsonBlob = new Blob([JSON.stringify({
    meta: {
      created_at: new Date().toISOString(),
      difficulty: $(difficultySel).value,
      screen: { w: canvas.clientWidth, h: canvas.clientHeight }
    },
    summary: {
      duration_s: t0 ? ((performance.now() - t0)/1000).toFixed(2) : "0",
      score: state.score,
      attempts: state.attempts
    },
    frames: state.log
  }, null, 2)], { type: "application/json" });

  downloadBlob(jsonBlob, `hand-feedback-session-${Date.now()}.json`);

  // CSV mínimo (para Excel/R)
  const csv = [
    "t_ms,obj_x,obj_y,path_error,collided,reached",
    ...state.log.map(f => [f.t_ms, f.obj_x, f.obj_y, f.path_error, f.collided, f.reached].join(","))
  ].join("\n");
  const csvBlob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  downloadBlob(csvBlob, `hand-feedback-session-${Date.now()}.csv`);
});

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// Inicia con la dificultad seleccionada
applyDifficulty($(difficultySel).value);
resetPositions();
drawScene();
updateHUD();
