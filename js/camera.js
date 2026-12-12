// Camera Dart Detection with 4-Point Homography & Frame Differencing
window.DartsCamera = (function () {
  let stream = null;
  let animId = null;
  let isDemo = false;
  let calibPoints = [];
  let isCalibrating = false;
  let homography = null;
  let bgImageData = null;
  let onDartDetectedCb = null;
  let demoDarts = [];

  const TARGET_NORM = [
    [0, -1], // Top (20 Double outer)
    [1, 0],  // Right (6 Double outer)
    [0, 1],  // Bottom (3 Double outer)
    [-1, 0]  // Left (11 Double outer)
  ];

  // Solve 8x8 linear system for 3x3 homography
  function computeHomography(srcPts, dstPts) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = srcPts[i];
      const [u, v] = dstPts[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
      b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
      b.push(v);
    }

    // Gaussian elimination
    const n = 8;
    for (let i = 0; i < n; i++) {
      let maxRow = i;
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > Math.abs(A[maxRow][i])) maxRow = k;
      }
      [A[i], A[maxRow]] = [A[maxRow], A[i]];
      [b[i], b[maxRow]] = [b[maxRow], b[i]];

      const pivot = A[i][i] || 1e-12;
      for (let k = i + 1; k < n; k++) {
        const factor = A[k][i] / pivot;
        for (let j = i; j < n; j++) A[k][j] -= factor * A[i][j];
        b[k] -= factor * b[i];
      }
    }

    const h = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < n; j++) sum -= A[i][j] * h[j];
      h[i] = sum / (A[i][i] || 1e-12);
    }
    return [...h, 1];
  }

  function applyHomography(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [
      (H[0] * x + H[1] * y + H[2]) / w,
      (H[3] * x + H[4] * y + H[5]) / w
    ];
  }

  function drawDemoScene(ctx, w, h) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.38;

    // Draw simplified dartboard
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = '#020617';
    ctx.fill();

    const order = window.DartsEngine.BOARD_ORDER;
    order.forEach((_, idx) => {
      const a0 = ((idx * 18 - 9 - 90) * Math.PI) / 180;
      const a1 = ((idx * 18 + 9 - 90) * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = idx % 2 === 0 ? '#1e293b' : '#e2e8f0';
      ctx.fill();
    });

    // Bull
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.094, 0, Math.PI * 2);
    ctx.fillStyle = '#16a34a';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.037, 0, Math.PI * 2);
    ctx.fillStyle = '#dc2626';
    ctx.fill();

    // Draw simulated darts
    demoDarts.forEach((d) => {
      ctx.beginPath();
      ctx.arc(d.x, d.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function drawOverlay(ctx) {
    calibPoints.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 7, 0, Math.PI * 2);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(String(idx + 1), pt[0] + 10, pt[1] + 4);
    });
  }

  function renderLoop(video, canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (isDemo) {
      drawDemoScene(ctx, canvas.width, canvas.height);
    } else if (video.readyState >= 2) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    drawOverlay(ctx);
    animId = requestAnimationFrame(() => renderLoop(video, canvas));
  }

  async function startCamera(video, canvas, onStatus) {
    stopCamera();
    isDemo = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      video.srcObject = stream;
      await video.play();
      renderLoop(video, canvas);
      onStatus(true, 'Kamera aktiv');
    } catch (err) {
      onStatus(false, 'Kamera-Zugriff fehlgeschlagen: ' + err.message);
    }
  }

  function startDemo(video, canvas, onStatus) {
    stopCamera();
    isDemo = true;
    demoDarts = [];
    renderLoop(video, canvas);
    onStatus(true, 'Demo-Kamera aktiv');
  }

  function stopCamera() {
    if (animId) cancelAnimationFrame(animId);
    animId = null;
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    isDemo = false;
  }

  function startCalibration() {
    calibPoints = [];
    isCalibrating = true;
    homography = null;
  }

  function handleCanvasClick(x, y) {
    if (!isCalibrating) return { done: false, count: calibPoints.length };
    calibPoints.push([x, y]);
    if (calibPoints.length === 4) {
      isCalibrating = false;
      homography = computeHomography(calibPoints, TARGET_NORM);
      return { done: true, count: 4 };
    }
    return { done: false, count: calibPoints.length };
  }

  function captureBackground(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    bgImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return true;
  }

  function throwDemoDart(canvas) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const R = Math.min(canvas.width, canvas.height) * 0.36;
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.random() * R;
    demoDarts = [{ x: cx + Math.cos(angle) * rad, y: cy + Math.sin(angle) * rad }];
  }

  function detectDart(canvas, sensitivity = 35, minArea = 45) {
    if (!bgImageData || !homography) {
      return { error: 'Bitte zuerst kalibrieren und leere Scheibe merken.' };
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const curr = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const w = canvas.width;
    const h = canvas.height;
    const bg = bgImageData.data;
    const fg = curr.data;

    let sumX = 0;
    let sumY = 0;
    let count = 0;

    // Sample every 2nd pixel for speed
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const idx = (y * w + x) * 4;
        const diff =
          (Math.abs(fg[idx] - bg[idx]) +
            Math.abs(fg[idx + 1] - bg[idx + 1]) +
            Math.abs(fg[idx + 2] - bg[idx + 2])) /
          3;
        if (diff > sensitivity) {
          sumX += x;
          sumY += y;
          count++;
        }
      }
    }

    if (count * 4 < minArea) {
      return { error: 'Kein neuer Dart erkannt.' };
    }

    const cx = sumX / count;
    const cy = sumY / count;
    const [nx, ny] = applyHomography(homography, cx, cy);
    const hit = window.DartsEngine.coordsToHit(nx, ny);
    if (onDartDetectedCb) onDartDetectedCb(hit);
    return { hit, cx, cy, nx, ny };
  }

  function setOnDartDetected(cb) {
    onDartDetectedCb = cb;
  }

  return {
    startCamera,
    startDemo,
    stopCamera,
    startCalibration,
    handleCanvasClick,
    captureBackground,
    throwDemoDart,
    detectDart,
    setOnDartDetected,
    isCalibrated: () => Boolean(homography),
    isDemoMode: () => isDemo
  };
})();
