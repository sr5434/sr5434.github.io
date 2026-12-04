(() => {
  'use strict';
  const host = document.querySelector('.llm .wrap');
  if (!host) return;
  const section = document.createElement('section');
  section.className = 'llm-sample-demo';
  section.setAttribute('aria-labelledby', 'llm-sample-title');
  section.innerHTML = `<div class="llm-sample-heading"><div><span class="eyebrow">Saved generations</span><h3 id="llm-sample-title">See what it writes.</h3></div><span class="llm-sample-count" aria-live="polite">Loading samples…</span></div><label class="llm-prompt-label" for="llm-prompt-picker">Choose a prompt</label><div class="llm-select-wrap"><select id="llm-prompt-picker" disabled><option>Loading prompts…</option></select></div><div class="llm-output-header"><span>Prompt <i class="llm-prompt-key" aria-hidden="true"></i></span><span>Model continuation</span></div><pre class="llm-sample-output" tabindex="0" aria-label="Saved model generation"><span class="llm-prompt-text"></span><span class="llm-continuation-text"></span></pre><div class="llm-sample-toolbar"><div><button type="button" class="llm-replay" disabled>Replay generation</button><button type="button" class="llm-show-all" disabled>Show all</button></div><span class="llm-replay-status" role="status" aria-live="polite">Loading saved generations</span></div>`;
  host.append(section);
  const picker = section.querySelector('select');
  const prefix = section.querySelector('.llm-prompt-text');
  const continuation = section.querySelector('.llm-continuation-text');
  const output = section.querySelector('pre');
  const replay = section.querySelector('.llm-replay');
  const showAll = section.querySelector('.llm-show-all');
  const status = section.querySelector('.llm-replay-status');
  const count = section.querySelector('.llm-sample-count');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let samples = [], selected = 0, frame = 0, offset = 0, running = false, lastTime = 0, remainder = '', chunks = [], chunkIndex = 0;
  const motionOff = () => reduced.matches || document.documentElement.classList.contains('motion-off');
  function stop() { cancelAnimationFrame(frame); frame = 0; running = false; output.classList.remove('is-replaying'); }
  function finish() {
    stop(); continuation.textContent = remainder; offset = remainder.length;
    replay.textContent = 'Replay generation'; showAll.disabled = true;
    status.textContent = 'Saved output';
  }
  function choose() {
    stop(); selected = Number(picker.value); const sample = samples[selected];
    prefix.textContent = sample.prompt;
    remainder = sample.generation.slice(sample.prompt.length);
    count.textContent = `${selected + 1} / ${samples.length}`;
    output.scrollTop = 0;
    chunks = remainder.match(/\s*[^\s\p{L}\p{N}]|\s*[\p{L}\p{N}_]{1,5}|\s+/gu) || [];
    offset = 0; chunkIndex = 0; continuation.textContent = ''; start();
  }
  function tick(now) {
    if (!running) return;
    if (motionOff()) { finish(); return; }
    const elapsed = Math.min(100, now - lastTime);
    if (elapsed >= 40) {
      const follow = output.scrollHeight - output.scrollTop - output.clientHeight < 60;
      offset = Math.min(remainder.length, offset + (chunks[chunkIndex++] || "").length);
      continuation.textContent = remainder.slice(0, offset); if (follow) output.scrollTop = output.scrollHeight; lastTime = now;
    }
    if (offset >= remainder.length) { finish(); return; }
    frame = requestAnimationFrame(tick);
  }
  function start() {
    if (motionOff()) { finish(); return; }
    if (offset >= remainder.length) { offset = 0; chunkIndex = 0; continuation.textContent = ''; output.scrollTop = 0; }
    running = true; output.classList.add('is-replaying'); replay.textContent = 'Pause replay';
    showAll.disabled = false; status.textContent = 'Replaying saved output'; lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }
  replay.addEventListener('click', () => {
    if (running) { stop(); replay.textContent = 'Resume replay'; status.textContent = 'Replay paused'; }
    else start();
  });
  showAll.addEventListener('click', finish);
  picker.addEventListener('change', choose);
  reduced.addEventListener('change', () => { if (running && motionOff()) finish(); });
  new MutationObserver(() => { if (running && motionOff()) finish(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  fetch(new URL('llm-samples.json', document.baseURI))
    .then(response => { if (!response.ok) throw new Error('Sample download failed'); return response.json(); })
    .then(data => {
      if (!Array.isArray(data) || !data.length || !data.every(item => typeof item.prompt === 'string' && typeof item.generation === 'string' && item.generation.startsWith(item.prompt))) throw new Error('Invalid samples');
      samples = data; picker.replaceChildren();
      const groups = new Map();
      const category = i => i >= 20 && i <= 24 ? 'Code' : i >= 25 && i <= 29 ? 'Stories' : i >= 15 && i <= 19 || i >= 30 && i <= 34 ? 'Reasoning' : 'Science & ideas';
      samples.forEach((sample, i) => { const groupName = category(i); if (!groups.has(groupName)) { const group = document.createElement('optgroup'); group.label = groupName; groups.set(groupName,group); picker.append(group); } const option = document.createElement('option'); option.value = String(i); option.textContent = sample.prompt.replace(/\s+/g, ' ').trim(); groups.get(groupName).append(option); });
      picker.disabled = false; replay.disabled = false; picker.value = '0'; choose();
    })
    .catch(() => { count.textContent = ''; status.textContent = 'Samples could not be loaded. Refresh to try again.'; });
})();
