(() => {
  'use strict';

  const html = document.documentElement;
  const opening = document.querySelector('.opening');
  const canvas = document.querySelector('#field');
  const ctx = canvas.getContext('2d');
  const work = document.querySelector('.project-index');
  const hero = document.querySelector('.hero');
  const film = document.querySelector('#density-film');
  const density = film.getContext('2d');
  const intro = document.querySelector('.molecule-intro');
  const shot = document.querySelector('.molecule-shot');
  const paper = document.querySelector('.paper');
  const model = document.querySelector('.model-visual');
  const language = document.querySelector('.llm');
  const flows = document.querySelector('.flows');
  const latticeCanvas = flows.querySelector('.live-canvas');
  const tau = Math.PI * 2;
  const clamp = value => Math.max(0, Math.min(1, value));
  const mix = (a, b, t) => a + (b - a) * t;
  function smooth(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }

  let paused = html.classList.contains('motion-off');
  let size, stage, startY, amplitude;
  let time = 0, previous = 0, frame = 0;
  let progress = 0, camera = 0;
  let fieldActive = true, filmActive = false;
  let dirty = true, snap = true;
  let ribbonGrid;
  const target = new Float64Array(6);
  const current = new Float64Array(6).fill(-1);
  let lastLayer = -1;
  const cursor = { x: .5, y: .5, tx: .5, ty: .5 };
  const pulses = [];

  function fit(element, context) {
    const { width, height } = element.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2100000 / Math.max(1, width * height)));
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (element.width !== w) element.width = w;
    if (element.height !== h) element.height = h;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width, height };
  }

  function resize() {
    size = fit(canvas, ctx);
    stage = fit(film, density);
    const space = Math.max(120, hero.clientHeight - document.querySelector('.hero-bottom').offsetTop -
      document.querySelector('.hero-bottom').offsetHeight);
    startY = paused || !opening.classList.contains('is-scene') ? size.height * .48 : hero.clientHeight - space * .49;
    amplitude = Math.min(size.height * .34, space * .43);
    snap = true;
    schedule();
  }

  // The phases are constant along a strand. Cache each frequency once
  // and rotate its sine/cosine pair by the per-frame phase offset.
  function makeGrid(steps) {
    const grid = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const a = tau * u;
      grid.push({
        u, influence: 0,
        s1: Math.sin(a * 1.37), c1: Math.cos(a * 1.37),
        s2: Math.sin(a * 2.1), c2: Math.cos(a * 2.1),
        s3: Math.sin(3 * a), c3: Math.cos(3 * a),
        s4: Math.sin(2 * a), c4: Math.cos(2 * a),
      });
    }
    return grid;
  }

  // Sample a traveling wave and a closed (2,3) torus knot on the same grid.
  // Keeping the sample indices fixed lets the strands fold without popping.
  function drawRibbons() {
    const { width: w, height: h } = size;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const narrow = w < 720;
    const count = narrow ? 36 : 48;
    const steps = narrow ? 104 : 136;
    if (ribbonGrid?.length !== steps + 1) ribbonGrid = makeGrid(steps);
    if (progress < 1) {
      for (const point of ribbonGrid) {
        const dx = (point.u - cursor.x) * 6;
        point.influence = Math.exp(-dx * dx) * (cursor.y - .5) * .52;
      }
    }
    const fold = progress;
    const radius = narrow ? Math.min(w * .44, h * .224) : Math.min(w * .265, h * .415);
    const cx = w * (narrow ? .5 : .705);
    const cy = h * (narrow ? .744 : .49);
    const roll = -.28 + time * .095 + (cursor.x - .5) * .42;
    const tilt = .35 * Math.sin(time * .29) + (cursor.y - .5) * .55;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const phase = time * .57;
    const winding = .6 * Math.sin(time * .32);
    const ribbon = ctx.createLinearGradient(0, 0, w, 0);
    ribbon.addColorStop(0, '#6a7968');
    ribbon.addColorStop(.23, '#213933');
    ribbon.addColorStop(.48, '#e5602b');
    ribbon.addColorStop(.74, '#ff7737');
    ribbon.addColorStop(.94, '#8c3722');
    ribbon.addColorStop(1, '#ed6929');
    if (fold > 0) {
      const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, radius * 1.4));
      halo.addColorStop(0, 'rgba(255,152,78,.16)');
      halo.addColorStop(1, 'rgba(255,155,94,0)');
      ctx.globalAlpha = fold;
      ctx.fillStyle = halo;
      ctx.fillRect(cx-radius*1.4, cy-radius*1.4, radius*2.8, radius*2.8);
    }
    while (pulses.length && time - pulses[0].start > 2.2) pulses.shift();
    for (let line = 0; line < count; line++) {
      const d = line / (count - 1);
      const offset = d - .5;
      const twist = tau * d;
      const bend = smooth(fold * 1.22 - .22 * d);
      const travel = ((time * .085 + d * .42) % 1) * steps;
      const spark = Math.floor(travel);
      const f1 = offset * 3.7 - phase, f2 = offset * 1.4 + phase * .63;
      const f3 = winding + offset * .48, f4 = roll + offset * .35;
      const s1 = Math.sin(f1), c1 = Math.cos(f1), s2 = Math.sin(f2), c2 = Math.cos(f2);
      const s3 = Math.sin(f3), c3 = Math.cos(f3), s4 = Math.sin(f4), c4 = Math.cos(f4);
      const sw = Math.sin(twist + phase), cw = Math.cos(twist + phase);
      let sparkX, sparkY;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const g = ribbonGrid[i];
        let px = 0, py = 0;
        if (bend < 1) {
          const wave = (g.s1 * c1 + g.c1 * s1) * .48 +
            (g.s2 * c2 + g.c2 * s2) * .21 + offset * .54;
          px = (g.u * 1.08 - .04) * w;
          py = startY + amplitude * (wave + g.influence);
        }
        if (bend > 0) {
          const r = .67 + .275 * (g.c3 * c3 - g.s3 * s3) + .068 * (g.c4 * cw - g.s4 * sw);
          const x = r * (g.c4 * c4 - g.s4 * s4);
          const y = r * (g.s4 * c4 + g.c4 * s4);
          const z = .32 * (g.s3 * c3 + g.c3 * s3) + .09 * (g.s4 * cw + g.c4 * sw);
          const perspective = radius / (1 + .24 * (st * y + ct * z));
          px = mix(px, cx + x * perspective, bend);
          py = mix(py, cy + (y * ct - z * st) * perspective, bend);
        }
        for (let j = 0; j < pulses.length; j++) {
          const pulse = pulses[j];
          const age = time - pulse.start;
          const dx = px - pulse.x, dy = py - pulse.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          const front = (distance - age * 345) / 31;
          if (Math.abs(front) > 5) continue;
          const push = 46 * Math.cos(front * 2.3) * Math.exp(-front * front / 5 - age * 1.6);
          py += push * mix(1, dy / (distance + 1), fold);
          px += push * dx / (distance + 1) * fold;
        }
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
        if (i === spark) { sparkX = px; sparkY = py; }
        if (i === spark + 1) {
          sparkX = mix(sparkX, px, travel - spark);
          sparkY = mix(sparkY, py, travel - spark);
        }
      }
      ctx.strokeStyle = line % 9 === 0 ? '#283e37' : ribbon;
      ctx.globalAlpha = .26 + .44 * (1 - Math.abs(offset) * 2);
      ctx.lineWidth = line % 9 === 0 ? 1.12 : .94;
      ctx.stroke();
      if (line % 5 === 0) {
        ctx.fillStyle = line % 2 ? '#244036' : '#fe6629';
        ctx.globalAlpha = .95;
        ctx.beginPath();
        ctx.arc(sparkX, sparkY, 2.15, 0, tau);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function pointAt(event) {
    const bounds = canvas.getBoundingClientRect();
    return [event.clientX - bounds.left, event.clientY - bounds.top];
  }

  function ripple(x, y) {
    if (paused) return;
    if (pulses.length >= 3) pulses.shift();
    pulses.push({ x, y, start: time });
  }
  canvas.addEventListener('click', event => ripple(...pointAt(event)));
  canvas.addEventListener('keydown', event => {
    if (!paused && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (!event.repeat) ripple(size.width * .56, mix(startY, size.height * .5, progress));
    }
  });
  canvas.addEventListener('pointermove', event => {
    if (paused) return;
    const [x, y] = pointAt(event);
    cursor.tx = x / size.width;
    cursor.ty = y / size.height;
  });
  canvas.addEventListener('pointerleave', () => { cursor.tx = cursor.ty = .5; });

  // Stratified samples of the saved 25³ conditional density. The camera
  // moves around a fixed sample so the cloud doesn't flicker between frames.
  let cloud;
  function buildCloud(values) {
    const count = 14000;
    const points = new Float32Array(count * 3);
    let seed = 619;
    function jitter() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296 - .5;
    }
    const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
    if (!Number.isFinite(total) || total <= 0) return;
    let cell = 0, sum = Math.max(0, values[0]);
    for (let i = 0; i < count; i++) {
      const target = (i + .5) / count * total;
      while (cell < values.length - 1 && sum < target) sum += Math.max(0, values[++cell]);
      points[i * 3] = (cell % 25 - 12 + jitter()) / 4;
      points[i * 3 + 1] = (Math.floor(cell / 25) % 25 - 12 + jitter()) / 4;
      points[i * 3 + 2] = (Math.floor(cell / 625) - 12 + jitter()) / 4;
    }
    cloud = points;
    intro.classList.add('has-cloud');
    resize();
  }

  function drawDensity() {
    const { width: w, height: h } = stage;
    if (!cloud || !w || !h) return;
    const angle = (1 - camera) * 1.47 + .14 * Math.sin(time * .38);
    const tilt = .44 * (1 - camera) + .09 * Math.cos(time * .41);
    const c = Math.cos(angle), s = Math.sin(angle);
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const scale = Math.min(w, h) * mix(.52, .235, camera);
    const x0 = w / 2, y0 = h / 2;
    density.clearRect(0, 0, w, h);
    density.globalCompositeOperation = 'lighter';
    const glow = (x, y, r) => {
      const light = density.createRadialGradient(x, y, 0, x, y, r);
      light.addColorStop(0, '#fff3c9');
      light.addColorStop(.033, '#ffbf68');
      light.addColorStop(.11, '#ff73246b');
      light.addColorStop(.42, '#f149111f');
      light.addColorStop(1, '#b8310000');
      density.fillStyle = light;
      density.fillRect(x - r, y - r, 2 * r, 2 * r);
    };
    for (const x of [-.7, .7]) {
      const perspective = scale * 8 / (8 - x * s * ct);
      glow(x0 + x * c * perspective, y0 - x * s * st * perspective, perspective * 1.08);
    }
    // Every second (or third) stratified sample still spans the whole volume.
    const stride = w < 480 ? 9 : 6;
    const pointScale = w < 480 ? 1.19 : 1.36;
    for (let band = 0; band < 3; band++) {
      density.fillStyle = ['#fd632048', '#ffb5608a', '#ffedbdbe'][band];
      for (let i = band * stride; i < cloud.length; i += stride * 3) {
        const x = cloud[i], y = cloud[i + 1], z = cloud[i + 2];
        const rz = z * c - x * s;
        const depth = y * st + rz * ct;
        const k = 8 / (8 + depth);
        const px = x0 + (x * c + z * s) * scale * k;
        const py = y0 - (y * ct - rz * st) * scale * k;
        const r = (.74 + .32 * band) * k * pointScale;
        density.fillRect(px, py, r, r);
      }
    }
    density.globalCompositeOperation = 'source-over';
  }

  // Measure stable parents, then update their children together.
  function scrollScene() {
    const vh = innerHeight;
    const workTop = work.getBoundingClientRect().top;
    const fieldRect = canvas.getBoundingClientRect();
    const shotRect = intro.getBoundingClientRect();
    const filmRect = film.getBoundingClientRect();
    const archiveRect = paper.parentElement.getBoundingClientRect();
    const languageRect = language.getBoundingClientRect();
    const latticeRect = flows.getBoundingClientRect();
    const gridTop = latticeCanvas.getBoundingClientRect().top;
    fieldActive = fieldRect.bottom > 0 && fieldRect.top < vh;
    filmActive = filmRect.bottom > 0 && filmRect.top < vh;
    const enabled = !paused && opening.classList.contains('is-scene');
    target[0] = enabled ? smooth((1 - workTop / vh) * 1.36) : 0;
    target[1] = paused ? 1 : smooth((vh * .68 - shotRect.top) /
      Math.max(1, vh * .68 + shotRect.height - shot.offsetHeight));
    target[2] = paused ? 0 : 1 - smooth((vh - archiveRect.top) / (vh * .58));
    target[3] = paused ? 0 : 1 - smooth((vh - languageRect.top) / (vh * .66));
    target[4] = paused ? 0 : 1 - smooth((vh - latticeRect.top) / (vh * .7));
    target[5] = paused ? 1 : smooth((.76 - gridTop / vh) / .57);
  }

  function applyScene(elapsed) {
    // Smooth small wheel/trackpad steps without delaying a jump to an anchor.
    const ease = 1 - Math.exp(-elapsed / 44);
    let settling = false;
    for (let i = 0; i < target.length; i++) {
      const delta = target[i] - current[i];
      if (!delta) continue;
      if (snap || paused || Math.abs(delta) > .65 || Math.abs(delta) < .0005) {
        current[i] = target[i];
      } else {
        current[i] += delta * ease;
        settling = true;
      }
      const value = current[i];
      switch (i) {
        case 0:
          progress = value;
          opening.style.setProperty('--fold', value);
          break;
        case 1:
          camera = value;
          intro.style.setProperty('--camera', value);
          break;
        case 2: paper.style.setProperty('--turn', value); break;
        case 3:
          language.style.setProperty('--inset', value);
          model.style.setProperty('--turn', value);
          break;
        case 4: flows.style.setProperty('--turn', value); break;
        case 5: {
          const layer = Math.round(32 * value);
          if (layer !== lastLayer) {
            lastLayer = layer;
            latticeCanvas.dispatchEvent(new CustomEvent('layer-preview', { detail: layer }));
          }
        }
      }
    }
    snap = false;
    return settling;
  }

  function tick(now) {
    frame = 0;
    if (document.hidden) return;
    if (dirty) scrollScene();
    const elapsed = Math.max(0, Math.min(64, now - previous));
    previous = now;
    const settling = applyScene(elapsed);
    const moving = !paused && (fieldActive || (filmActive && cloud));
    if (moving) time += elapsed / 1000;
    const ease = 1 - Math.exp(-elapsed / 100);
    cursor.x = mix(cursor.x, cursor.tx, ease);
    cursor.y = mix(cursor.y, cursor.ty, ease);
    if (fieldActive && (moving || dirty)) drawRibbons();
    if (filmActive && (moving || dirty)) drawDensity();
    dirty = false;
    if (moving || settling) frame = requestAnimationFrame(tick);
  }

  function schedule() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(tick);
  }

  const space = matchMedia('(min-height: 620px) and (min-width: 330px)');
  function sync() {
    paused = html.classList.contains('motion-off');
    opening.classList.toggle('is-scene', !paused && space.matches);
    if (paused) {
      pulses.length = 0;
      cursor.x = cursor.y = cursor.tx = cursor.ty = .5;
    }
    canvas.tabIndex = paused ? -1 : 0;
    resize();
  }
  // Share the initial density with the live viewer, even on a slow connection.
  window.addEventListener('density-preview', event => buildCloud(event.detail), { once: true });
  space.addEventListener('change', sync);
  new MutationObserver(sync).observe(html, { attributeFilter: ['class'] });
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', schedule);
  const observer = new ResizeObserver(resize);
  [hero, canvas, film].forEach(element => observer.observe(element));
  new ResizeObserver(schedule).observe(document.body);
  sync();
})();
