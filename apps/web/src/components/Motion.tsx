'use client';
import { useEffect, useState } from 'react';

export function Motion() {
  const [still, stop] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    let paused = false;
    try {
      paused = localStorage.getItem('aeon-still') === 'yes';
    } catch {}
    stop(paused);
    root.toggleAttribute('data-still', paused);
    function pop(e: MouseEvent) {
      if (
        !(e.target instanceof Element) ||
        e.detail === 0 ||
        mq.matches ||
        root.hasAttribute('data-still')
      )
        return;
      const button = e.target.closest('button:not(:disabled)');
      if (
        !button ||
        button.hasAttribute('data-pause') ||
        button.closest('fieldset, .technical-lab')
      )
        return;
      const colors = ['#ff6385', '#6443ee', '#ffc531', '#35a980'];
      for (let i = 0; i < 9; i++) {
        const spot = document.createElement('i');
        spot.setAttribute('aria-hidden', 'true');
        const angle = (2 * Math.PI * i) / 9,
          radius = 30 + Math.random() * 33;
        spot.style.cssText =
          'pointer-events:none;position:fixed;z-index:1000;width:7px;height:11px;border:1.5px solid #211937;border-radius:3px;left:' +
          e.clientX +
          'px;top:' +
          e.clientY +
          'px;background:' +
          colors[i % 4];
        document.body.append(spot);
        const a = spot.animate(
          [
            { transform: 'scale(.5)' },
            {
              transform:
                'translate(' +
                Math.cos(angle) * radius +
                'px,' +
                (Math.sin(angle) * radius - 10) +
                'px) rotate(' +
                i * 47 +
                'deg) scale(.85)',
              offset: 0.6,
            },
            {
              opacity: 0,
              transform:
                'translate(' +
                Math.cos(angle) * radius * 1.2 +
                'px,' +
                (Math.sin(angle) * radius + 6) +
                'px) rotate(' +
                i * 62 +
                'deg) scale(.25)',
            },
          ],
          { duration: 440, easing: 'ease-out' },
        );
        a.onfinish = a.oncancel = () => spot.remove();
      }
    }
    document.addEventListener('click', pop, true);
    return () => document.removeEventListener('click', pop, true);
  }, []);
  return (
    <button
      className="motion-toggle"
      type="button"
      aria-pressed={still}
      data-pause
      onClick={() => {
        const next = !still;
        document.documentElement.toggleAttribute('data-still', next);
        stop(next);
        try {
          localStorage.setItem('aeon-still', next ? 'yes' : 'no');
        } catch {}
      }}
    >
      {still ? '▷ Play motion' : 'Ⅱ Pause motion'}
    </button>
  );
}
