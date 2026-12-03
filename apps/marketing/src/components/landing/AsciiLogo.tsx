'use client';

import { useEffect, useRef } from 'react';
import { cx } from '@/lib/utils';

// The logo's four faces (same geometry as Logo.tsx), each with its own shade
// so the ASCII version keeps the isometric depth.
const FACES = [
  { d: 'M63 0.777L98 21.777L36.75 58.527L0 37.527Z', shade: 1 },
  { d: 'M63 74.277L98 95.277L36.75 132.027L0 111.027Z', shade: 1 },
  { d: 'M0 37.527L36.75 58.527V132.027L0 111.027Z', shade: 0.62 },
  { d: 'M63 0.777L98 21.777V95.277L63 74.277Z', shade: 0.38 },
];
const LOGO_W = 98;
const LOGO_H = 133;

// One character palette per face: dense on top, hatched on the sides.
const PALETTES = { top: '#%@&8', left: '=+*', right: '/:-' };
const CODE_CHARS = '{}()[]<>=;/+*&|!?$#01';
const CELL_W = 7;
const CELL_H = 11;
const ROWS = 30;

/** The CoderScreen mark drawn in monospace characters, with a slow shimmer. */
export const AsciiLogo = ({ className }: { className?: string }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pad = 3;
    const rows = ROWS + pad * 2;
    const cols = Math.round((ROWS * CELL_H * LOGO_W) / (LOGO_H * CELL_W)) + pad * 2;

    // Rasterize the faces at one pixel per character cell.
    const sampler = document.createElement('canvas');
    sampler.width = cols;
    sampler.height = rows;
    const sctx = sampler.getContext('2d', { willReadFrequently: true });
    if (!sctx) return;
    sctx.translate(pad, pad);
    sctx.scale((cols - pad * 2) / LOGO_W, (rows - pad * 2) / LOGO_H);
    for (const face of FACES) {
      const level = Math.round(face.shade * 255);
      sctx.fillStyle = `rgb(${level},${level},${level})`;
      sctx.fill(new Path2D(face.d));
    }
    const pixels = sctx.getImageData(0, 0, cols, rows).data;
    const cells: { c: number; r: number; shade: number; seed: number }[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4;
        if (pixels[i + 3] < 90) continue;
        cells.push({ c, r, shade: pixels[i] / 255, seed: Math.random() * 1000 });
      }
    }

    const width = cols * CELL_W;
    const height = rows * CELL_H;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.aspectRatio = `${width} / ${height}`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = `500 ${CELL_H - 1}px ui-monospace, "Geist Mono", SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const pointer = { x: -999, y: -999 };
    let frame = 0;
    let visible = true;

    const draw = (time: number) => {
      const t = time / 1000;
      ctx.clearRect(0, 0, width, height);
      for (const cell of cells) {
        const x = cell.c * CELL_W + CELL_W / 2;
        const y = cell.r * CELL_H + CELL_H / 2;
        const wave = 0.5 + 0.5 * Math.sin(cell.c * 0.35 - cell.r * 0.22 + t * 1.6);
        const palette =
          cell.shade > 0.8 ? PALETTES.top : cell.shade > 0.5 ? PALETTES.left : PALETTES.right;
        const level = Math.min(0.999, cell.shade * (0.75 + 0.25 * wave));

        const dist = Math.hypot((x - pointer.x) / CELL_W, (y - pointer.y) / CELL_H);
        const scramble = dist < 4.5;

        let char = palette[Math.floor(wave * 0.999 * palette.length)];
        if (scramble) {
          char = CODE_CHARS[Math.floor((cell.seed + t * 14) % CODE_CHARS.length)];
        }

        const alpha = scramble ? 1 : 0.35 + 0.65 * level;
        ctx.fillStyle = `hsla(221, 97%, ${scramble ? 45 : 54}%, ${alpha})`;
        ctx.fillText(char, x, y);
      }
    };

    const loop = (time: number) => {
      draw(time);
      if (visible) frame = requestAnimationFrame(loop);
    };

    if (reduceMotion) {
      draw(0);
    } else {
      frame = requestAnimationFrame(loop);
    }

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible && !reduceMotion) frame = requestAnimationFrame(loop);
    });
    intersectionObserver.observe(canvas);

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * width;
      pointer.y = ((event.clientY - rect.top) / rect.height) * height;
      if (reduceMotion) draw(0);
    };
    const onPointerLeave = () => {
      pointer.x = -999;
      pointer.y = -999;
      if (reduceMotion) draw(0);
    };
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    return () => {
      cancelAnimationFrame(frame);
      intersectionObserver.disconnect();
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <div aria-hidden='true' className={cx('w-full max-w-[300px]', className)}>
      <canvas ref={canvasRef} className='block h-auto w-full' />
    </div>
  );
};
