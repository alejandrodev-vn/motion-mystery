const modelDirectory = new URL('./pose/', import.meta.url);
const confidence = 0.52;
const between = (a, b) => (a + b) / 2;
const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));

function visible(point) {
  return point && point.visibility >= confidence && point.x > 0 && point.x < 1 && point.y > 0 && point.y < 1;
}

function bodyFrame(points) {
  const shoulders = [points?.[11], points?.[12]];
  const hips = [points?.[23], points?.[24]];
  if (!shoulders.every(visible)) return null;
  const x = between(shoulders[0].x, shoulders[1].x);
  const y = between(shoulders[0].y, shoulders[1].y);
  const width = Math.abs(shoulders[0].x - shoulders[1].x);
  if (width < 0.075 || width > 0.62) return null;
  const hipY = hips.every(visible) ? between(hips[0].y, hips[1].y) : null;
  return { x, y, width, torso: hipY === null ? null : hipY - y, wrists: [points[15], points[16]] };
}

export function createChopGesture() {
  let hand = null;
  let raisedSince = null;
  let highestDepth = null;
  let previousY = null;
  let lastSeen = -Infinity;
  let armed = false;
  let cooldownUntil = 0;

  function reset() {
    hand = raisedSince = highestDepth = previousY = null;
    lastSeen = -Infinity;
    armed = false;
  }

  function update(points, now, aspect = 4 / 3) {
    const body = bodyFrame(points);
    if (now - lastSeen > 200) reset();
    if (!body) return hand === null ? { state: 'frame', amount: 0 } : null;

    const inReach = point => visible(point) && Math.abs(point.x - body.x) < body.width * 1.15;
    const wrists = body.wrists.map(point => inReach(point) ? point : null);
    const [first, second] = wrists;
    if (hand !== null && !wrists[hand]) return null;
    if (!first && !second) return { state: 'hand', amount: 0 };

    // Convert shoulder width to vertical image units so the gesture works with a cropped torso.
    const scale = clamp(body.width * aspect * 0.9, 0.14, 0.50);
    const highestHand = !second || (first && first.y <= second.y) ? 0 : 1;
    const depth = (wrists[hand ?? highestHand].y - body.y) / scale;
    lastSeen = now;

    if (!armed && (now < cooldownUntil || depth > -0.20)) {
      reset();
      return { state: 'raise', amount: 0 };
    }

    highestDepth = Math.min(highestDepth ?? depth, depth);
    if (!armed) {
      hand ??= highestHand;
      raisedSince ??= now;
      armed = now - raisedSince >= 75;
      if (!armed) return { state: 'raise', amount: 0 };
    }

    const filtered = previousY === null ? depth : previousY * 0.34 + depth * 0.66;
    previousY = filtered;
    const impactDepth = Math.max(0.32, highestDepth + 0.60);

    if (filtered >= impactDepth) {
      reset();
      cooldownUntil = now + 330;
      return { state: 'strike', amount: 1 };
    }
    const amount = clamp((filtered + 0.20) / (impactDepth + 0.20), 0, 0.94);
    return { state: 'lower', amount };
  }

  return { update, reset };
}

export function createSweepTracker() {
  let hand = null;
  let filtered = null;
  let lastSeen = -Infinity;

  function reset() {
    hand = filtered = null;
    lastSeen = -Infinity;
  }

  function update(points, now) {
    const body = bodyFrame(points);
    if (!body) {
      reset();
      return { state: 'frame' };
    }
    // A horizontal sweep uses shoulder width, so it scales with the player's distance.
    const wristInBand = point => visible(point) && point.y > body.y - 0.22
      && point.y < body.y + (body.torso > 0.12 ? body.torso * 0.85 : 0.30);
    if (hand !== null && !wristInBand(body.wrists[hand])) {
      if (now - lastSeen < 180) return null;
      reset();
    }
    if (hand === null) {
      const [left, right] = body.wrists;
      if (!wristInBand(left) && !wristInBand(right)) return { state: 'hand' };
      hand = !wristInBand(right) || (wristInBand(left) && left.y < right.y) ? 0 : 1;
    }
    // The preview is mirrored, so physical left is also left in the game.
    const position = (body.x - body.wrists[hand].x) / body.width;
    filtered = filtered === null ? position : filtered * 0.36 + position * 0.64;
    lastSeen = now;
    return { state: 'track', position: clamp(filtered / 1.22 + 0.5) };
  }

  return { update, reset };
}

const links = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24]];

