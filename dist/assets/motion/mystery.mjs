import { createSweepTracker, mountCamera } from '../movement-camera.mjs';

const scenes = [
  { name: 'Lau bảng', image: 'board.webp', kind: 'board' },
  { name: 'Lau kính', image: 'glass.webp', kind: 'glass' },
  { name: 'Quét lá', image: 'leaves.webp', kind: 'leaves' },
];
const warmup = 2;
const passes = 4;
const sweepsPerScene = warmup + passes;
const foreground = { left: 110, right: 610, top: 90, bottom: 342 };
const clamp = n => Math.max(0, Math.min(1, n));
const photoUrl = scene => new URL(scene.image, import.meta.url).href;

const stage = document.querySelector('.mystery-stage');
const photo = stage.querySelector('.mystery-photo');
const surface = stage.querySelector('.mystery-surface');
const brush = surface.getContext('2d');
const title = stage.querySelector('.mystery-title');
const round = stage.querySelector('.mystery-round');
const direction = stage.querySelector('.mystery-direction');
const control = stage.querySelector('.mystery-control');
const targets = [...stage.querySelectorAll('[data-side]')];
const progress = stage.querySelector('progress');
const progressText = stage.querySelector('.mystery-progress span');
const finished = stage.querySelector('.mystery-next');
const replay = stage.querySelector('#mystery-replay');
const announce = stage.querySelector('.motion-sr');
const tracker = createSweepTracker();
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let queue = [];
let index = 0;
let target = -1;
let sweeps = 0;
let anchor = false;
let locked = false;
let position = 0.5;
let specks = [];
let manualAnimation = 0;
let manualUntil = 0;
let switchTimer = 0;
let lastFirst;

const imageCache = scenes.map(scene => {
  const image = new Image();
  image.src = photoUrl(scene);
  return image;
});

function shuffledScenes() {
  const order = [...scenes];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order[0] === lastFirst) order.push(order.shift());
  lastFirst = order[0];
  return order;
}

function setPosition(value) {
  position = value;
  control.style.setProperty('--hand', value * 100 + '%');
}

function drawBoard({ left, right, top, bottom }) {
  brush.save();
  brush.fillStyle = '#e0e3cc';
  brush.strokeStyle = '#e0e3cc';
  brush.lineCap = 'round';
  const lines = [
    ['f(x) = ax² + bx + c', 171, 136, 24],
    ['Δ = b² − 4ac', 198, 186, 21],
    ['x₁ + x₂ = −b/a', 177, 240, 18],
    ['x₁ · x₂ = c/a', 191, 282, 19],
  ];
  brush.globalAlpha = .68;
  for (const [label, x, y, size] of lines) {
    brush.font = 'italic ' + size + 'px Georgia, serif';
    brush.fillText(label, x, y);
  }
  brush.lineWidth = 1.8;
  brush.beginPath();
  brush.moveTo(414, 242);
  brush.lineTo(560, 242);
  brush.moveTo(481, 280);
  brush.lineTo(481, 122);
  brush.moveTo(424, 156);
  brush.quadraticCurveTo(475, 314, 542, 153);
  brush.moveTo(183, 292);
  brush.quadraticCurveTo(246, 297, 304, 287);
  brush.stroke();
  for (const dot of specks) {
    brush.globalAlpha = dot.opacity * .28;
    brush.fillRect(left + dot.x * (right - left), top + dot.y * (bottom - top), dot.size * .52, 1);
  }
  brush.restore();
}

function drawGlass({ left, right, top, bottom }) {
  brush.save();
  const haze = brush.createRadialGradient(367, 205, 38, 360, 215, 285);
  haze.addColorStop(0, '#e3f3ed9c');
  haze.addColorStop(.70, '#cfe6dc75');
  haze.addColorStop(1, '#d3e7df00');
  brush.fillStyle = haze;
  brush.fillRect(left, top, right - left, bottom - top);
  for (const dot of specks) {
    brush.globalAlpha = .2 + dot.opacity * .34;
    brush.fillStyle = '#d6f0e8';
    brush.strokeStyle = '#34554455';
    brush.beginPath();
    brush.ellipse(left + dot.x * (right - left), top + dot.y * (bottom - top),
      dot.size * .4, dot.size * .75, dot.angle, 0, Math.PI * 2);
    brush.fill();
    brush.stroke();
  }
  brush.restore();
}

