import { useLayoutEffect, useRef, useState } from 'react';
import certBlurred from '../../assets/cert-blurred.jpg';

const CERT_W = 1000;
const CERT_H = 686;
const VISIBLE_W = 317;

/* Certificate styles (ported from the provided design snippet). */
const CERT_CSS = `
.cs-sheet, .cs-sheet *, .cert, .cert * { box-sizing: border-box; }
/* z-index stays below app chrome (header 30, burger drawer 50) so burger + bell remain tappable. */
.cs-sheet {
  position: fixed; left: 0; right: 0; bottom: 0; top: clamp(100px, 15dvh, 120px); z-index: 20;
  display: flex; flex-direction: column; align-items: center;
  overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain;
  border-radius: 40px 40px 0 0;
  background: #f8f8f8; padding-bottom: calc(26px + env(safe-area-inset-bottom, 0px));
  border: 1px solid #e3e5e2; border-bottom: 0;
  box-shadow: 0 -10px 40px rgba(0, 0, 0, 0.15);
  /* Transform-only rise (compositor-friendly), no delay, ease settles at zero velocity. */
  animation: cs-sheet-in .55s cubic-bezier(.25,.1,.25,1) both;
  font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.cs-backdrop { position: fixed; inset: 0; z-index: 10; background: rgba(100, 116, 139, 0.6); }
@keyframes cs-sheet-in {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .cs-sheet { animation: none; }
}
.cs-grabber { width: 38px; height: 5px; margin-top: 15px; flex: none; border-radius: 999px; background: #d9d9dc; }
.cs-title {
  flex: none; margin: 19px 0 0; text-align: center;
  font-size: clamp(30px, 8.2vw, 37px); line-height: 1.15; font-weight: 700;
  letter-spacing: -0.045em; color: #0f1419;
}
.cs-cert-wrap { position: relative; margin-top: 42px; width: min(80%, 620px); flex: none; }
.cs-coming { flex: 1 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; margin: 0; padding: 68px 0 36px; text-align: center; font-family: 'Anton', 'Inter', sans-serif; font-size: clamp(54px, 15.5vw, 88px); font-weight: 400; line-height: 1.04; letter-spacing: .01em; color: #0f1419; }
.cs-coming-line { display: block; }
.cert-root {
  position: relative; flex: none;
  box-shadow: 0 34px 84px -18px rgba(14,20,30,.46), 0 12px 26px -8px rgba(14,20,30,.22);
}
.cert {
  position: relative; width: 1000px; height: 686px;
  font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  color: #14171b; font-kerning: normal; text-rendering: geometricPrecision;
  -webkit-font-smoothing: antialiased; user-select: none;
}
.cert__frame { position: absolute; inset: 0; }
.cert__paper {
  position: absolute; inset: 62px; padding: 52px 52px 0 48px; overflow: hidden;
  background:
    radial-gradient(120% 95% at 82% -4%, rgba(255,255,255,.46) 0%, rgba(255,255,255,0) 58%),
    linear-gradient(168deg, #e3e7ea 0%, #dee2e5 34%, #d3d7da 68%, #c6cacd 100%);
  box-shadow:
    inset 0 0 0 1px rgba(255,255,255,.5),
    inset 0 7px 16px rgba(9,13,19,.26),
    inset 0 -5px 12px rgba(9,13,19,.12);
}
.cert__blurimg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block; }
`;

/* Metallic frame: concentric trapezoid rings with per-side linear gradients. */
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

const RINGS: Array<{ o: number; i: number; s: Record<Side, string[]> }> = [
  { o: 0, i: 5, s: { top: ['#686d73', '#454a50'], right: ['#9aa0a6', '#666b71'], bottom: ['#5f646a', '#363b41'], left: ['#5c6167', '#3d4248'] } },
  { o: 5, i: 24, s: { top: ['#2c3136', '#1f2429'], right: ['#1b2025', '#282d32'], bottom: ['#282d32', '#181d22'], left: ['#34393e', '#262b30'] } },
  { o: 24, i: 46, s: { top: ['#282d32', '#63686e', '#21262b'], right: ['#1b2025', '#43484e', '#161b20'], bottom: ['#191e23', '#51565c', '#24292e'], left: ['#292e33', '#767b81', '#21262b'] } },
  { o: 46, i: 62, s: { top: ['#171b1f', '#080b0e'], right: ['#262b30', '#111519'], bottom: ['#2e3338', '#15191d'], left: ['#1a1e22', '#0a0d10'] } },
];

