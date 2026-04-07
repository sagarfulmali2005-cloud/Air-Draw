// Air Draw — Full Featured App

// ── Grab Elements ──────────────────────────────────────────
const video          = document.getElementById("webcam");
const canvas         = document.getElementById("draw-canvas");
const ctx            = canvas.getContext("2d");
const particleCanvas = document.getElementById("particle-canvas");
const pCtx           = particleCanvas.getContext("2d");
const colorPicker    = document.getElementById("colorPicker");
const brushSlider    = document.getElementById("brushSize");
const brushValue     = document.getElementById("brushValue");
const brushStyle     = document.getElementById("brushStyle");
const clearBtn       = document.getElementById("clearBtn");
const eraserBtn      = document.getElementById("eraserBtn");
const undoBtn        = document.getElementById("undoBtn");
const rainbowBtn     = document.getElementById("rainbowBtn");
const bgToggleBtn    = document.getElementById("bgToggleBtn");
const status         = document.getElementById("status");

// Canvas sizes
canvas.width = particleCanvas.width  = 640;
canvas.height = particleCanvas.height = 480;

// ── App State ──────────────────────────────────────────────
let lastX     = null;
let lastY     = null;
let smoothX   = null;
let smoothY   = null;

let isEraser  = false;
let isRainbow = false;
let isLightBg = false;
let rainbowHue = 0;       // 0–360, cycles for rainbow mode

// ── Undo History ───────────────────────────────────────────
const MAX_HISTORY = 20;
let history = [];

function saveHistory() {
  // Take a snapshot of the current canvas pixels
  const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
  history.push(snapshot);
  if (history.length > MAX_HISTORY) history.shift(); // drop oldest
}

function undo() {
  if (history.length === 0) return;
  const snapshot = history.pop();
  ctx.putImageData(snapshot, 0, 0); // restore canvas to that snapshot
  lastX = lastY = null;
}

// ── Particles ──────────────────────────────────────────────
let particles = [];

function spawnParticles(x, y, color) {
  for (let i = 0; i < 6; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 4,    // random horizontal speed
      vy: (Math.random() - 0.5) * 4 - 1, // random upward speed
      life: 60,                           // frames to live
      maxLife: 60,
      size: Math.random() * 4 + 1,
      color
    });
  }
}

// Particle animation loop (runs independently via requestAnimationFrame)
function animateParticles() {
  // Clear particle canvas each frame
  pCtx.clearRect(0, 0, particleCanvas.width, particleCanvas.height);

  particles = particles.filter(p => p.life > 0); // remove dead particles

  for (const p of particles) {
    p.x  += p.vx;
    p.y  += p.vy;
    p.vy += 0.08;       // gravity pulls particles down
    p.life -= 2;         // age the particle

    const alpha = p.life / p.maxLife;  // fade out as life decreases
    const radius = p.size * alpha;     // shrink as it fades

    pCtx.beginPath();
    pCtx.arc(p.x, p.y, Math.max(0, radius), 0, Math.PI * 2);
    pCtx.fillStyle = p.color;
    pCtx.globalAlpha = alpha;
    pCtx.fill();
  }

  pCtx.globalAlpha = 1; // reset
  requestAnimationFrame(animateParticles); // keep looping
}
animateParticles(); // kick off the particle loop

// ── Lerp & Gesture ─────────────────────────────────────────
const SMOOTHING = 0.7;

function lerp(a, b, t) { return a + (b - a) * t; }

function isIndexFingerUp(landmarks) {
  return landmarks[8].y < landmarks[6].y;
}

// ── Get dash pattern based on selected style ───────────────
function getDashPattern(size) {
  if (brushStyle.value === "dotted") return [2, size * 2.5];
  if (brushStyle.value === "dashed") return [size * 3, size * 2];
  return []; // solid
}

// ── UI Events ──────────────────────────────────────────────
brushSlider.addEventListener("input", () => {
  brushValue.textContent = brushSlider.value;
});

clearBtn.addEventListener("click", () => {
  saveHistory(); // allow undoing a clear
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  lastX = lastY = smoothX = smoothY = null;
});

undoBtn.addEventListener("click", undo);

eraserBtn.addEventListener("click", () => {
  isEraser = !isEraser;
  eraserBtn.classList.toggle("active", isEraser);
  eraserBtn.textContent = isEraser ? "✏️ Draw" : "🧹 Eraser";
  // Turn off rainbow if switching to eraser
  if (isEraser && isRainbow) {
    isRainbow = false;
    rainbowBtn.classList.remove("active");
    rainbowBtn.textContent = "🌈 Rainbow";
  }
});