const leafColors = ['#bd733b', '#a3582f', '#c18f49', '#d8a660', '#816834'];

function drawLeaves(completed, current, fraction, side, area) {
  const { left, right, top, bottom } = area;
  for (const dot of specks) {
    const pass = Math.min(passes - 1, Math.floor(dot.y * passes));
    if (pass < completed) continue;
    const distance = side === 1 ? dot.x : 1 - dot.x;
    const shifted = pass === current && fraction > distance ? fraction - distance : 0;
    if (shifted > .22) continue;
    const x = left + dot.x * (right - left) + side * shifted * 170;
    const y = top + dot.y * (bottom - top) - shifted * 34;
    brush.save();
    brush.translate(x, y);
    brush.rotate(dot.angle + shifted * side * 2);
    brush.globalAlpha = .66 + dot.opacity * .34 - shifted * 2;
    brush.fillStyle = '#31221380';
    brush.beginPath();
    brush.ellipse(1, 2.8, dot.size, dot.size * .43, 0, 0, Math.PI * 2);
    brush.fill();
    brush.fillStyle = leafColors[dot.color];
    brush.beginPath();
    brush.moveTo(-dot.size, 0);
    brush.quadraticCurveTo(-dot.size * .18, -dot.size * .8, dot.size, -.4);
    brush.quadraticCurveTo(dot.size * .1, dot.size * .72, -dot.size, 0);
    brush.fill();
    brush.strokeStyle = '#f2c78380';
    brush.lineWidth = .7;
    brush.beginPath();
    brush.moveTo(-dot.size, 0);
    brush.lineTo(dot.size, -.4);
    brush.stroke();
    brush.restore();
  }
}

function paint(completed, fraction, side) {
  brush.clearRect(0, 0, surface.width, surface.height);
  if (completed >= passes) return;
  const scene = queue[index];
  // Keep the leaves on the ground and the chalk and condensation at eye level.
  const area = scene.kind === 'leaves' ? { ...foreground, top: 183, bottom: 430 } : foreground;
  const { left, right, top, bottom } = area;
  if (scene.kind === 'leaves') {
    drawLeaves(completed, completed, fraction, side, area);
    return;
  }
  if (scene.kind === 'board') drawBoard(area);
  else drawGlass(area);

  const band = (bottom - top) / passes;
  brush.save();
  brush.globalCompositeOperation = 'destination-out';
  const clearedY = top + completed * band;
  if (completed > 0) brush.fillRect(left - 3, top - 3, right - left + 6, clearedY - top + 3);
  if (fraction > 0) {
    const width = (right - left + 6) * fraction;
    const x = side === 1 ? left - 3 : right + 3 - width;
    brush.fillRect(x, clearedY, width, band + (completed < passes - 1 ? 1 : 3));
  }
  brush.restore();
}

function paintSweep() {
  if (stage.dataset.view !== 'open') return;
  const fraction = target === 1 ? (position - .14) / .72 : (.86 - position) / .72;
  paint(sweeps - warmup, clamp(fraction), target);
}

function updateProgress() {
  progress.value = sweeps;
  progressText.textContent = sweeps + ' / ' + sweepsPerScene + ' nhịp';
}

function updateTarget() {
  direction.textContent = target === -1 ? 'Đưa tay sang trái' : 'Đưa tay sang phải';
  for (const button of targets) button.dataset.target = String(Number(button.dataset.side) === target);
}

