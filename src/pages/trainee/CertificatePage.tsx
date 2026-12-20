import { useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import headerLogo from '../../assets/header-logo.png';

const CERT_W = 1000;
const CERT_H = 686;
const VISIBLE_W = 317;

interface CertData {
  recognitionLine1: string;
  recognitionLine2: string;
  date: string;
  title: string;
  courseLabel: string;
  course: string;
  scoreLabel: string;
  score: string;
  recipientName: string;
  recipientRole: string;
  signerName: string;
}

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
.cert p { margin: 0; }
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
.cert__head { display: flex; align-items: flex-start; justify-content: space-between; gap: 24px; }
.cert__recognition { font-size: 25px; line-height: 1.38; font-weight: 400; letter-spacing: -.006em; color: #62676c; }
.cert__issuer { font-weight: 500; color: #3f4347; }
.cert__date { padding-top: 5px; font-size: 14px; line-height: 1.2; font-weight: 500; letter-spacing: .085em; color: #62676c; white-space: nowrap; }
.cert__title-row { display: flex; align-items: flex-start; gap: 18px; margin-top: 20px; }
.cert__logo { flex: none; display: block; width: auto; height: 84px; }
.cert__title { margin-top: -10px; font-size: 73px; line-height: 1; font-weight: 700; letter-spacing: -.035em; color: #111418; }
.cert__stats { display: grid; grid-template-columns: 52% 48%; margin-top: 76px; }
.cert__label { font-size: 15px; line-height: 1.2; font-weight: 500; letter-spacing: .085em; color: #6a6f74; }
.cert__value { display: flex; align-items: center; gap: 12px; margin-top: 12px; min-height: 40px; }
.cert__badge { flex: none; display: block; width: 40px; height: 40px; }
.cert__course { font-size: 29px; line-height: 1.1; font-weight: 500; letter-spacing: -.012em; color: #17191d; }
.cert__score { font-size: 32px; line-height: 1.1; font-weight: 600; letter-spacing: -.02em; color: #17191d; padding-top: 2px; }
.cert__footer { position: absolute; left: 48px; right: 52px; bottom: 36px; display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }
.cert__recipient { font-size: 30px; line-height: 1.1; font-weight: 500; letter-spacing: -.012em; color: #17191d; }
.cert__role { margin-top: 10px; font-size: 12px; line-height: 1.2; font-weight: 500; letter-spacing: .085em; color: #6a6f74; }
.cert__sign { display: flex; flex-direction: column; align-items: flex-end; flex: none; }
.cert__signature { display: block; width: 170px; height: 85px; }
.cert__signer { margin-top: 2px; font-size: 13px; line-height: 1.2; font-weight: 500; letter-spacing: .1em; color: #6a6f74; }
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

function badgeSvg(uid: string): string {
  return '<svg viewBox="0 0 44 44" fill="none" aria-hidden="true" focusable="false" style="display:block;width:100%;height:100%">' +
    `<defs><linearGradient id="${uid}-badge" x1="8" y1="4" x2="36" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f9c766"/><stop offset="0.55" stop-color="#f2ab3f"/><stop offset="1" stop-color="#e8962a"/></linearGradient></defs>` +
    `<rect x="2" y="2" width="40" height="40" rx="11" fill="url(#${uid}-badge)"/>` +
    '<rect x="2.6" y="2.6" width="38.8" height="38.8" rx="10.4" stroke="rgba(255,255,255,0.45)" stroke-width="1.2"/>' +
    '<g stroke="#3a1c06" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M13.5 10.5 H30.5"/><path d="M13.5 33.5 H30.5"/>' +
    '<path d="M15.6 10.5 C15.6 16.6 19.6 19.6 22 22 C19.6 24.4 15.6 27.4 15.6 33.5"/>' +
    '<path d="M28.4 10.5 C28.4 16.6 24.4 19.6 22 22 C24.4 24.4 28.4 27.4 28.4 33.5"/>' +
    '<path d="M22 23.4 V27.2" stroke-width="2.2"/></g>' +
    '<path d="M17.8 30.8 C19.2 28.9 20.7 27.6 22 26.4 C23.3 27.6 24.8 28.9 26.2 30.8 Z" fill="#3a1c06"/></svg>';
}

const SIGNATURE_SVG =
  '<svg viewBox="0 0 180 96" fill="none" aria-hidden="true" focusable="false" style="display:block;width:100%;height:100%">' +
  '<g stroke="#1c2025" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M44 40 C36 24 52 12 74 10 C96 8 112 18 106 34 C100 52 72 68 34 82"/>' +
  '<path d="M30 62 C26 72 21 82 16 90"/>' +
  '<path d="M14 90 C34 80 52 72 66 64 C70 61 73 66 78 64 C82 62 84 60 88 62"/>' +
  '<path d="M86 74 C100 56 118 32 136 12 C139 9 141 12 138 17 C128 36 110 58 94 72"/>' +
  '<path d="M96 74 C110 66 122 58 132 56 C136 55 138 60 144 58 C152 56 160 54 170 56"/></g></svg>';

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const certDate = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

function initialVisibleW(): number {
  if (typeof window === 'undefined') return VISIBLE_W;
  return Math.min(620, Math.max(0, Math.floor((window.innerWidth - 2) * 0.8)));
}

function CertificateArt({ data, uid }: { data: CertData; uid: string }) {
  return (
    <>
      <div className="cert__frame" dangerouslySetInnerHTML={{ __html: frameSvg(uid) }} />
      <div className="cert__paper">
        <div className="cert__head">
          <p className="cert__recognition"><span className="cert__issuer">{data.recognitionLine1}</span><br />{data.recognitionLine2}</p>
          <p className="cert__date">{data.date}</p>
        </div>
        <div className="cert__title-row">
          <img
            className="cert__logo"
            src={headerLogo}
            alt=""
            draggable={false}
            onError={(event) => { event.currentTarget.style.display = 'none'; }}
          />
          <p className="cert__title">{data.title}</p>
        </div>
        <div className="cert__stats">
          <div>
            <p className="cert__label">{data.courseLabel}</p>
            <div className="cert__value">
              <span className="cert__badge" dangerouslySetInnerHTML={{ __html: badgeSvg(uid) }} />
              <p className="cert__course">{data.course}</p>
            </div>
          </div>
          <div>
            <p className="cert__label">{data.scoreLabel}</p>
            <div className="cert__value"><p className="cert__score">{data.score}</p></div>
          </div>
        </div>
        <div className="cert__footer">
          <div>
            <p className="cert__recipient">{data.recipientName}</p>
            {data.recipientRole ? <p className="cert__role">{data.recipientRole}</p> : null}
          </div>
          <div className="cert__sign">
            <span className="cert__signature" dangerouslySetInnerHTML={{ __html: SIGNATURE_SVG }} />
            <p className="cert__signer">— {data.signerName}</p>
          </div>
        </div>
      </div>
    </>
  );
}

export default function CertificatePage() {
  const { profile, settings } = useAuth();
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

  const data: CertData = {
    recognitionLine1: 'First Noble Step',
    recognitionLine2: 'in recognition of the completion of the study',
    date: certDate(new Date()),
    title: 'Certificate',
    courseLabel: 'UPCOMING COURSE',
    course: 'Coming Soon',
    scoreLabel: 'WITH AN AVERAGE TEST SCORE OF',
    score: '98%',
    recipientName: profile?.full_name || 'Student',
    recipientRole: '',
    signerName: settings?.admin_name || 'Muhammad Uneeb',
  };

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
              <CertificateArt data={data} uid="v" />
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
