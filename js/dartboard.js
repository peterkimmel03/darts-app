// Interactive SVG Dartboard Renderer
window.DartsBoardUI = (function () {
  const BOARD_ORDER = window.DartsEngine.BOARD_ORDER;

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  }

  function createWedgePath(cx, cy, rIn, rOut, startAngle, endAngle) {
    const p1 = polarToCartesian(cx, cy, rOut, startAngle);
    const p2 = polarToCartesian(cx, cy, rOut, endAngle);
    const p3 = polarToCartesian(cx, cy, rIn, endAngle);
    const p4 = polarToCartesian(cx, cy, rIn, startAngle);
    return [
      `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${rOut} ${rOut} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `A ${rIn} ${rIn} 0 0 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      'Z'
    ].join(' ');
  }

  function render(container, onHitCallback) {
    const size = 500;
    const cx = 250;
    const cy = 250;
    const R = 195; // outer double ring radius in SVG units

    const rDoubleOut = R;
    const rDoubleIn = R * 0.953;
    const rTrebleOut = R * 0.629;
    const rTrebleIn = R * 0.582;
    const rOuterBull = R * 0.094;
    const rInnerBull = R * 0.037;

    let svg = `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" id="dartboardSvg">`;
    // Outer black surround
    svg += `<circle cx="${cx}" cy="${cy}" r="245" fill="#0f172a" stroke="#334155" stroke-width="2" />`;

    BOARD_ORDER.forEach((num, idx) => {
      const startAngle = idx * 18 - 9;
      const endAngle = idx * 18 + 9;
      const isEven = idx % 2 === 0;
      const singleColor = isEven ? '#111827' : '#f8fafc';
      const ringColor = isEven ? '#dc2626' : '#16a34a';

      // Outer Single
      svg += `<path d="${createWedgePath(cx, cy, rTrebleOut, rDoubleIn, startAngle, endAngle)}" fill="${singleColor}" stroke="#475569" stroke-width="0.6" data-base="${num}" data-mult="1" />`;
      // Double
      svg += `<path d="${createWedgePath(cx, cy, rDoubleIn, rDoubleOut, startAngle, endAngle)}" fill="${ringColor}" stroke="#475569" stroke-width="0.6" data-base="${num}" data-mult="2" />`;
      // Inner Single
      svg += `<path d="${createWedgePath(cx, cy, rOuterBull, rTrebleIn, startAngle, endAngle)}" fill="${singleColor}" stroke="#475569" stroke-width="0.6" data-base="${num}" data-mult="1" />`;
      // Treble
      svg += `<path d="${createWedgePath(cx, cy, rTrebleIn, rTrebleOut, startAngle, endAngle)}" fill="${ringColor}" stroke="#475569" stroke-width="0.6" data-base="${num}" data-mult="3" />`;

      // Number label
      const labelPos = polarToCartesian(cx, cy, R + 24, idx * 18);
      svg += `<text x="${labelPos.x.toFixed(1)}" y="${labelPos.y.toFixed(1)}" fill="#e2e8f0" font-size="16" font-weight="700" text-anchor="middle" dominant-baseline="central" pointer-events="none">${num}</text>`;
    });

    // Outer Bull (25) & Inner Bull (50)
    svg += `<circle cx="${cx}" cy="${cy}" r="${rOuterBull}" fill="#16a34a" stroke="#475569" stroke-width="0.8" data-base="25" data-mult="1" />`;
    svg += `<circle cx="${cx}" cy="${cy}" r="${rInnerBull}" fill="#dc2626" stroke="#475569" stroke-width="0.8" data-base="50" data-mult="2" />`;
    svg += `<g id="dartPinsLayer"></g>`;
    svg += `</svg>`;

    container.innerHTML = svg;

    const svgEl = container.querySelector('#dartboardSvg');
    const previewEl = document.createElement('div');
    previewEl.className = 'board-hover-preview';
    previewEl.textContent = 'Feld: — (Klicke zum Werfen)';
    container.prepend(previewEl);

    svgEl.addEventListener('mousemove', (e) => {
      const target = e.target;
      if (target.dataset && target.dataset.base) {
        const base = parseInt(target.dataset.base, 10);
        const mult = parseInt(target.dataset.mult, 10);
        const hit = window.DartsEngine.makeHit(base, mult);
        previewEl.textContent = `Feld: ${hit.label} (${hit.score} Pkt)`;
      } else {
        previewEl.textContent = 'Feld: MISS (0 Pkt)';
      }
    });

    svgEl.addEventListener('mouseleave', () => {
      previewEl.textContent = 'Feld: — (Klicke zum Werfen)';
    });

    svgEl.addEventListener('click', (e) => {
      const target = e.target;
      if (target.dataset && target.dataset.base) {
        const base = parseInt(target.dataset.base, 10);
        const mult = parseInt(target.dataset.mult, 10);
        const hit = window.DartsEngine.makeHit(base, mult);
        const rect = svgEl.getBoundingClientRect();
        const px = ((e.clientX - rect.left) / rect.width) * size;
        const py = ((e.clientY - rect.top) / rect.height) * size;
        addPin(px, py);
        onHitCallback(hit);
      } else if (target.tagName === 'circle' && target.getAttribute('r') === '245') {
        onHitCallback(window.DartsEngine.makeHit(0, 0));
      }
    });
  }

  function addPin(x, y) {
    const layer = document.getElementById('dartPinsLayer');
    if (!layer) return;
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('cx', x.toFixed(1));
    pin.setAttribute('cy', y.toFixed(1));
    pin.setAttribute('r', '5');
    pin.setAttribute('fill', '#f59e0b');
    pin.setAttribute('stroke', '#ffffff');
    pin.setAttribute('stroke-width', '2');
    layer.appendChild(pin);
  }

  function clearPins() {
    const layer = document.getElementById('dartPinsLayer');
    if (layer) layer.innerHTML = '';
  }

  return {
    render,
    clearPins
  };
})();