function vec(side: Side, o: number, i: number): [number, number, number, number] {
  if (side === 'top') return [0, o, 0, i];
  if (side === 'bottom') return [0, CERT_H - o, 0, CERT_H - i];
  if (side === 'left') return [o, 0, i, 0];
  return [CERT_W - o, 0, CERT_W - i, 0];
}

function trap(side: Side, a: number, b: number): string {
  if (side === 'top') return `${a},${a} ${CERT_W - a},${a} ${CERT_W - b},${b} ${b},${b}`;
  if (side === 'right') return `${CERT_W - a},${a} ${CERT_W - a},${CERT_H - a} ${CERT_W - b},${CERT_H - b} ${CERT_W - b},${b}`;
  if (side === 'bottom') return `${CERT_W - a},${CERT_H - a} ${a},${CERT_H - a} ${a},${CERT_H - b} ${b},${CERT_H - b}`;
  return `${a},${CERT_H - a} ${a},${a} ${b},${b} ${b},${CERT_H - b}`;
}

function frameSvg(uid: string): string {
  let defs = '';
  let polys = '';
  RINGS.forEach((ring, ringIndex) => {
    SIDES.forEach((side) => {
      const v = vec(side, ring.o, ring.i);
      const stops = ring.s[side];
      const id = `${uid}-f${ringIndex}-${side}`;
      defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${v[0]}" y1="${v[1]}" x2="${v[2]}" y2="${v[3]}">` +
        stops.map((color, k) => `<stop offset="${(k / (stops.length - 1)) * 100}%" stop-color="${color}"/>`).join('') +
        '</linearGradient>';
      polys += `<polygon points="${trap(side, ring.o, ring.i)}" fill="url(#${id})"/>`;
    });
  });
  return `<svg viewBox="0 0 ${CERT_W} ${CERT_H}" preserveAspectRatio="none" aria-hidden="true" focusable="false" style="display:block;width:100%;height:100%"><defs>${defs}</defs>${polys}</svg>`;
}

function initialVisibleW(): number {
  if (typeof window === 'undefined') return VISIBLE_W;
  return Math.min(620, Math.max(0, Math.floor((window.innerWidth - 2) * 0.8)));
}

function CertificateArt({ uid }: { uid: string }) {
  return (
    <>
      <div className="cert__frame" dangerouslySetInnerHTML={{ __html: frameSvg(uid) }} />
      <div className="cert__paper">
        <img className="cert__blurimg" src={certBlurred} alt="" draggable={false} />
      </div>
    </>
  );
}

export default function CertificatePage() {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [visibleW, setVisibleW] = useState(initialVisibleW);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setVisibleW(Math.min(620, el.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);


  const visibleScale = visibleW / CERT_W;

  return (
    <section aria-label="Your certificate">
      <style>{CERT_CSS}</style>
      <div className="cs-backdrop" aria-hidden="true" />
      <div className="cs-sheet">
        <div className="cs-grabber" aria-hidden="true" />
        <h1 className="cs-title">Your certificate</h1>
        <div className="cs-cert-wrap" ref={wrapRef}>
          <div className="cert-root" style={{ width: visibleW, height: CERT_H * visibleScale }}>
            <div className="cert" style={{ transform: `scale(${visibleScale})`, transformOrigin: 'top left' }}>
              <CertificateArt uid="v" />
            </div>
          </div>
        </div>
        <p className="cs-coming">
          <span className="cs-coming-line">COMING</span>
          <span className="cs-coming-line">SOON</span>
        </p>
      </div>
    </section>
  );
}
