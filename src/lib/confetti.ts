/**
 * Tiny dependency-free confetti (canvas). Taya colours + a few gold "₱" coins.
 * Respects prefers-reduced-motion and cleans up after itself.
 */
export type ConfettiKind = "paid" | "celebrate";

const COLORS = ["#1F4D3A", "#C4553A", "#E3B341", "#6FA086", "#F5D5CA", "#EDC96A"];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rot: number;
  vr: number;
  wobble: number;
  shape: "rect" | "circle" | "peso";
  life: number;
}

function burst(x: number, y: number, count: number, baseAngle: number, spread: number, power: number): Particle[] {
  return Array.from({ length: count }, () => {
    const angle = baseAngle + (Math.random() - 0.5) * spread;
    const speed = power * (0.45 + Math.random() * 0.75);
    const r = Math.random();
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 7,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.4,
      wobble: Math.random() * Math.PI * 2,
      shape: r < 0.12 ? "peso" : r < 0.4 ? "circle" : "rect",
      life: 0,
    };
  });
}

export function fireConfetti(kind: ConfettiKind = "paid") {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const w = window.innerWidth;
  const h = window.innerHeight;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100%",
    height: "100%",
    pointerEvents: "none",
    zIndex: "9999",
  });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  document.body.appendChild(canvas);

  const up = -Math.PI / 2;
  const power = Math.min(24, Math.max(15, w / 50));
  let particles: Particle[] =
    kind === "celebrate"
      ? [
          ...burst(w * 0.1, h * 0.9, 90, up + 0.5, 0.9, power * 1.1),
          ...burst(w * 0.9, h * 0.9, 90, up - 0.5, 0.9, power * 1.1),
          ...burst(w * 0.5, h * 0.55, 80, up, 2.4, power * 0.8),
        ]
      : burst(w * 0.5, h * 0.65, 110, up, 1.6, power);

  const GRAVITY = 0.42;
  const MAX_LIFE = kind === "celebrate" ? 220 : 170;
  let last = performance.now();
  let raf = 0;

  function frame(now: number) {
    const dt = Math.min((now - last) / 16.667, 2.5); // normalise to 60fps
    last = now;
    ctx!.clearRect(0, 0, w, h);

    particles = particles.filter((p) => p.life < MAX_LIFE && p.y < h + 40);
    for (const p of particles) {
      p.life += dt;
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.wobble += 0.15 * dt;

      const fade = Math.min(1, (MAX_LIFE - p.life) / 40);
      ctx!.save();
      ctx!.globalAlpha = Math.max(0, fade);
      ctx!.translate(p.x, p.y);
      ctx!.rotate(p.rot);
      ctx!.fillStyle = p.color;
      if (p.shape === "rect") {
        ctx!.scale(1, Math.cos(p.wobble)); // flutter
        ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      } else if (p.shape === "circle") {
        ctx!.beginPath();
        ctx!.arc(0, 0, p.size / 2.4, 0, Math.PI * 2);
        ctx!.fill();
      } else {
        ctx!.fillStyle = "#E3B341";
        ctx!.beginPath();
        ctx!.arc(0, 0, p.size * 0.95, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.fillStyle = "#1F4D3A";
        ctx!.font = `bold ${Math.round(p.size * 1.3)}px system-ui, sans-serif`;
        ctx!.textAlign = "center";
        ctx!.textBaseline = "middle";
        ctx!.fillText("₱", 0, 1);
      }
      ctx!.restore();
    }

    if (particles.length > 0) raf = requestAnimationFrame(frame);
    else canvas.remove();
  }
  raf = requestAnimationFrame(frame);

  // Safety net: never leave a canvas behind.
  setTimeout(() => {
    cancelAnimationFrame(raf);
    canvas.remove();
  }, 6000);
}
