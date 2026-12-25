(() => {
  'use strict';

  const root = document.querySelector('[data-demo="flow"]');
  const button = root.querySelector('button');
  const status = root.querySelector('[role="status"]');
  const canvas = root.querySelector('canvas');
  const context = canvas.getContext('2d');
  const seedInput = root.querySelector('input');

  const controls = document.createElement('div');
  controls.className = 'flow-layer-controls';
  controls.innerHTML = '<div class="flow-timeline"><button type="button" class="pill" id="flow-play" disabled>Replay layers</button><label>Coupling layer <output id="flow-layer-value">32 / 32</output><input id="flow-layer" aria-label="Coupling layer" type="range" min="0" max="32" value="32" step="1" disabled></label></div><p class="flow-observable"></p><canvas class="flow-histogram" aria-label="Accumulated plaquette histogram for generated samples"></canvas><div class="flow-hist-footer"><span class="flow-sample-count">0 lattice samples</span><button type="button" class="pill" id="flow-clear">Clear histogram</button></div>';
  root.querySelector('.demo-controls').after(controls);

  const slider = controls.querySelector('input');
  const layerValue = controls.querySelector('output');
  const playButton = controls.querySelector('#flow-play');
  const histogram = controls.querySelector('canvas');
  const histogramContext = histogram.getContext('2d');
  const observable = controls.querySelector('.flow-observable');
  const readout = root.querySelector('.cell-readout');
  const trace = document.createElement('canvas');
  trace.className = 'layer-trace';
  trace.setAttribute('aria-label', 'Values through all 32 coupling layers');
  observable.after(trace);
  const chart = trace.getContext('2d');
  let selected = null;
  let layout;
  const sampleCount = controls.querySelector('.flow-sample-count');
  const bins = Array(20).fill(0);
  const seenSeeds = new Set();
  let worker;
  let ready = false;
  let busy = false;
  let lastResult = null;
  let animation = 0;
  let layer = 32;
  let previewLayer = 32;
  let manual = false;
  // The scroll preview gives up control permanently on the first interaction.
  for (const event of ['pointerdown', 'keydown', 'focusin', 'click', 'input']) {
    root.addEventListener(event, () => { manual = true; }, { capture: true, once: true });
  }
  canvas.parentElement.addEventListener('layer-preview', event => {
    if (manual) return;
    previewLayer = event.detail;
    if (!lastResult || layer === previewLayer) return;
    layer = previewLayer;
    stopReplay();
    render();
  });

  // CSS perspective changes the painted bounds every frame. Allocate only
  // for actual layout changes and reuse those dimensions during playback.
  const sizes = new Map();
  function size(target) {
    if (sizes.has(target)) return sizes.get(target);
    const layoutWidth = target.clientWidth || target.getBoundingClientRect().width;
    const layoutHeight = target.clientHeight || target.getBoundingClientRect().height;
    const scale = Math.min(devicePixelRatio, 2);
    const width = Math.max(1, Math.round(layoutWidth * scale));
    const height = Math.max(1, Math.round(layoutHeight * scale));
    if (target.width !== width) target.width = width;
    if (target.height !== height) target.height = height;
    target.getContext('2d').setTransform(scale, 0, 0, scale, 0, 0);
    sizes.set(target, [layoutWidth, layoutHeight]);
    return sizes.get(target);
  }

  function color(value) {
    const intensity = Math.min(1, Math.abs(value));
    return value >= 0
      ? `rgb(${230 - 25 * intensity},${231 - 148 * intensity},${220 - 177 * intensity})`
      : `rgb(${230 - 170 * intensity},${231 - 136 * intensity},${220 - 112 * intensity})`;
  }

  function drawHistogram() {
    const [width, height] = size(histogram);
    histogramContext.clearRect(0, 0, width, height);
    const maximum = Math.max(1, ...bins);
    const barWidth = (width - 28) / bins.length;
    histogramContext.fillStyle = '#afbc9f';
    histogramContext.font = '12px monospace';
    histogramContext.fillText('ACCUMULATED FINAL SAMPLES', 14, 16);
    bins.forEach((count, index) => {
      const barHeight = count / maximum * (height - 56);
      histogramContext.fillStyle = color(-1 + (index + 0.5) / 10);
      histogramContext.fillRect(14 + index * barWidth, height - 25 - barHeight,
        Math.max(1, barWidth - 2), barHeight);
    });
    histogramContext.fillStyle = '#bcc9ac';
    histogramContext.fillText('−1', 14, height - 7);
    histogramContext.textAlign = 'right';
    histogramContext.fillText('+1', width - 14, height - 7);
    histogramContext.textAlign = 'left';
    sampleCount.textContent = `${seenSeeds.size} lattice sample${seenSeeds.size === 1 ? '' : 's'} (${seenSeeds.size * 64} plaquettes)`;
  }

  function drawTrace() {
    const [width, height] = size(trace);
    if (width < 50) return;
    const stages = lastResult.stages;
    const series = selected === null ? lastResult.means :
      Array.from({ length: 33 }, (_, step) => stages[step * 64 + selected]);
    const x = step => 28 + (width - 40) * step / 32;
    const y = value => 12 + (height - 32) * (1 - value) / 2;
    chart.clearRect(0, 0, width, height);
    chart.font = '11px monospace';
    chart.fillStyle = '#bac7ad';
    chart.strokeStyle = '#46523f';
    chart.lineWidth = 1;
    for (const value of [1, 0, -1]) {
      chart.fillText(String(value), 1, y(value) + 4);
      chart.beginPath();
      chart.moveTo(x(0), y(value));
      chart.lineTo(x(32), y(value));
      chart.stroke();
    }
    for (const i of [0, 8, 16, 24, 32]) chart.fillText(String(i), x(i) - 5, height - 3);
    chart.lineWidth = 2;
    for (const end of [32, layer]) {
      chart.strokeStyle = end === layer ? '#ff975f' : '#75826d';
      chart.beginPath();
      chart.moveTo(x(0), y(series[0]));
      for (let i = 1; i <= end; i++) chart.lineTo(x(i), y(series[i]));
      chart.stroke();
    }
    chart.fillStyle = '#ffdfac';
    chart.beginPath();
    chart.arc(x(layer), y(series[layer]), 4, 0, Math.PI * 2);
    chart.fill();
    const label = selected === null ? 'Mean plaquette' :
      'Row ' + (1 + Math.floor(selected / 8)) + ', col ' + (1 + selected % 8);
    observable.textContent = label + ': ' + series[0].toFixed(3) + ' → ' + series[layer].toFixed(3);
  }

  function selectCell(index) {
    selected = index;
    readout.textContent = selected === null ? 'Tap a square to follow it through the layers.' :
      'Tap the same square again to see the mean.';
    render();
  }

  canvas.addEventListener('click', event => {
    if (!layout) return;
    const { margin, top, square } = layout;
    const bounds = canvas.getBoundingClientRect();
    const row = Math.floor((event.clientY - bounds.top - top) * 8 / square);
    if (row < 0 || row >= 8) return;
    for (const left of [margin, margin + square + 22]) {
      const col = Math.floor((event.clientX - bounds.left - left) * 8 / square);
      if (col < 0 || col >= 8) continue;
      const index = row * 8 + col;
      selectCell(selected === index ? null : index);
      break;
    }
  });
  canvas.addEventListener('keydown', event => {
    if (!layout) return;
    if (event.key === 'Escape' && selected !== null) {
      event.preventDefault();
      selectCell(null);
      return;
    }
    const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    if (selected === null) return selectCell(0);
    const [dx, dy] = moves[event.key];
    selectCell(((Math.floor(selected / 8) + dy + 8) % 8) * 8 + (selected % 8 + dx + 8) % 8);
  });

  function render() {
    layerValue.value = `${layer} / 32`;
    slider.value = layer;
    const [width, height] = size(canvas);
    context.clearRect(0, 0, width, height);
    if (!lastResult) return;

    const square = Math.min((width - 42) / 2, height - 65);
    const top = (height - square) / 2;
    const margin = (width - 2 * square - 22) / 2;
    if (square <= 0) return;
    layout = { margin, top, square };
    const sets = [
      lastResult.stages.slice(0, 64),
      lastResult.stages.slice(layer * 64, (layer + 1) * 64),
    ];
    sets.forEach((values, index) => {
      const left = margin + index * (square + 22);
      context.font = '12px monospace';
      context.textAlign = 'center';
      context.fillStyle = '#d6dfca';
      context.fillText(index ? `LAYER ${layer} / 32` : 'UNIFORM BASE', left + square / 2, top - 12);
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          context.fillStyle = color(values[y * 8 + x]);
          context.fillRect(left + x * square / 8, top + y * square / 8,
            square / 8 - 0.6, square / 8 - 0.6);
        }
      }
      if (selected !== null) {
        const cell = square / 8;
        const x = left + (selected % 8) * cell;
        const y = top + Math.floor(selected / 8) * cell;
        for (const [stroke, weight] of [['#141912', 4], ['#fff9c7', 2]]) {
          context.strokeStyle = stroke;
          context.lineWidth = weight;
          context.strokeRect(x, y, cell, cell);
        }
      }
    });
    context.fillStyle = '#d6dfca';
    context.font = '12px monospace';
    context.textAlign = 'center';
    context.fillText('Plaquette cos θ from −1 (blue) to +1 (orange)', width / 2, top + square + 23, width - 8);
    drawTrace();
  }

  function stopReplay() {
    cancelAnimationFrame(animation);
    animation = 0;
    const label = layer < 32 ? 'Resume layers' : 'Replay layers';
    if (playButton.textContent !== label) playButton.textContent = label;
  }

  function replay() {
    stopReplay();
    if (document.documentElement.classList.contains('motion-off')) {
      layer = 32;
      render();
      return;
    }
    if (layer === 32) layer = 0;
    render();
    playButton.textContent = 'Pause layers';
    let previous = performance.now();
    const tick = timestamp => {
      if (timestamp - previous >= 90) {
        layer++;
        previous = timestamp;
        render();
      }
      if (layer < 32) animation = requestAnimationFrame(tick);
      else stopReplay();
    };
    animation = requestAnimationFrame(tick);
  }

  function fail(message) {
    stopReplay();
    busy = false;
    ready = false;
    worker?.terminate();
    worker = null;
    button.disabled = false;
    button.textContent = 'Retry loading model';
    seedInput.disabled = true;
    slider.disabled = !lastResult;
    syncMotion();
    status.textContent = 'Could not run model. ' + message;
  }

  function run() {
    if (!ready || busy) return;
    const seed = seedInput.valueAsNumber;
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      status.textContent = 'Choose a whole-number seed from 0 to 4294967295.';
      return;
    }
    stopReplay();
    busy = true;
    button.disabled = true;
    seedInput.disabled = true;
    status.textContent = 'Evaluating 32 coupling layers…';
    worker.postMessage({ type: 'run', seed });
  }

  function showSample(data) {
    stopReplay();
    lastResult = data;
    lastResult.means = Array.from({ length: 33 }, (_, step) => {
      let sum = 0;
      for (let i = 0; i < 64; i++) sum += data.stages[step * 64 + i];
      return sum / 64;
    });
    layer = manual ? 32 : previewLayer;
    playButton.textContent = layer === 32 ? 'Replay layers' : 'Play layers';
    root.querySelector('.demo-placeholder').hidden = true;
    slider.disabled = false;
    if (!seenSeeds.has(data.seed)) {
      seenSeeds.add(data.seed);
      for (const value of data.values) {
        bins[Math.min(19, Math.max(0, Math.floor((value + 1) * 10)))]++;
      }
    }
    syncMotion();
    render();
    drawHistogram();
  }

  function onWorkerMessage({ data }) {
    if (data.type === 'error') {
      fail(data.message);
    } else if (data.type === 'ready') {
      ready = true;
      if (lastResult) {
        button.disabled = seedInput.disabled = false;
        button.textContent = 'Generate new sample';
        status.textContent = 'Seed ' + lastResult.seed + '. Model ready. Change the seed or generate another sample.';
      } else {
        run();
      }
    } else if (data.type === 'result') {
      busy = false;
      button.disabled = false;
      seedInput.disabled = false;
      button.textContent = 'Generate new sample';
      showSample(data);
      status.textContent = `Generated a U(1) sample in ${Math.round(data.ms)} ms with seed ${data.seed}.`;
      if (data.seed !== 42 || seenSeeds.size > 1) replay();
    }
  }

  button.addEventListener('click', () => {
    if (ready) {
      if (seedInput.valueAsNumber === lastResult.seed) seedInput.value = (lastResult.seed + 1) >>> 0;
      run();
      return;
    }
    loadModel();
  });

  function loadModel() {
    if (worker) return;
    button.textContent = 'Loading lattice model…';
    button.disabled = true;
    status.textContent = 'Loading model into browser memory…';
    try {
      worker = new Worker('./inference-worker.js', { type: 'module' });
      worker.onerror = () => fail('Inference could not initialize.');
      worker.onmessage = onWorkerMessage;
      worker.postMessage({ type: 'load', kind: 'flow' });
    } catch (error) {
      fail(error.message);
    }
  }

  seedInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') run();
  });
  seedInput.addEventListener('input', () => {
    button.textContent = seedInput.valueAsNumber === lastResult.seed ? 'Generate new sample' : 'Run this seed';
  });
  trace.addEventListener('click', event => {
    if (!lastResult) return;
    const bounds = trace.getBoundingClientRect();
    const step = Math.round((event.clientX - bounds.left - 28) * 32 / (bounds.width - 40));
    slider.value = Math.max(0, Math.min(32, step));
    slider.dispatchEvent(new Event('input'));
  });
  slider.addEventListener('input', () => {
    layer = +slider.value;
    stopReplay();
    render();
  });
  playButton.addEventListener('click', () => animation ? stopReplay() : replay());
  controls.querySelector('#flow-clear').addEventListener('click', () => {
    bins.fill(0);
    seenSeeds.clear();
    drawHistogram();
  });
  function resizeCharts() {
    sizes.clear();
    for (const surface of [canvas, histogram, trace]) size(surface);
    render();
    drawHistogram();
  }
  const chartObserver = new ResizeObserver(resizeCharts);
  for (const surface of [canvas, histogram, trace]) chartObserver.observe(surface);
  window.addEventListener('resize', resizeCharts);
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting && animation) stopReplay();
  }).observe(canvas);
  function syncMotion() {
    const paused = document.documentElement.classList.contains('motion-off');
    playButton.disabled = paused || !lastResult;
    if (paused) stopReplay();
  }
  new MutationObserver(syncMotion).observe(document.documentElement, { attributeFilter: ['class'] });
  drawHistogram();

  // Real output of u1-layers.onnx for seed 42, including the uniform base.
  fetch('models/flow-preview.f32')
    .then(response => response.arrayBuffer())
    .then(buffer => {
      if (buffer.byteLength !== 33 * 64 * 4 || ready || lastResult) return;
      const stages = new Float32Array(buffer);
      showSample({ seed: 42, stages, values: stages.slice(-64) });
      if (worker) status.textContent = 'Showing a saved sample from seed 42. Loading the model for new samples…';
    })
    .catch(() => {}); // Live inference can run without the preview.
  loadModel();
})();
