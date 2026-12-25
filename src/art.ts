// Static SVG artwork of the menus: logo ball, goal scene, icons and shirts. No user text goes in here.

function svg(markup: string): SVGElement {
  const el = document.createElement('template');
  el.innerHTML = markup;
  return el.content.firstChild as SVGElement;
}

const INK = '#0b1f17';

const BALL = '<svg class="ball" viewBox="-50 -50 100 100" aria-hidden="true"><defs><clipPath id="ball-clip"><circle r="46"/></clipPath></defs><circle r="46" fill="#fff"/><g clip-path="url(#ball-clip)" fill="#111"><polygon points="0.0,-16.0 15.2,-4.9 9.4,12.9 -9.4,12.9 -15.2,-4.9"/><polygon points="0.0,-34.0 -12.4,-43.0 -7.6,-57.5 7.6,-57.5 12.4,-43.0"/><polygon points="32.3,-10.5 37.1,-25.0 52.3,-25.0 57.1,-10.5 44.7,-1.5"/><polygon points="20.0,27.5 35.3,27.5 40.0,42.0 27.6,51.0 15.3,42.0"/><polygon points="-20.0,27.5 -15.3,42.0 -27.6,51.0 -40.0,42.0 -35.3,27.5"/><polygon points="-32.3,-10.5 -44.7,-1.5 -57.1,-10.5 -52.3,-25.0 -37.1,-25.0"/><path d="M0.0 -16.0L0.0 -36.0 M15.2 -4.9L34.2 -11.1 M9.4 12.9L21.2 29.1 M-9.4 12.9L-21.2 29.1 M-15.2 -4.9L-34.2 -11.1" stroke="#333" stroke-width="2.5"/></g><circle r="46" fill="none" stroke="#111" stroke-width="4"/></svg>';

/** KICKABOUT with a football for the O. */
export function logo(): HTMLHeadingElement {
  const el = document.createElement('h1');
  el.className = 'logo';
  el.ariaLabel = 'Kickabout';
  el.innerHTML = `KICKAB${BALL}UT`;
  return el;
}

/** A player seen from behind: skin and hair only, no face. */
function player(x: number, y: number, size: number, shirt: string, shorts: string, skin: string, hair: string, num: number, ink = INK): string {
  const limb = (d: string, color: string, w: number) => `<path d="${d}" stroke="${INK}" stroke-width="${w + 3.5}"/><path d="${d}" stroke="${color}" stroke-width="${w}"/>`;
  return `<g transform="translate(${x} ${y}) scale(${size})" stroke-linecap="round" stroke-linejoin="round">
<ellipse cx="4" cy="1" rx="17" ry="6.5" fill="#04140d" fill-opacity=".4"/>
${limb('M-6 -21V-3', shirt, 6)}${limb('M6 -21V-3', shirt, 6)}${limb('M-13 -40L-17 -27', skin, 4.8)}${limb('M13 -40L17 -27', skin, 4.8)}
<path d="M-6 -1h.1M6 -1h.1" stroke="${INK}" stroke-width="7"/>
<path d="M-10 -28h20l1.5 13h-10l-1.5 -5l-1.5 5h-10z" fill="${shorts}" stroke="${INK}" stroke-width="2"/>
<path d="M-6 -48h12l10 5l3 8l-7 2.5l-1 -2v9.5h-22v-9.5l-1 2l-7 -2.5l3 -8z" fill="${shirt}" stroke="${INK}" stroke-width="2"/>
<text y="-29" text-anchor="middle" font-size="19" fill="${ink}">${num}</text>
<circle cy="-60" r="10.5" fill="${skin}"/><path d="M-10.5 -59a10.5 10.5 0 0 1 21 0q-2 6 -10.5 6t-10.5 -6z" fill="${hair}"/>
<circle cy="-60" r="10.5" fill="none" stroke="${INK}" stroke-width="2"/></g>`;
}

