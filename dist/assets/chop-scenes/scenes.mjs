const asset = name => new URL(name, import.meta.url).href;

function loadImage(name) {
  const image = new Image();
  image.src = asset(name);
  return image;
}

export function loadChopScenes() {
  return [
    {
      kind: 'ice',
      name: 'Tách băng bên suối',
      phases: ['Mặt băng còn nguyên', 'Lưỡi rìu in dấu trên băng', 'Vết rạn lan xuống mặt trước', 'Các vết rạn đã nối liền', 'Khối băng sắp tách làm hai'],
      finish: 'Khối băng đã vỡ',
      levels: [0, 1, 2, 3, 4],
      size: 1.02,
      height: .74,
      tilt: 0,
      background: loadImage('creek.webp'),
      sprite: loadImage('ice.webp'),
    },
    {
      kind: 'kindling',
      name: 'Bổ củi mồi trong chòi',
      phases: ['Củi mồi còn nguyên', 'Thớ gỗ nhẹ đã có vết', 'Hai nửa bắt đầu tách'],
      finish: 'Củi mồi đã tách',
      levels: [0, 1, 2],
      size: .67,
      height: .78,
      tilt: .039,
      flip: true,
      roll: [1.29, 1.05],
      background: loadImage('shelter.webp'),
    },
  ];
}

// Points share the same normalized coordinates in each view. The first one
// is the axe's contact point. The main path becomes the edge of both pieces.
const breakLine = [
  [.5, .262], [.477, .338], [.515, .462], [.479, .547],
  [.519, .666], [.492, .753], [.522, .83], [.505, 1],
];
const branches = [
  [[.515, .462], [.572, .422], [.633, .447], [.705, .366]],
  [[.479, .547], [.425, .493], [.39, .515], [.294, .448]],
  [[.519, .666], [.585, .7], [.663, .652], [.735, .705]],
  [[.492, .753], [.44, .777], [.385, .752], [.315, .823], [.247, .813]],
];

function crack(ctx, points, w, h, width) {
  ctx.beginPath();
  for (const [i, [x,y]] of points.entries()) {
    const px = (x - .5) * w;
    const py = (y - 1) * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#254451d1';
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.strokeStyle = '#e8fcfbd8';
  ctx.lineWidth = width * .31;
  ctx.stroke();
}

function iceImage(ctx, log, level) {
  ctx.drawImage(log.round.sprite, -log.w / 2, -log.h, log.w, log.h);
  if (!level) return;
  crack(ctx, breakLine.slice(0, [0, 2, 5, 7, 8][level]), log.w, log.h, 2.8 + level * .9);
  for (const path of branches.slice(0, Math.max(0, level - 1))) crack(ctx, path, log.w, log.h, 3.2);
}

export function drawIce(ctx, log, level, angle) {
  ctx.save();
  ctx.translate(log.x, log.y);
  ctx.rotate(angle);
  iceImage(ctx, log, level);
  ctx.restore();
}

export function drawIcePieces(ctx, log, time, force, shadow) {
  const t = Math.min(1, Math.max(0, time / 690));
  const open = 1 - (1 - t) ** 3;
  for (const side of [-1, 1]) {
    const x = log.x + side * (open * (122 + 45 * force));
    const y = log.y + open * 38 - Math.sin(Math.PI * t) * 24 * force;
    shadow(x + side * log.w * .24, y, log.w * .37, 24, .45);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(side * open * (side === 1 ? .83 : .64));
    ctx.beginPath();
    ctx.moveTo(side * log.w, -log.h * 2);
    ctx.lineTo(0, -log.h * 2);
    for (const [u, v] of breakLine) ctx.lineTo((u - .5) * log.w, (v - 1) * log.h);
    ctx.lineTo(0, log.h);
    ctx.lineTo(side * log.w, log.h);
    ctx.closePath();
    ctx.clip();
    iceImage(ctx, log, 4);
    ctx.restore();
  }
}
