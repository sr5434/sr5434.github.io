'use strict';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function updateMotion() {
  const reduced = reducedMotion.matches;
  document.documentElement.classList.toggle('motion-off', reduced);
  document.documentElement.classList.toggle('js-motion', !reduced);
  document.querySelector('#field').setAttribute('aria-disabled', String(reduced));
}

updateMotion();
reducedMotion.addEventListener('change', updateMotion);

const revealObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.classList.add('visible');
    revealObserver.unobserve(entry.target);
  }
}, { threshold: 0.08 });
document.querySelectorAll('.reveal').forEach(element => revealObserver.observe(element));

const tokenGrid = document.querySelector('.token-grid');
const percentTrained = 840000 * 16 * 2048 / 36e9 * 100;
for (let index = 0; index < 100; index++) {
  const token = document.createElement('i');
  const fill = Math.min(1, Math.max(0, percentTrained - index));
  token.style.setProperty('--fill', fill * 100 + '%');
  token.style.setProperty('--delay', (index % 20 * 24 + Math.floor(index / 20) * 82) + 'ms');
  tokenGrid.append(token);
}

const archiveHighlight = document.querySelector('#archive-highlight');
const lensCopy = document.querySelector('#lens-copy');
const lenses = [
  { title: archiveHighlight.textContent, description: lensCopy.textContent, color: '#f3dca7' },
  { title: 'Chinese surnames appeared less often in 1910 than in 1900.', description: 'When we read some of the articles, we saw a shift from coverage of the Boxer Rebellion to local news.', color: '#cdddc7' },
  {
    title: 'We found no abrupt shift around the Chinese Exclusion Act.',
    description: 'The share of names matching Chinese surnames didn’t change much around the passage of the act, possibly because the Act was the culmination of discriminatory policies dating back to the late 1840s.',
    color: '#e3cebc',
  },
];
const lensButtons = document.querySelectorAll('[data-lens]');

lensButtons.forEach(button => button.addEventListener('click', () => {
  const lens = lenses[Number(button.dataset.lens)];
  lensButtons.forEach(other => {
    const selected = other === button;
    other.classList.toggle('active', selected);
    other.setAttribute('aria-pressed', String(selected));
  });
  archiveHighlight.textContent = lens.title;
  archiveHighlight.style.background = lens.color;
  lensCopy.textContent = lens.description;
  if (!reducedMotion.matches) {
    archiveHighlight.animate?.([
      { clipPath: 'inset(0 100% 0 0)' },
      { clipPath: 'inset(0 0 0 0)' },
    ], { duration: 320, easing: 'ease-out' });
  }
}));