function beginScene() {
  sweeps = 0;
  locked = false;
  stage.dataset.view = 'hidden';
  round.textContent = 'Cảnh ' + (index + 1) + ' / ' + scenes.length;
  title.textContent = 'Cảnh bí mật';
  control.hidden = false;
  finished.hidden = true;
  brush.clearRect(0, 0, surface.width, surface.height);
  updateProgress();
  updateTarget();
}

function revealScene() {
  const scene = queue[index];
  photo.src = imageCache[scenes.indexOf(scene)].src;
  specks = Array.from({ length: 114 }, () => ({
    x: Math.random(), y: Math.random(), opacity: Math.random(),
    size: 1.5 + Math.random() * 7, angle: Math.random() * Math.PI * 2,
    color: Math.floor(Math.random() * leafColors.length),
  }));
  stage.dataset.view = 'open';
  title.textContent = scene.name;
  announce.textContent = scene.name + '. Tiếp tục đưa tay qua lại.';
}

function finishScene() {
  locked = true;
  direction.textContent = 'Xong cảnh này';
  for (const button of targets) button.dataset.target = 'false';
  announce.textContent = 'Xong cảnh ' + (index + 1) + '.';
  switchTimer = window.setTimeout(() => {
    if (index < queue.length - 1) {
      index++;
      beginScene();
      announce.textContent = 'Cảnh ' + (index + 1) + '. Động tác vẫn giữ nguyên.';
      return;
    }
    stage.dataset.view = 'complete';
    const shouldFocusReplay = control.contains(document.activeElement);
    control.hidden = true;
    finished.hidden = false;
    camera.stop();
    announce.textContent = 'Đã mở cả ' + queue.length + ' cảnh.';
    if (shouldFocusReplay) replay.focus();
  }, 1550);
}

function arrive(side) {
  if (locked || side !== target) return;
  if (anchor) sweeps++;
  anchor = true;
  target = -target;
  updateProgress();
  if (sweeps === warmup) revealScene();
  paintSweep();
  if (sweeps === sweepsPerScene) finishScene();
  else updateTarget();
}

function manualSweep(side) {
  if (locked || side !== target || manualAnimation) return;
  const from = position;
  const end = side === 1 ? 1 : 0;
  const duration = prefersReducedMotion.matches ? 0 : 260;
  const start = performance.now();
  manualUntil = start + duration + 300;
  function animate(now) {
    const step = duration ? clamp((now - start) / duration) : 1;
    setPosition(from + (end - from) * Math.sin(step * Math.PI / 2));
    paintSweep();
    if (step < 1) manualAnimation = requestAnimationFrame(animate);
    else {
      manualAnimation = 0;
      arrive(side);
    }
  }
  manualAnimation = requestAnimationFrame(animate);
}

function restart() {
  clearTimeout(switchTimer);
  cancelAnimationFrame(manualAnimation);
  manualAnimation = 0;
  manualUntil = 0;
  tracker.reset();
  queue = shuffledScenes();
  index = 0;
  anchor = false;
  target = -1;
  setPosition(0.5);
  beginScene();
}

for (const button of targets) button.addEventListener('click', () => manualSweep(Number(button.dataset.side)));
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || locked) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  manualSweep(event.key === 'ArrowLeft' ? -1 : 1);
});
replay.addEventListener('click', () => {
  restart();
  targets[0].focus();
});

const camera = mountCamera(document.querySelector('.camera-control'), {
  onEnable: tracker.reset,
  onStop: tracker.reset,
  onPose(points, now) {
    const hand = tracker.update(points, now);
    if (!hand) return;
    if (hand.state === 'frame') return 'Đứng lùi để thấy hai vai và cánh tay.';
    if (hand.state === 'hand') return 'Đưa một tay ngang ngực, rồi đưa qua lại theo hướng sáng.';
    if (!locked && now >= manualUntil) {
      setPosition(hand.position);
      paintSweep();
      if (hand.position <= .14) arrive(-1);
      if (hand.position >= .86) arrive(1);
    }
    return 'Đưa một tay qua lại theo hướng sáng.';
  },
});

restart();