/** The goal mouth with a number 10 about to shoot. */
export const goalScene = () => svg(`<svg viewBox="0 112 390 272" preserveAspectRatio="xMidYMid slice" aria-hidden="true" font-family="'Saira XC', sans-serif" font-weight="800">
<rect y="112" width="390" height="272" fill="#2f9a45"/><path d="M0 206h390M0 326h390" stroke="#37a94f" stroke-width="60"/>
<rect y="112" width="390" height="40" fill="#10291f"/><rect y="152" width="390" height="24" fill="${INK}"/>
<g font-size="19" fill="#ffd21f"><text x="14" y="170">KICKABOUT</text><text x="310" y="170">KICKABOUT</text></g>
<path d="M-10 214H400M20 214V300H372V214" fill="none" stroke="#f4fff6" stroke-width="4"/>
<path d="M84 130v84M97 130v84M110 130v84M123 130v84M136 130v84M149 130v84M162 130v84M175 130v84M188 130v84M201 130v84M214 130v84M227 130v84M240 130v84M253 130v84M266 130v84M279 130v84M292 130v84M305 130v84M71 142h250M71 154h250M71 166h250M71 178h250M71 190h250M71 202h250" stroke="#fff" stroke-opacity=".45" stroke-width="1.2"/>
<path d="M71 214v-84h250v84" fill="none" stroke="${INK}" stroke-width="10"/><path d="M71 214v-84h250v84" fill="none" stroke="#fff" stroke-width="6"/>
${player(196, 226, 1.05, '#ff7a1a', INK, '#c98a5a', '#22150f', 1)}
${player(88, 262, 1.15, '#ffd21f', INK, '#8a5433', '#111418', 5)}
${player(120, 264, 1.15, '#ffd21f', INK, '#f1c79b', '#6b3d1c', 4)}
<g transform="translate(232 330) scale(1.7)"><circle r="9.5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><path d="M0 -4l3.8 2.8l-1.5 4.4h-4.6l-1.5 -4.4zM-1.5 -9h3l-1.5 2zM8.5 -3l-2 1.5l1.6 2.4zM-8.5 -3l2 1.5l-1.6 2.4zM5 7.5l-2 -2.5l3 -.5zM-5 7.5l2 -2.5l-3 -.5z" fill="${INK}"/></g>
${player(172, 360, 1.9, '#6d28d9', '#fff', '#c98a5a', '#22150f', 10, '#fff')}
</svg>`);

const ICONS = {
  play: 'M7 4l13 8l-13 8z',
  career: 'M4 20v-6l5-4l4 3l7-8M15 5h5v5',
  cup: 'M6 3h12v5a6 6 0 0 1-12 0zM6 5H2v1a4 4 0 0 0 4 4M18 5h4v1a4 4 0 0 1-4 4M12 14v4M7 21h10',
  online: 'M3 9a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M12 18h.01',
  shirt: 'M8 3l-6 4l2 5l3-1v10h10v-10l3 1l2-5l-6-4q-4 4-8 0z',
  edit: 'M4 20l1-5L16 4l4 4L9 19z',
  options: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  account: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
};
export const icon = (name: keyof typeof ICONS) => svg(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`);

/** The marks of the touch buttons drawn on the pitch (render.ts). */
export const actionIcon = (kind: 'pass' | 'shot') => svg(`<svg class="icon action" viewBox="0 0 44 42" aria-hidden="true">${kind === 'pass' ? '<path d="M7 33L31 15M19 13h13v13"/>' : '<path d="M4 34V8h36v26"/><circle cx="22" cy="25" r="7.5" fill="currentColor" stroke="none"/>'}</svg>`);

/** A shirt with its number; the outline keeps the number readable on any colour. */
export const shirt = (color: string, num: number) => svg(`<svg class="shirt" viewBox="-22 -22 44 34" aria-hidden="true"><path d="M-6 -20h12l11 5l3 9l-7 2.5l-2 -2v15h-22v-15l-2 2l-7 -2.5l3 -9z" fill="${/^#[0-9a-f]{6}$/i.test(color) ? color : '#3d6b55'}"/><text y="7" text-anchor="middle">${Math.trunc(num)}</text></svg>`);
