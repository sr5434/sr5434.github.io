(() => {
  'use strict';

  for (const box of document.querySelectorAll('details')) {
    const summary = box.querySelector('summary');
    const content = box.querySelector('p');
    if (!summary || !content?.animate) continue;

    let animation;
    let opening;
    function finish() {
      box.open = opening;
      box.removeAttribute('data-closing');
      animation.cancel();
      animation = null;
    }

    summary.addEventListener('click', event => {
      if (document.documentElement.classList.contains('motion-off')) {
        if (animation) finish();
        return;
      }
      event.preventDefault();
      if (animation) {
        // Reverse from the current frame if the visitor clicks again.
        opening = !opening;
        box.toggleAttribute('data-closing', !opening);
        animation.reverse();
        return;
      }

      opening = !box.open;
      // Keep the native disclosure open until the last frame of a collapse.
      box.open = true;
      box.toggleAttribute('data-closing', !opening);
      animation = content.animate([
        { height: '0px', opacity: 0, transform: 'translateY(-5px)' },
        { height: content.scrollHeight + 'px', opacity: 1, transform: 'translateY(0)' },
      ], {
        duration: 360,
        easing: 'cubic-bezier(.32, 0, .18, 1)',
        fill: 'both',
      });
      animation.onfinish = finish;
      if (!opening) {
        animation.currentTime = animation.effect.getTiming().duration;
        animation.reverse();
      }
    });

    new MutationObserver(() => {
      if (animation && document.documentElement.classList.contains('motion-off')) finish();
    }).observe(document.documentElement, { attributeFilter: ['class'] });
  }
})();
