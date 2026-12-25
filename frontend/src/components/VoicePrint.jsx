import React, { useEffect, useRef } from "react";

const clamp = (n) => Math.min(1, Math.max(0, n));

// Each layer is a cross-section of the same sound wave. When the introduction
// scrolls away, the lines settle into three groups, one for each scoring axis.
function paint(ctx, width, height, tilt, progress) {
  ctx.clearRect(0, 0, width, height);
  const mid = height / 2;
  const ink = ctx.createLinearGradient(0, 0, width, 0);
  ink.addColorStop(0, "#b05e39");
  ink.addColorStop(0.27, "#ff874a");
  ink.addColorStop(0.5, "#ffb076");
  ink.addColorStop(0.64, "#ffe1b9");
  ink.addColorStop(0.84, "#ff8241");
  ink.addColorStop(1, "#c05b2b");

  ctx.strokeStyle = "#ffdcbf";
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  for (let x = 0; x < width; x += 9) {
    const tick = x % 90 === 0 ? 5 : 1.5;
    ctx.moveTo(x, mid - tick);
    ctx.lineTo(x, mid + tick);
  }
  ctx.stroke();

  ctx.strokeStyle = ink;
  const samples = Math.ceil(width / 2);
  const lengths = [0.85, 0.72, 0.79];
  for (let line = 0; line < 72; line++) {
    const depth = line / 71;
    const group = Math.floor(line / 24);
    const row = (group - 1) * 0.22 + ((line % 24) - 12) * 0.0018;
    const phase = depth * 3.8 + tilt * 0.7;
    const edge = Math.pow(Math.abs(depth * 2 - 1), 3);
    ctx.lineWidth = 0.65 + 0.55 * edge;
    ctx.globalAlpha = 0.24 + 0.57 * edge + 0.15 * progress;
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const u = t - 0.49 - 0.055 * Math.cos(phase);
      const envelope = Math.exp(-12 * u * u);
      const wave = Math.sin(23 * u + phase) * 0.26 + Math.sin(12 * u - phase * 0.65) * 0.16;
      const ripple = 0.045 * Math.sin(39 * u - 2 * phase);
      const signal = (wave + ripple) * envelope + 0.025 * Math.sin(17 * t + phase);
      const x = t + progress * (0.29 + t * (lengths[group] - 1.29));
      ctx.lineTo(x * width, mid + (signal * (1 - progress) + row * progress) * height);
    }
    ctx.stroke();
  }

  // A stable dusting of points, so redrawing on pointer movement never flickers.
  ctx.fillStyle = ink;
  for (let i = 1; i < 850; i++) {
    const t = (i * 0.618034) % 1;
    const distance = Math.sin(i * 123.74) * Math.cos(i * 19.13);
    const y = distance * (0.13 + 0.33 * Math.sin(Math.PI * t));
    const size = i % 23 ? 1 : 1.8;
    ctx.globalAlpha = (1 - progress) * (0.1 + 0.55 * (1 - Math.abs(distance)));
    ctx.fillRect(width * t, mid + y * height, size, size);
  }
  ctx.globalAlpha = 1;
}

export default function VoicePrint() {
  const canvas = useRef(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame, width, height;
    let tilt = motion.matches ? 0 : -0.9;
    let target = 0;
    let progress = 0;

    function render() {
      frame = null;
      tilt += (target - tilt) * 0.09;
      paint(ctx, width, height, tilt, progress);
      if (Math.abs(target - tilt) > 0.003) invalidate();
    }

    function invalidate() {
      if (frame == null) frame = requestAnimationFrame(render);
    }

    function onScroll() {
      const next = motion.matches || !height ? 0 : clamp((window.scrollY / height - 0.18) / 0.95);
      if (next === progress) return;
      progress = next;
      el.parentElement.style.setProperty("--reveal", clamp((next - 0.85) / 0.15));
      invalidate();
    }

    function resize() {
      width = el.clientWidth;
      height = el.clientHeight;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      el.width = width * scale;
      el.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      if (motion.matches) tilt = target = 0;
      onScroll();
      invalidate();
    }

    function steer(event) {
      if (motion.matches || progress === 1) return;
      target = event.type === "pointerleave" ? 0 : (event.offsetX / width - 0.5) * 2;
      invalidate();
    }

    resize();
    const observer = window.ResizeObserver && new ResizeObserver(resize);
    observer?.observe(el);
    motion.addEventListener?.("change", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("pointermove", steer);
    el.addEventListener("pointerleave", steer);
    return () => {
      observer?.disconnect();
      motion.removeEventListener?.("change", resize);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", steer);
      el.removeEventListener("pointerleave", steer);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="voice-print" aria-hidden="true">
      <canvas ref={canvas} />
      <div><span>Correctness</span><span>Clarity</span><span>Depth</span></div>
    </div>
  );
}
