import { ImageResponse } from 'next/og';

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = 'image/png';

const W = OG_SIZE.width;
const H = OG_SIZE.height;
const RAIL = 72;

const INK = '#0a0a0b';
const MUTED = '#9ca3af';
const LINE = '#e5e7eb';

// Geist 400 and 500 from Fontsource (pinned). The Google Fonts and official
// TTF builds make the OG renderer add a wide gap after words ending in "s".
const GEIST = 'https://cdn.jsdelivr.net/npm/@fontsource/geist-sans@5.2.5/files';
let fontsPromise: Promise<{ regular: ArrayBuffer; medium: ArrayBuffer }> | null = null;
const loadFonts = () => {
  fontsPromise ??= (async () => {
    const [regular, medium] = await Promise.all(
      ['geist-sans-latin-400-normal.woff', 'geist-sans-latin-500-normal.woff'].map((file) =>
        fetch(`${GEIST}/${file}`).then((res) => {
          if (!res.ok) throw new Error(`Failed to load ${file}: ${res.status}`);
          return res.arrayBuffer();
        })
      )
    );
    return { regular, medium };
  })();
  return fontsPromise;
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// A still frame of the hero's halftone horizon, as SVG circles.
const halftone = (width: number, height: number) => {
  const spacing = 12;
  const circles: { x: number; y: number; r: number; fill: string }[] = [];
  const fx = width * 0.72;
  const fy = height * 0.42;
  const cols = Math.ceil(width / spacing) + 1;
  const rows = Math.ceil(height / spacing) + 1;

  for (let r = 0; r < rows; r++) {
    const y = r * spacing + spacing / 2;
    const v = y / height;
    for (let c = 0; c < cols; c++) {
      const x = c * spacing;
      const u = (x - width / 2) / (width / 2);
      const horizon = 0.02 + 0.36 * u * u;
      const shape = smoothstep(horizon, horizon + 0.3, v) * (1 - smoothstep(0.86, 1, Math.abs(u)));
      if (shape < 0.03) continue;

      const wave =
        0.5 +
        0.25 * Math.sin(x * 0.011 + 0.4) * Math.cos(y * 0.035 - 0.2) +
        0.25 * Math.sin((x + y) * 0.006 + 1.1);
      const dx = x - fx;
      const dy = (y - fy) * 1.6;
      const near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 150);
      const glow = near * near;

      const radius = 2.3 * shape * (0.4 + 0.6 * wave) + glow * 1.6;
      const alpha = Math.min(1, (0.3 + 0.7 * shape) * (0.6 + 0.4 * wave) + glow * 0.5);
      const red = Math.round(128 + (24 - 128) * glow);
      const green = Math.round(134 + (96 - 134) * glow);
      const blue = Math.round(146 + (251 - 146) * glow);
      circles.push({
        x,
        y,
        r: Math.max(0.4, radius),
        fill: `rgba(${red},${green},${blue},${alpha.toFixed(2)})`,
      });
    }
  }
  return circles;
};

const Crosshair = ({ x, y }: { x: number; y: number }) => (
  <div
    style={{
      position: 'absolute',
      left: x - 5,
      top: y - 5,
      width: 11,
      height: 11,
      display: 'flex',
    }}
  >
    <div
      style={{ position: 'absolute', left: 5, top: 0, width: 1, height: 11, background: '#9ca3af' }}
    />
    <div
      style={{ position: 'absolute', left: 0, top: 5, width: 11, height: 1, background: '#9ca3af' }}
    />
  </div>
);

const titleSize = (text: string) => (text.length > 90 ? 46 : text.length > 60 ? 54 : 64);

export interface OgContent {
  eyebrow: string;
  title: string;
  trail?: string;
}

/** The shared social card: framed layout, two-tone title, halftone horizon. */
export const renderOgImage = async ({ eyebrow, title, trail }: OgContent) => {
  const { regular, medium } = await loadFonts();
  const bandHeight = 250;
  const dots = halftone(W, bandHeight);
  const fontSize = titleSize(`${title} ${trail ?? ''}`);

  return new ImageResponse(
    <div
      style={{
        width: W,
        height: H,
        display: 'flex',
        position: 'relative',
        background: 'white',
        fontFamily: 'Geist',
      }}
    >
      {/* Halftone horizon along the bottom */}
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: OG image, not rendered in the DOM */}
      <svg
        width={W}
        height={bandHeight}
        viewBox={`0 0 ${W} ${bandHeight}`}
        style={{ position: 'absolute', left: 0, top: H - bandHeight }}
      >
        {dots.map((dot) => (
          <circle key={`${dot.x}-${dot.y}`} cx={dot.x} cy={dot.y} r={dot.r} fill={dot.fill} />
        ))}
      </svg>

      {/* Frame: rails, top rule and crosshairs */}
      <div
        style={{ position: 'absolute', left: RAIL, top: 0, width: 1, height: H, background: LINE }}
      />
      <div
        style={{
          position: 'absolute',
          left: W - RAIL,
          top: 0,
          width: 1,
          height: H,
          background: LINE,
        }}
      />
      <div
        style={{ position: 'absolute', left: 0, top: RAIL, width: W, height: 1, background: LINE }}
      />
      <Crosshair x={RAIL} y={RAIL} />
      <Crosshair x={W - RAIL} y={RAIL} />

      {/* Top bar: logo and domain */}
      <div
        style={{
          position: 'absolute',
          left: RAIL + 40,
          right: RAIL + 40,
          top: 22,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: OG image, not rendered in the DOM */}
          <svg viewBox='0 0 98 133' width='22' height='30'>
            <path d='M63 74.28L98 95.28L36.75 132.03L0 111.03Z' fill='#1860fb' />
            <path d='M0 37.53L36.75 58.53V132.03L0 111.03Z' fill='#1860fb' />
            <path d='M63 0.78L98 21.78V95.28L63 74.28Z' fill='#1860fb' />
            <path d='M63 0.78L98 21.78L36.75 58.53L0 37.53Z' fill='#1860fb' />
          </svg>
          <span style={{ fontSize: 26, fontWeight: 500, color: INK, letterSpacing: -0.5 }}>
            CoderScreen
          </span>
        </div>
        <span style={{ fontSize: 20, color: MUTED }}>coderscreen.com</span>
      </div>

      {/* Eyebrow and two-tone title */}
      <div
        style={{
          position: 'absolute',
          left: RAIL + 40,
          top: RAIL + 52,
          width: W - 2 * RAIL - 120,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <span
          style={{
            fontSize: 18,
            fontWeight: 500,
            color: '#6b7280',
            textTransform: 'uppercase',
            letterSpacing: 1.4,
            marginBottom: 22,
          }}
        >
          {eyebrow}
        </span>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            fontSize,
            fontWeight: 500,
            lineHeight: 1.04,
            letterSpacing: -fontSize * 0.02,
            color: INK,
          }}
        >
          <span>{title}</span>
          {trail && <span style={{ color: MUTED }}>{trail}</span>}
        </div>
      </div>
    </div>,
    {
      ...OG_SIZE,
      fonts: [
        { name: 'Geist', data: regular, weight: 400, style: 'normal' },
        { name: 'Geist', data: medium, weight: 500, style: 'normal' },
      ],
    }
  );
};
