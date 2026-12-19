(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const canvas = byId('h2-space');
  const context = canvas.getContext('2d');
  const playButton = byId('h2-play');
  const status = byId('h2-status');
  const loadButton = byId('h2-load');
  const coordinateInputs = ['x', 'y', 'z'].map(axis => byId(`h2-${axis}`));
  const dragMode = byId('h2-drag-mode');
  const view = byId('h2-view');
  const threshold = byId('h2-density');
  const slice = byId('h2-slice');
  const BOND_LENGTH = 1.4;

  const presets = { left: [-0.95, 0, 0], center: [0, 0, 0], right: [0.95, 0, 0], above: [0, 1, 0] };
  const presetButtons = document.querySelectorAll('[data-position]');
  let previewRequest = 0;
  let electron = presets.above.slice();
  let yaw = 0.5;
  let pitch = 0.3;
  let zoom = 1;
  let playing = true;
  let lastFrame = 0;
  let visible = false;
  let points = [];
  let grid = null;
  let mesh = [];
  const shades = Array.from({ length: 256 }, (_, i) => {
    const light = i / 255;
    return `rgba(${Math.round(100 + 145 * light)},${Math.round(50 + 100 * light)},${Math.round(25 + 45 * light)},.30)`;
  });
  let queued = false;
  let worker;
  let ready = false;
  let busy = false;
  let drag = null;
  let frameId;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const motionEnabled = () => playing &&
    !document.documentElement.classList.contains('motion-off');

  function size() {
    const bounds = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio, 1.5);
    const width = Math.round(bounds.width * scale);
    const height = Math.round(bounds.height * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.setTransform(scale, 0, 0, scale, 0, 0);
    return [bounds.width, bounds.height];
  }

  function project(x, y, z, width, height, out = {}) {
    const horizontal = x * Math.cos(yaw) + z * Math.sin(yaw);
    const rotatedZ = -x * Math.sin(yaw) + z * Math.cos(yaw);
    const vertical = y * Math.cos(pitch) - rotatedZ * Math.sin(pitch);
    const depth = y * Math.sin(pitch) + rotatedZ * Math.cos(pitch);
    const scale = Math.min(width, height) * 0.25 * zoom * 7 / (7 + depth);
    out.x = width / 2 + horizontal * scale;
    out.y = height / 2 - vertical * scale;
    out.z = depth;
    out.s = scale;
    return out;
  }

  function sphere(point, radius, color) {
    const gradient = context.createRadialGradient(
      point.x - radius * 0.3, point.y - radius * 0.4, radius * 0.05,
      point.x, point.y, radius
    );
    gradient.addColorStop(0, '#fff4d2');
    gradient.addColorStop(0.35, color);
    gradient.addColorStop(1, '#472b18');
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function drawFloor(width, height) {
    context.strokeStyle = '#899b7b18';
    context.lineWidth = 1;
    for (let line = -4; line <= 4; line++) {
      for (let axis = 0; axis < 2; axis++) {
        const start = project(axis ? line : -4, -1.5, axis ? -4 : line, width, height);
        const end = project(axis ? line : 4, -1.5, axis ? 4 : line, width, height);
        context.beginPath();
        context.moveTo(start.x, start.y);
        context.lineTo(end.x, end.y);
        context.stroke();
      }
    }
  }

  function prepareFace(triangle) {
    const [a, b, c] = triangle;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length; ny /= length; nz /= length;
    return { triangle, normal: [nx, ny, nz], projected: [{}, {}, {}], depth: 0 };
  }

  function drawSurface(width, height) {
    // Rotate the light once per frame instead of rotating every face normal.
    const [lx, ly, lz] = cameraToWorld(.35, .45, .82);
    for (const face of mesh) {
      const { triangle, projected } = face;
      let depth = 0;
      for (let j = 0; j < 3; j++) {
        const v = triangle[j];
        depth += project(v.x, v.y, v.z, width, height, projected[j]).z;
      }
      face.depth = depth;
    }
    mesh.sort((a, b) => b.depth - a.depth);

    for (const { projected: points, normal } of mesh) {
      const light = .25 + .75 * Math.abs(lx * normal[0] + ly * normal[1] + lz * normal[2]);
      context.fillStyle = shades[Math.min(255, Math.round(light * 255))];
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      context.lineTo(points[1].x, points[1].y);
      context.lineTo(points[2].x, points[2].y);
      context.closePath();
      context.fill();
    }
  }

  function drawSlice(width, height) {
    const n = grid.n;
    const z = +slice.value;
    const sliceIndex = (z + 3) / 6 * (n - 1);
    const lower = Math.floor(sliceIndex);
    const blend = sliceIndex - lower;
    const peak = Math.max(...grid.values);
    const cells = [];

    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const index = (lower * n + y) * n + x;
        const value = grid.values[index] * (1 - blend) + grid.values[index + n * n] * blend;
        const intensity = Math.sqrt(Math.max(0, value / peak));
        const left = -3 + 6 * x / (n - 1);
        const bottom = -3 + 6 * y / (n - 1);
        const step = 6 / (n - 1);
        const corners = [[left, bottom], [left + step, bottom],
          [left + step, bottom + step], [left, bottom + step]];
        cells.push({ points: corners.map(([px, py]) => project(px, py, z, width, height)), intensity });
      }
    }
    cells.sort((a, b) => b.points[0].z - a.points[0].z);
    for (const { points, intensity } of cells) {
      context.fillStyle = `rgba(${Math.round(30 + 210 * intensity)},${Math.round(45 + 100 * intensity)},${Math.round(38 + 35 * intensity)},.88)`;
      context.beginPath();
      points.forEach((point, index) => index
        ? context.lineTo(point.x, point.y)
        : context.moveTo(point.x, point.y));
      context.closePath();
      context.fill();
    }
  }

  function drawCloud(width, height) {
    context.globalCompositeOperation = 'screen';
    context.fillStyle = 'rgba(240,135,53,.095)';
    const point = {};
    for (const v of points) {
      project(v.x, v.y, v.z, width, height, point);
      context.beginPath();
      context.arc(point.x, point.y, Math.max(0.6, point.s * 0.025), 0, 7);
      context.fill();
    }
    context.globalCompositeOperation = 'source-over';
  }

  let viewport;
  function resizeViewer() {
    viewport = size();
    draw();
  }
  function draw() {
    const [width, height] = viewport || (viewport = size());
    context.clearRect(0, 0, width, height);
    drawFloor(width, height);

    const leftNucleus = project(-BOND_LENGTH / 2, 0, 0, width, height);
    const rightNucleus = project(BOND_LENGTH / 2, 0, 0, width, height);
    context.strokeStyle = '#bba984';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(leftNucleus.x, leftNucleus.y);
    context.lineTo(rightNucleus.x, rightNucleus.y);
    context.stroke();

    if (grid && view.value === 'surface') drawSurface(width, height);
    else if (grid && view.value === 'slice') drawSlice(width, height);
    else drawCloud(width, height);

    [leftNucleus, rightNucleus].sort((a, b) => b.z - a.z)
      .forEach(point => sphere(point, Math.max(8, point.s * 0.115), '#e6a663'));
    const projectedElectron = project(...electron, width, height);
    const glow = context.createRadialGradient(projectedElectron.x, projectedElectron.y, 0,
      projectedElectron.x, projectedElectron.y, 19);
    glow.addColorStop(0, '#dcfbff');
    glow.addColorStop(0.23, '#6bddff');
    glow.addColorStop(0.4, '#47bfea55');
    glow.addColorStop(1, '#47bfea00');
    context.fillStyle = glow;
    context.fillRect(projectedElectron.x - 19, projectedElectron.y - 19, 38, 38);
    context.strokeStyle = '#8dd7e6';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(projectedElectron.x, projectedElectron.y, 8, 0, 7);
    context.stroke();
    context.font = '14px monospace';
    context.textAlign = 'center';
    context.fillStyle = '#dce4ce';
    context.fillText(`R = ${BOND_LENGTH.toFixed(3)} a₀`, width / 2, height - 24);
  }

  function loop(timestamp) {
    if (timestamp - lastFrame >= 32) {
      const delta = Math.min(0.05, (timestamp - lastFrame) / 1000);
      lastFrame = timestamp;
      yaw += delta * 0.12;
      draw();
    }
    frameId = requestAnimationFrame(loop);
  }

  function updatePlayButton() {
    cancelAnimationFrame(frameId);
    playButton.disabled = document.documentElement.classList.contains('motion-off');
    playButton.textContent = (motionEnabled() ? 'Pause ' : 'Play ') + 'rotation';
    if (visible && !document.hidden && motionEnabled() && !drag) {
      frameId = requestAnimationFrame(loop);
    }
  }

  function syncCoordinates() {
    presetButtons.forEach(button => {
      const match = presets[button.dataset.position].every((v, i) => v === electron[i]);
      button.setAttribute('aria-pressed', String(match));
    });
    coordinateInputs.forEach((input, index) => {
      input.value = electron[index];
      byId(`h2-${['x', 'y', 'z'][index]}-value`).textContent = electron[index].toFixed(2) + ' a₀';
    });
  }

  function cameraToWorld(x, y, z) {
    const rotatedZ = -y * Math.sin(pitch) + z * Math.cos(pitch);
    return [
      x * Math.cos(yaw) - rotatedZ * Math.sin(yaw),
      y * Math.cos(pitch) + z * Math.sin(pitch),
      x * Math.sin(yaw) + rotatedZ * Math.cos(yaw),
    ];
  }

  canvas.addEventListener('pointerdown', event => {
    const bounds = canvas.getBoundingClientRect();
    const point = project(...electron, bounds.width, bounds.height);
    if (drag) return;
    playing = false;
    drag = {
      x: event.clientX,
      y: event.clientY,
      electron: ready && Math.hypot(event.clientX - bounds.left - point.x,
        event.clientY - bounds.top - point.y) < 25,
      origin: electron.slice(),
      scale: point.s,
      depth: event.shiftKey || dragMode.value === 'depth',
    };
    updatePlayButton();
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    if (drag.electron) {
      const dx = (event.clientX - drag.x) / drag.scale;
      const dy = -(event.clientY - drag.y) / drag.scale;
      const change = drag.depth ? cameraToWorld(0, 0, -dy) : cameraToWorld(dx, dy, 0);
      electron = drag.origin.map((value, index) => clamp(value + change[index], -3, 3));
      syncCoordinates();
      run();
      draw();
      return;
    }
    yaw += (event.clientX - drag.x) * 0.008;
    pitch = clamp(pitch + (event.clientY - drag.y) * 0.008, -1.5, 1.5);
    drag.x = event.clientX;
    drag.y = event.clientY;
    draw();
  });

  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name =>
    canvas.addEventListener(name, () => {
      drag = null;
      updatePlayButton();
    }));
  canvas.addEventListener('wheel', event => {
    if (document.activeElement !== canvas || event.ctrlKey) return;
    event.preventDefault();
    zoom = clamp(zoom * Math.exp(-event.deltaY * 0.001), 0.6, 2);
    draw();
  }, { passive: false });
  canvas.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-'].includes(event.key)) return;
    event.preventDefault();
    playing = false;
    updatePlayButton();
    if (event.key === 'ArrowLeft') yaw -= 0.1;
    if (event.key === 'ArrowRight') yaw += 0.1;
    if (event.key === 'ArrowUp') pitch -= 0.1;
    if (event.key === 'ArrowDown') pitch += 0.1;
    if (event.key === '+') zoom = Math.min(2, zoom + 0.1);
    if (event.key === '-') zoom = Math.max(0.6, zoom - 0.1);
    draw();
  });

  function run() {
    if (!ready) return;
    if (busy) { queued = true; return; }
    busy = true;
    loadButton.disabled = true;
    status.textContent = 'Evaluating 15,625 points in 3D…';
    worker.postMessage({ type: 'run', volume: true, electron: electron.slice() });
  }

  function fail() {
    busy = false;
    ready = false;
    queued = false;
    dragMode.disabled = byId('h2-electron-reset').disabled = true;
    coordinateInputs.forEach(input => { input.disabled = true; });
    worker?.terminate();
    worker = null;
    loadButton.disabled = false;
    loadButton.hidden = false;
    loadButton.textContent = 'Retry 3D model';
    if (grid) {
      electron = grid.electron.slice();
      syncCoordinates();
      draw();
    }
    status.textContent = 'Free movement unavailable. Choose a preset or retry the model.';
  }

  function rebuildSurface() {
    if (grid) mesh = H2Geometry.surface(grid.values, grid.n,
      Math.max(...grid.values) * (+threshold.value) / 100).map(prepareFace);
  }

  function sampleCloud(result) {
    points = [];
    const n = result.n;
    const cumulative = [];
    let total = 0;
    let seed = 123456;
    for (const value of result.values) {
      total += Math.max(0, value);
      cumulative.push(total);
    }
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return (seed + 0.5) / 4294967296;
    };
    const coordinate = index => clamp(-3 + 6 * (index + random() - 0.5) / (n - 1), -3, 3);
    for (let sample = 0; sample < 5000; sample++) {
      const target = random() * total;
      let low = 0, high = cumulative.length - 1;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (cumulative[middle] < target) low = middle + 1;
        else high = middle;
      }
      points.push({
        x: coordinate(low % n),
        y: coordinate(Math.floor(low / n) % n),
        z: coordinate(Math.floor(low / (n * n))),
      });
    }
  }

  function onWorkerMessage({ data }) {
    if (data.type === 'error') { fail(); return; }
    if (data.type === 'ready') {
      ready = true;
      previewRequest++;
      run();
      return;
    }
    if (data.type !== 'result') return;

    if (queued && data.electron.some((value, index) => Math.abs(value - electron[index]) > 1e-9)) {
      busy = false;
      queued = false;
      run();
      return;
    }
    if (data.electron.every((v, i) => v === presets.above[i])) {
      window.dispatchEvent(new CustomEvent('density-preview', { detail: data.values }));
    }
    setGrid(data);
    busy = false;
    loadButton.disabled = false;
    dragMode.disabled = byId('h2-electron-reset').disabled = false;
    coordinateInputs.forEach(input => { input.disabled = false; });
    loadButton.hidden = true;
    status.textContent = `Drag the blue electron or use the sliders. Density calculated on your device in ${Math.round(data.ms)} ms.`;
    queued = false;
  }

  function loadModel() {
    if (worker) return;
    loadButton.textContent = 'Loading H₂ model…';
    loadButton.disabled = true;
    status.textContent = 'Loading model into browser memory…';
    try {
      worker = new Worker('./inference-worker.js', { type: 'module' });
      worker.onerror = fail;
      worker.onmessage = onWorkerMessage;
      worker.postMessage({ type: 'load', kind: 'h2' });
    } catch { fail(); }
  }
  loadButton.addEventListener('click', loadModel);

  playButton.addEventListener('click', () => { playing = !playing; updatePlayButton(); });
  for (const [id, factor] of [['zoom-in', 1.2], ['zoom-out', 1 / 1.2]]) {
    byId(id).addEventListener('click', () => {
      zoom = clamp(zoom * factor, 0.6, 2);
      draw();
    });
  }
  byId('h2-reset').addEventListener('click', () => {
    yaw = 0.5; pitch = 0.3; zoom = 1;
    draw();
  });
  threshold.addEventListener('input', () => {
    byId('h2-density-value').textContent = threshold.value + '% of peak';
    rebuildSurface();
    draw();
  });
  slice.addEventListener('input', () => {
    byId('h2-slice-value').textContent = (+slice.value).toFixed(2) + ' a₀';
    draw();
  });
  const captions = {
    surface: byId('h2-caption').textContent,
    cloud: 'The dots are samples of where the other electron might be found. Denser regions are more likely.',
    slice: 'This is a slice through the probability density. Move the slider to see parallel slices at different depths.',
  };
  view.addEventListener('change', () => {
    if (view.value === 'slice') {
      yaw = pitch = 0;
      playing = false;
      updatePlayButton();
    }
    if (view.value === 'cloud' && grid && !points.length) sampleCloud(grid);
    byId('h2-caption').textContent = captions[view.value];
    byId('h2-density-label').hidden = view.value !== 'surface';
    byId('h2-slice-label').hidden = view.value !== 'slice';
    draw();
  });
  coordinateInputs.forEach((input, index) => input.addEventListener('input', () => {
    playing = false;
    updatePlayButton();
    electron[index] = +input.value;
    syncCoordinates();
    run();
    draw();
  }));
  byId('h2-electron-reset').addEventListener('click', () => {
    electron = [0, 1, 0];
    syncCoordinates();
    run();
    draw();
  });
  function setGrid(data) {
    grid = data;
    rebuildSurface();
    points = [];
    if (view.value === 'cloud') sampleCloud(data);
    draw();
  }

  // The four saved grids use the same model and coordinate system as live inference.
  async function placeElectron(name, initial = false) {
    const request = ++previewRequest;
    if (!initial) {
      playing = false;
      yaw = pitch = 0;
      zoom = 1;
      updatePlayButton();
    }
    electron = presets[name].slice();
    syncCoordinates();
    if (ready) {
      run();
      return;
    }
    try {
      const file = name === 'above' ? 'preview' : name;
      const response = await fetch('models/h2-' + file + '.f32');
      const buffer = await response.arrayBuffer();
      if (buffer.byteLength !== 25 ** 3 * 4) throw Error();
      if (initial) window.dispatchEvent(new CustomEvent('density-preview', { detail: new Float32Array(buffer) }));
      if (request !== previewRequest) return;
      setGrid({ n: 25, values: new Float32Array(buffer), electron: electron.slice() });
      status.textContent = worker ? 'Saved calculation · loading free movement…' :
        'Saved calculation. Retry the model to enable free movement.';
    } catch {
      if (request !== previewRequest) return;
      if (grid) {
        electron = grid.electron.slice();
        syncCoordinates();
      }
      status.textContent = worker ? 'Loading the hydrogen model…' : 'Preview unavailable. Retry the model.';
    }
  }
  presetButtons.forEach(button => button.addEventListener('click', () => placeElectron(button.dataset.position)));
  placeElectron('above', true);
  loadModel();

  const hint = document.querySelector('.h2-overlay span:last-child');
  if (matchMedia('(pointer: coarse)').matches) hint.textContent = 'Swipe sideways to rotate · Use + and − to zoom';
  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    updatePlayButton();
  }).observe(canvas);
  new ResizeObserver(resizeViewer).observe(canvas);
  window.addEventListener('resize', resizeViewer);
  new MutationObserver(updatePlayButton).observe(document.documentElement, { attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', updatePlayButton);
  updatePlayButton();
})();
