(() => {
  const section = document.querySelector('.llm-sample-demo');
  const picker = section.querySelector('select');
  const output = section.querySelector('pre');
  const prefix = section.querySelector('.llm-prompt-text');
  const continuation = section.querySelector('.llm-continuation-text');
  const replay = section.querySelector('.llm-replay');
  const showAll = section.querySelector('.llm-show-all');
  // const status = section.querySelector('.llm-replay-status');
  const count = section.querySelector('.llm-sample-count');
  // const seek = section.querySelector('.sample-seek');
  const speed = section.querySelector('.sample-speed');
  let samples;
  let words;
  let position;
  let timer;
  let inView = false;
  // Keep the user's intent separate from whether a timer can currently run.
  let wantsPlayback = false;

  function stop() {
    clearInterval(timer);
    timer = null;
    output.classList.remove('is-replaying');
  }

  function finish() {
    wantsPlayback = false;
    stop();
    continuation.textContent = words.join('');
    position = words.length;
    // seek.max = words.length;
    // seek.value = position;
    replay.textContent = 'Replay';
    showAll.disabled = true;
    // status.textContent = 'Saved excerpt';
  }

  function choose() {
    const sample = samples[picker.selectedIndex];
    prefix.textContent = sample.prompt;
    words = sample.generation.slice(sample.prompt.length).match(/\s*\S+|\s+$/gu) || [];
    count.textContent = (picker.selectedIndex + 1) + ' / ' + samples.length;
    stop();
    position = 0;
    // seek.max = words.length;
    // seek.value = 0;
    continuation.textContent = '';
    output.scrollTop = 0;
    if (replay.disabled || !words.length) return finish();
    wantsPlayback = true;
    showAll.disabled = false;
    syncPlayback();
  }

  section.querySelectorAll('[data-step]').forEach(button => {
    button.addEventListener('click', () => {
      const step = button.dataset.step;
      const offset = step === 'random' ? 1 + Math.floor(Math.random() * (samples.length - 1)) : Number(step);
      picker.selectedIndex = (picker.selectedIndex + offset + samples.length) % samples.length;
      choose();
    });
  });

  // seek.addEventListener('input', () => {
  //   wantsPlayback = false;
  //   stop();
  //   position = +seek.value;
  //   continuation.textContent = words.slice(0, position).join('');
  //   output.scrollTop = output.scrollHeight;
  //   if (position === words.length) return finish();
  //   replay.textContent = position ? 'Resume' : 'Play';
  //   showAll.disabled = false;
  //   // status.textContent = 'Paused';
  // });

  function syncPlayback() {
    if (!wantsPlayback) return;
    if (!inView || document.hidden) {
      stop();
      replay.textContent = 'Pause';
      // status.textContent = 'Waiting for output to be in view';
      return;
    }
    if (timer) return;
    replay.textContent = 'Pause';
    // status.textContent = 'Replaying excerpt';
    output.classList.add('is-replaying');
    timer = setInterval(() => {
      const follow = output.scrollHeight - output.scrollTop - output.clientHeight < 50;
      continuation.append(words[position++]);
      // seek.value = position;
      if (follow) output.scrollTop = output.scrollHeight;
      if (position >= words.length) finish();
    }, +speed.value);
  }

  function play() {
    if (wantsPlayback) {
      wantsPlayback = false;
      stop();
      replay.textContent = 'Resume';
      // status.textContent = 'Paused';
      return;
    }
    if (replay.disabled || !words.length) return;
    if (position === words.length) {
      position = 0;
      // seek.value = 0;
      continuation.textContent = '';
      output.scrollTop = 0;
    }
    wantsPlayback = true;
    showAll.disabled = false;
    syncPlayback();
  }

  const threshold = 0.55;
  const observer = new IntersectionObserver(entries => {
    const entry = entries[entries.length - 1];
    inView = entry.isIntersecting && entry.intersectionRatio >= threshold;
    syncPlayback();
  }, { threshold });

  replay.addEventListener('click', play);
  speed.addEventListener('change', () => {
    stop();
    syncPlayback();
  });
  document.addEventListener('visibilitychange', syncPlayback);

  function syncMotion() {
    replay.disabled = document.documentElement.classList.contains('motion-off');
    speed.disabled = replay.disabled;
    if (replay.disabled && wantsPlayback) finish();
  }

  picker.addEventListener('change', choose);
  showAll.addEventListener('click', finish);
  new MutationObserver(syncMotion).observe(document.documentElement, { attributeFilter: ['class'] });
  syncMotion();

  fetch('llm-samples.json')
    .then(response => response.json())
    .then(data => {
      if (!Array.isArray(data) || !data.length || !data.every(item => item.generation.startsWith(item.prompt))) {
        throw new Error('Invalid saved outputs');
      }
      samples = data;
      samples.forEach(({prompt, label}, index) => {
        picker.add(new Option(label || prompt.replace(/\s+/g, ' ').trim(), index));
      });
      picker.selectedIndex = Math.floor(Math.random() * samples.length);
      choose();
      section.hidden = false;
      observer.observe(output);
    })
    .catch(error => console.warn('Saved excerpts unavailable', error));
})();