function drawPose(canvas, points) {
  const ctx = canvas.getContext('2d');
  const {width, height} = canvas;
  ctx.clearRect(0, 0, width, height);
  if (!points) return;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, width / 150);
  ctx.strokeStyle = '#a8f2ab';
  ctx.beginPath();
  for (const [from, to] of links) {
    const a = points[from], b = points[to];
    if (!visible(a) || !visible(b)) continue;
    ctx.moveTo(a.x * width, a.y * height);
    ctx.lineTo(b.x * width, b.y * height);
  }
  ctx.stroke();
  ctx.fillStyle = '#f6ffd7';
  for (const point of [points[15], points[16]]) {
    if (!visible(point)) continue;
    ctx.beginPath();
    ctx.arc(point.x * width, point.y * height, width / 70, 0, 2 * Math.PI);
    ctx.fill();
  }
}

const cameraErrors = {
  NotAllowedError: 'Camera chưa được cấp quyền. Anh có thể mở quyền trong trình duyệt rồi thử lại.',
  NotFoundError: 'Thiết bị này chưa có camera khả dụng.',
  NotReadableError: 'Camera đang bận. Hãy đóng ứng dụng dùng camera rồi thử lại.',
};

export function mountCamera(root, { onPose, onStop, onEnable, framingHint = 'Đứng lùi để thấy vai, hông và tay.' }) {
  const toggle = root.querySelector('[data-camera-toggle]');
  const panel = root.querySelector('[data-camera-panel]');
  const preview = root.querySelector('[data-camera-preview]');
  const video = preview.querySelector('video');
  const overlay = preview.querySelector('canvas');
  const message = root.querySelector('[data-camera-message]');
  const label = toggle.querySelector('span');
  let stream = null;
  let detector = null;
  let run = 0;
  let frame = 0;
  let active = false;

  function show(state, copy) {
    panel.hidden = state === 'off';
    panel.dataset.state = state;
    preview.hidden = state !== 'tracking';
    toggle.setAttribute('aria-pressed', String(active));
    label.textContent = active ? 'Tắt camera' : 'Bật camera';
    if (message.textContent !== copy) message.textContent = copy;
  }

  function stop(error = '') {
    run++;
    active = false;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.pause();
    video.srcObject = null;
    detector?.close();
    detector = null;
    drawPose(overlay, null);
    show(error ? 'error' : 'off', error);
    onStop?.();
  }

  async function start() {
    const id = ++run;
    active = true;
    show('loading', 'Đang chờ quyền camera…');
    onEnable?.();
    let requested;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        stop('Trình duyệt này chưa hỗ trợ camera. Hãy thử mở trò chơi trong Chrome, Safari hoặc Edge.');
        return;
      }
      requested = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } },
      });
    } catch (error) {
      if (id === run) stop(cameraErrors[error.name] || 'Chưa mở được camera. Anh vẫn có thể chơi bằng nút.');
      return;
    }
    if (id !== run) {
      requested.getTracks().forEach(track => track.stop());
      return;
    }

    stream = requested;
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        if (id === run) stop('Camera đã ngắt. Bật lại để tiếp tục.');
      }, { once: true });
    }
    show('loading', 'Đang tải nhận diện chuyển động…');
    try {
      video.srcObject = stream;
      await video.play();
      if (id !== run) return;
      const { FilesetResolver, PoseLandmarker } = await import('./pose/vision_bundle.mjs');
      if (id !== run) return;
      const fileset = await FilesetResolver.forVisionTasks(new URL('wasm', modelDirectory).href);
      if (id !== run) return;
      const options = {
        baseOptions: { modelAssetPath: new URL('pose_landmarker_lite.task', modelDirectory).href },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      const loaded = await PoseLandmarker.createFromOptions(fileset, options);
      if (id !== run) {
        loaded.close();
        return;
      }
      detector = loaded;
    } catch {
      if (id === run) stop('Không tải được nhận diện. Anh có thể thử bật camera lại hoặc dùng nút chơi.');
      return;
    }

    overlay.width = video.videoWidth || 480;
    overlay.height = video.videoHeight || 360;
    preview.style.aspectRatio = overlay.width + ' / ' + overlay.height;
    show('tracking', framingHint);
    const aspect = overlay.width / overlay.height;
    let lastFrame = -Infinity;
    let videoTime = -1;
    function tick(now) {
      if (id !== run) return;
      if (video.readyState >= 2 && videoTime !== video.currentTime && now - lastFrame >= 48) {
        videoTime = video.currentTime;
        lastFrame = now;
        let points;
        try {
          points = detector.detectForVideo(video, now).landmarks[0];
        } catch {
          stop('Camera đã dừng nhận diện. Bật lại để tiếp tục.');
          return;
        }
        drawPose(overlay, points);
        const copy = onPose(points, now, aspect);
        if (copy && message.textContent !== copy) message.textContent = copy;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  toggle.addEventListener('click', () => active ? stop() : start());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && active) stop();
  });
  window.addEventListener('pagehide', () => { if (active) stop(); });

  return { stop: () => stop() };
}
