'use client';

import { useEffect, useRef, useState } from 'react';

// Adapted from Lucian UX/UI Prompt #378 · MIT License (c) 2026 Seokwoooo.
// https://lucianlabs.dev/uxui-prompt/#378
const WORDS = ['DUYỆT ĐƠN NHANH', 'ĐÚNG QUY TRÌNH', 'RÕ TIẾN ĐỘ'];

export default function ParticleHeading() {
  const heading = useRef<HTMLHeadingElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const advance = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false),
    [word, setWord] = useState(0);
  useEffect(() => {
    const el = heading.current,
      cv = canvas.current;
    if (!el || !cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    type Particle = { x: number; y: number; tx: number; ty: number; vx: number; vy: number };
    let particles: Particle[] = [],
      width = 0,
      height = 0,
      raf = 0,
      last = 0,
      wordIndex = 0;
    let visible = true,
      disposed = false;
    let pointer: { x: number; y: number } | null = null;
    const paint = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(220, 242, 255, 0.8)';
      ctx.shadowBlur = 2;
      ctx.beginPath();
      for (const p of particles) {
        ctx.moveTo(p.x + 1.72, p.y);
        ctx.arc(p.x, p.y, 1.72, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    };
    const draw = (now: number) => {
      raf = 0;
      if (disposed || !visible || document.hidden || media.matches) return;
      const dt = Math.min(0.025, Math.max(0.001, (now - last) / 1000));
      last = now;
      let energy = 0;
      for (const p of particles) {
        let ax = (p.tx - p.x) * 42 - p.vx * 10,
          ay = (p.ty - p.y) * 42 - p.vy * 10;
        if (pointer) {
          const dx = p.x - pointer.x,
            dy = p.y - pointer.y,
            d = Math.hypot(dx, dy);
          if (d < 72 && d > 0.1) {
            const f = (1 - d / 72) * 750;
            ax += (dx / d) * f;
            ay += (dy / d) * f;
          }
        }
        p.vx += ax * dt;
        p.vy += ay * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        energy += Math.abs(p.vx) + Math.abs(p.vy);
      }
      paint();
      if (energy > 1 || pointer) raf = requestAnimationFrame(draw);
    };
    const run = () => {
      if (!raf && visible && !document.hidden && !media.matches && !disposed) {
        last = performance.now();
        raf = requestAnimationFrame(draw);
      }
    };
    const build = () => {
      if (disposed) return;
      const rect = el.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      if (!width || !height) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(width * dpr);
      cv.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mask = document.createElement('canvas');
      mask.width = Math.ceil(width);
      mask.height = Math.ceil(height);
      const pen = mask.getContext('2d', { willReadFrequently: true });
      if (!pen) return;
      const style = getComputedStyle(el);
      let size = parseFloat(style.fontSize);
      pen.fillStyle = '#fff';
      pen.font = `700 ${size}px ${style.fontFamily}`;
      const measured = pen.measureText(WORDS[wordIndex]).width;
      if (measured > width - 64) size *= (width - 64) / measured;
      pen.font = `700 ${size}px ${style.fontFamily}`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(WORDS[wordIndex], width / 2, height / 2, width - 32);
      const data = pen.getImageData(0, 0, mask.width, mask.height).data,
        points: { x: number; y: number }[] = [];
      for (let y = 4; y < height - 4; y += 3)
        for (let x = 4; x < width - 4; x += 3)
          if (data[(y * mask.width + x) * 4 + 3] > 120) points.push({ x, y });
      for (let i = points.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [points[i], points[j]] = [points[j], points[i]];
      }
      const old = particles;
      particles = points.map((p, i) => ({
        x: media.matches ? p.x : (old[i % old.length]?.x ?? Math.random() * width),
        y: media.matches ? p.y : (old[i % old.length]?.y ?? Math.random() * height),
        tx: p.x,
        ty: p.y,
        vx: media.matches ? 0 : (Math.random() - 0.5) * 100,
        vy: media.matches ? 0 : (Math.random() - 0.5) * 100,
      }));
      paint();
      setReady(particles.length > 0);
      run();
    };
    advance.current = () => {
      wordIndex = (wordIndex + 1) % WORDS.length;
      setWord(wordIndex);
      pointer = null;
      build();
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
      run();
    };
    const leave = () => {
      pointer = null;
      run();
    };
    const visibility = () => {
      if (!document.hidden) run();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) run();
    });
    observer.observe(el);
    const resize = new ResizeObserver(build);
    resize.observe(el);
    void document.fonts
      .load(`700 116px ${getComputedStyle(el).fontFamily}`, WORDS.join(' '))
      .then(() => {
        if (!disposed) build();
      });
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    document.addEventListener('visibilitychange', visibility);
    media.addEventListener('change', build);
    return () => {
      disposed = true;
      advance.current = () => {};
      cancelAnimationFrame(raf);
      observer.disconnect();
      resize.disconnect();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      document.removeEventListener('visibilitychange', visibility);
      media.removeEventListener('change', build);
    };
  }, []);
  return (
    <div className="lp-particle-block">
      <h1 ref={heading} className={`lp-particle-heading ${ready ? 'particles-ready' : ''}`}>
        <button
          type="button"
          className="lp-particle-trigger"
          onClick={() => advance.current()}
          aria-label={`${WORDS[word]}. Nhấn để đổi thông điệp`}
        >
          <span className="lp-particle-text">{WORDS[word]}</span>
          <canvas ref={canvas} aria-hidden="true" />
        </button>
      </h1>
      <div className="lp-particle-caption">
        <span aria-hidden="true">
          {WORDS.map((text, i) => (
            <i className={word === i ? 'active' : ''} key={text} />
          ))}
        </span>
      </div>
      <span className="lp-sr-only" aria-live="polite">
        {WORDS[word]}
      </span>
    </div>
  );
}
