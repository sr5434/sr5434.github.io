(() => {
  const root = document.getElementById('npm-download-counter');
  if (!root) return;

  const value = root.querySelector('strong');
  const DAY_MS = 86400000;
  let rate;
  let running = false;
  let lastCheck = 0;
  let lastPaint = 0;
  let visible = false;
  let rendered = '';
  let reels = [];

  function face(digit) {
    const element = document.createElement('span');
    element.textContent = digit;
    return element;
  }

  function renderDigits(number, reducedMotion) {
    const next = number.toLocaleString('en-US');
    root.setAttribute('aria-label', 'Approximately ' + next + ' downloads today');
    if (next.length !== rendered.length) {
      value.replaceChildren();
      reels = [];
      for (const digit of next) {
        const cell = document.createElement('span');
        cell.setAttribute('aria-hidden', 'true');
        cell.className = digit === ',' ? 'counter-comma' : 'counter-digit';
        if (digit === ',') {
          cell.textContent = digit;
          reels.push(null);
        } else {
          const strip = document.createElement('span');
          strip.className = 'counter-reel';
          strip.append(face(digit));
          cell.append(strip);
          reels.push(strip);
        }
        value.append(cell);
      }
      rendered = next;
      return;
    }

    [...next].forEach((digit, index) => {
      const strip = reels[index];
      if (!strip) return;
      strip.getAnimations?.().forEach(animation => animation.cancel());
      const oldDigit = Number(rendered[index]);
      strip.replaceChildren();
      if (!strip.animate || reducedMotion || digit === rendered[index]) {
        strip.append(face(digit));
        return;
      }
      const steps = (Number(digit) - oldDigit + 10) % 10;
      for (let step = 0; step <= steps; step++) {
        strip.append(face(String((oldDigit + step) % 10)));
      }
      const animation = strip.animate([
        { transform: 'translateY(0)' },
        { transform: `translateY(-${steps}em)` },
      ], {
        duration: 400 + (index / next.length) * 180,
        easing: 'cubic-bezier(.18,.65,.15,1)',
        fill: 'forwards',
      });
      animation.onfinish = () => {
        animation.cancel();
        strip.replaceChildren();
        strip.append(face(digit));
      };
    });
    rendered = next;
  }

  function valid(data) {
    return data?.package === 'quickjs-wasi' &&
      Array.isArray(data.downloads) && data.downloads.length === 7 &&
      data.downloads.every((entry, index, entries) =>
        Number.isSafeInteger(entry.downloads) && entry.downloads >= 0 &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.day) &&
        Number.isFinite(Date.parse(entry.day)) &&
        (index === 0 || Date.parse(entry.day) - Date.parse(entries[index - 1].day) === DAY_MS));
  }

  function apply(data) {
    root.hidden = false;
    rate = data.downloads.reduce((sum, entry) => sum + entry.downloads, 0) / 7 / 86400;
    paint(true);
  }

  function paint(force = false) {
    if (rate === undefined) return;
    const now = Date.now();
    const paused = document.documentElement.classList.contains('motion-off');
    if (!force && (document.hidden || !visible || now - lastPaint < (paused ? 60000 : 1000))) return;
    const estimate = Math.floor((now % DAY_MS) * rate / 1000);
    renderDigits(estimate, paused || force);
    lastPaint = now;
  }

  async function refresh() {
    if (running || document.hidden || Date.now() - lastCheck < 60000) return;
    running = true;
    lastCheck = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch('https://api.npmjs.org/downloads/range/last-week/quickjs-wasi', {
        signal: controller.signal,
        credentials: 'omit',
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!valid(data)) throw Error();
      apply(data);
      try { localStorage.setItem('quickjs-estimate-baseline', JSON.stringify(data)); } catch {}
    } catch {
      if (rate === undefined) root.hidden = true;
    } finally {
      clearTimeout(timeout);
      running = false;
    }
  }

  try {
    const cached = JSON.parse(localStorage.getItem('quickjs-estimate-baseline'));
    if (valid(cached)) apply(cached);
  } catch {}

  if (rate === undefined) {
    fetch('download-baseline.json')
      .then(response => response.json())
      .then(data => { if (rate === undefined && valid(data)) apply(data); })
      .catch(() => { if (rate === undefined) root.hidden = true; });
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { paint(true); refresh(); }
  }).observe(root);
  new MutationObserver(() => paint(true)).observe(document.documentElement, { attributeFilter: ['class'] });
  setInterval(() => paint(), 1000);
  setInterval(() => { if (visible) refresh(); }, 300000);
  document.addEventListener('visibilitychange', () => { if (visible) { paint(true); refresh(); } });
  window.addEventListener('online', refresh);
})();