rainbowBtn.addEventListener("click", () => {
  isRainbow = !isRainbow;
  rainbowBtn.classList.toggle("active", isRainbow);
  rainbowBtn.textContent = isRainbow ? "🎨 Color" : "🌈 Rainbow";
  // Turn off eraser if switching to rainbow draw
  if (isRainbow && isEraser) {
    isEraser = false;
    eraserBtn.classList.remove("active");
    eraserBtn.textContent = "🧹 Eraser";
  }
});

bgToggleBtn.addEventListener("click", () => {
  isLightBg = !isLightBg;
  document.body.classList.toggle("light-mode", isLightBg);
  canvas.classList.toggle("light-bg", isLightBg);
  bgToggleBtn.textContent = isLightBg ? "🌑 Dark Mode" : "🌗 Light Mode";
});

// ── MediaPipe Hands ────────────────────────────────────────
const hands = new Hands({
  locateFile: (file) =>
    `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
  maxNumHands: 1,
  modelComplexity: 1,
  minDetectionConfidence: 0.7,
  minTrackingConfidence: 0.7
});

// ── Main Frame Loop ────────────────────────────────────────
hands.onResults((results) => {

  if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
    const landmarks = results.multiHandLandmarks[0];
    const fingerUp  = isIndexFingerUp(landmarks);

    const rawX = landmarks[8].x * canvas.width;
    const rawY = landmarks[8].y * canvas.height;

    if (smoothX === null) { smoothX = rawX; smoothY = rawY; }
    smoothX = lerp(smoothX, rawX, SMOOTHING);
    smoothY = lerp(smoothY, rawY, SMOOTHING);

    if (fingerUp) {

      // Save canvas state at the START of each new stroke (for undo)
      if (lastX === null) saveHistory();

      if (isEraser) {
        // 🧹 ERASE
        status.textContent = "🧹 Erasing...";
        status.className = "erasing";

        if (lastX !== null) {
          ctx.globalCompositeOperation = "destination-out";
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(lastX, lastY);
          ctx.lineTo(smoothX, smoothY);
          ctx.strokeStyle = "rgba(0,0,0,1)";
          ctx.lineWidth   = parseInt(brushSlider.value) + 10;
          ctx.lineCap     = "round";
          ctx.lineJoin    = "round";
          ctx.stroke();
          ctx.globalCompositeOperation = "source-over";
        }

      } else {
        // ✏️ DRAW (with glow + rainbow + dash)
        const modeText = isRainbow ? "🌈 Rainbow drawing..." : "✏️ Drawing...";
        status.textContent = modeText;
        status.className   = isRainbow ? "rainbow" : "drawing";

        // Pick color: rainbow cycles hue, otherwise use color picker
        const color = isRainbow
          ? `hsl(${rainbowHue}, 100%, 60%)`
          : colorPicker.value;

        if (isRainbow) rainbowHue = (rainbowHue + 3) % 360;

        const brushSize = parseInt(brushSlider.value);
        const dash      = getDashPattern(brushSize);

        if (lastX !== null && lastY !== null) {
          ctx.globalCompositeOperation = "source-over";

          // Pass 1: Outer glow
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(lastX, lastY);
          ctx.lineTo(smoothX, smoothY);
          ctx.strokeStyle = color;
          ctx.lineWidth   = brushSize + 10;
          ctx.lineCap     = "round";
          ctx.lineJoin    = "round";
          ctx.shadowColor = color;
          ctx.shadowBlur  = 30;
          ctx.globalAlpha = 0.3;
          ctx.stroke();

          // Pass 2: Sharp inner center
          ctx.beginPath();
          ctx.moveTo(lastX, lastY);
          ctx.lineTo(smoothX, smoothY);
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth   = Math.max(1, brushSize - 2);
          ctx.shadowColor = color;
          ctx.shadowBlur  = 15;
          ctx.globalAlpha = 1.0;
          ctx.stroke();

          // Reset
          ctx.shadowBlur  = 0;
          ctx.shadowColor = "transparent";
          ctx.globalAlpha = 1.0;
          ctx.setLineDash([]);
        }

        // 🌟 Spawn particles at finger tip
        spawnParticles(smoothX, smoothY, color);
      }

      lastX = smoothX;
      lastY = smoothY;

    } else {
      // Finger down — pause
      status.textContent = "✊ Finger down — not drawing";
      status.className = "";
      lastX = null;
      lastY = null;
    }

  } else {
    status.textContent = "☝️ Raise index finger to draw";
    status.className = "";
    lastX = lastY = smoothX = smoothY = null;
  }
});

// ── Start Camera ───────────────────────────────────────────
const camera = new Camera(video, {
  onFrame: async () => { await hands.send({ image: video }); },
  width: 640,
  height: 480
});

camera.start();
console.log("✅ Air Draw is fully loaded — all features active!");
