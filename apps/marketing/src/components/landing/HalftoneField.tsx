'use client';

import { useEffect, useRef } from 'react';
import { cx } from '@/lib/utils';

const SPACING = 12;
const MAX_RADIUS = 2.3;
const POINTER_RADIUS = 140;

// Base dot gray and brand blue (hsl(221 97% 54%)) as RGB.
const GRAY = [128, 134, 146] as const;
const BLUE = [24, 96, 251] as const;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * A halftone dot field shaped like a horizon: dots swell and shrink with a slow
 * wave, and a blue highlight drifts through them (or follows the pointer).
 */
export const HalftoneField = ({ className }: { className?: string }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    const pointer = { x: 0, y: 0, active: false, weight: 0 };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (time: number) => {
      const t = time / 1000;
      ctx.clearRect(0, 0, width, height);

      // Without a pointer, the highlight wanders along a slow Lissajous path.
      pointer.weight += ((pointer.active ? 1 : 0) - pointer.weight) * 0.08;
      const wanderX = width * (0.5 + 0.4 * Math.sin(t * 0.23));
      const wanderY = height * (0.32 + 0.14 * Math.sin(t * 0.41 + 1.3));
      const fx = wanderX + (pointer.x - wanderX) * pointer.weight;
      const fy = wanderY + (pointer.y - wanderY) * pointer.weight;

      const cols = Math.ceil(width / SPACING) + 1;
      const rows = Math.ceil(height / SPACING) + 1;
      const offsetX = (width - (cols - 1) * SPACING) / 2;

      for (let r = 0; r < rows; r++) {
        const y = r * SPACING + SPACING / 2;
        const v = y / height;
        for (let c = 0; c < cols; c++) {
          const x = offsetX + c * SPACING;
          const u = (x - width / 2) / (width / 2);

          // Curved top edge (higher in the middle), soft bottom and side fades.
          const horizon = 0.02 + 0.36 * u * u;
          const shape =
            smoothstep(horizon, horizon + 0.22, v) *
            (1 - smoothstep(0.82, 1, Math.abs(u))) *
            (1 - smoothstep(0.86, 1.02, v));
          if (shape < 0.02) continue;

          const wave =
            0.5 +
            0.25 * Math.sin(x * 0.011 + t * 0.7) * Math.cos(y * 0.035 - t * 0.5) +
            0.25 * Math.sin((x + y) * 0.006 - t * 0.35);

          const dx = x - fx;
          const dy = (y - fy) * 1.6;
          const near = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / POINTER_RADIUS);
          const glow = near * near;

          const radius = MAX_RADIUS * shape * (0.4 + 0.6 * wave) + glow * 1.6;
          const alpha = Math.min(1, 0.3 + 0.7 * shape) * (0.6 + 0.4 * wave) + glow * 0.5;
          const red = Math.round(GRAY[0] + (BLUE[0] - GRAY[0]) * glow);
          const green = Math.round(GRAY[1] + (BLUE[1] - GRAY[1]) * glow);
          const blue = Math.round(GRAY[2] + (BLUE[2] - GRAY[2]) * glow);

          ctx.fillStyle = `rgba(${red},${green},${blue},${Math.min(1, alpha)})`;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.35, radius), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const loop = (time: number) => {
      draw(time);
      if (visible) frame = requestAnimationFrame(loop);
    };

    resize();
    if (reduceMotion) {
      draw(0);
    } else {
      frame = requestAnimationFrame(loop);
    }

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw(0);
    });
    resizeObserver.observe(canvas);

    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible && !reduceMotion) frame = requestAnimationFrame(loop);
    });
    intersectionObserver.observe(canvas);

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = event.clientX - rect.left;
      pointer.y = event.clientY - rect.top;
      pointer.active =
        pointer.x >= 0 && pointer.x <= rect.width && pointer.y >= 0 && pointer.y <= rect.height;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return (
    <div aria-hidden='true' className={cx('size-full', className)}>
      <canvas ref={canvasRef} className='block size-full' />
    </div>
  );
};
