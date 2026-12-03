/**
 * Small flocks drifting across the sky, behind everything.
 * Plain CSS transforms on purpose: they run on the compositor, so scrolling stays smooth.
 */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // two crescent wings and a small body, seen from afar
  const SHAPE = '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M1 9C9 3 18 5 23 13C23.6 11.6 24.4 11.6 25 13C30 5 39 3 47 9C39 8 31 10 26.5 17Q24 20 21.5 17C17 10 9 8 1 9Z"/></svg>';
  // each bird's place inside its flock: [x px, y px, size]
  const FORMATION = [[0, 0, 1], [34, 15, .82], [41, -17, .74], [76, 5, .68], [88, 31, .58]];
  // height (% of screen), seconds to cross, start point of the crossing (0–1), direction, birds, scale
  const FLOCKS = [
    [9, 30, .34, 1, 5, 1],
    [23, 41, .63, -1, 3, .8],
    [43, 52, .12, 1, 3, .62],
    [5, 47, .86, -1, 2, .7],
  ];

  function sky(className) {
    const layer = document.createElement('div');
    layer.className = 'birds ' + className;
    layer.setAttribute('aria-hidden', 'true');
    FLOCKS.forEach(([top, secs, start, dir, count, scale], f) => {
      const flock = document.createElement('div');
      flock.className = 'flock' + (dir < 0 ? ' flock-back' : '');
      flock.style.cssText = `top:${top}%;animation-duration:${secs}s;animation-delay:${-secs * start}s`;
      FORMATION.slice(0, count).forEach(([x, y, size], i) => {
        const bird = document.createElement('span');
        const flap = .78 + ((f * 3 + i * 7) % 5) * .09;
        bird.className = 'bird';
        bird.style.cssText = `left:${x * scale * -dir}px;top:${y * scale}px;width:${38 * size * scale}px;animation-delay:${-i * .7 - f}s`;
        bird.innerHTML = SHAPE;
        bird.firstChild.style.cssText = `animation-duration:${flap}s;animation-delay:${-i * .23 - f * .31}s`;
        flock.appendChild(bird);
      });
      layer.appendChild(flock);
    });
    return layer;
  }

  document.body.appendChild(sky('birds-site'));
  document.getElementById('envelope-section')?.appendChild(sky('birds-envelope'));
})();
