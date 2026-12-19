import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as htmlToImage from 'html-to-image';
import { useAuth } from '../../contexts/AuthContext';
import headerLogo from '../../assets/header-logo.png';

const CERT_W = 1000;
const CERT_H = 686;
const PIXEL_RATIO = 2.5;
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

type ExportKind = 'pdf' | 'image';
type ButtonState = 'idle' | 'busy' | 'done' | 'error';

/* Certificate styles (ported from the provided design snippet). */
const CERT_CSS = `
.cs-sheet, .cs-sheet *, .cert, .cert * { box-sizing: border-box; }
.cs-sheet {
  display: flex; flex-direction: column; align-items: center;
  width: 100%; min-height: 100%; margin: 0 auto -24px;
  overflow: hidden; border-radius: 31px 31px 0 0;
  background: #f7f7f8; padding-bottom: 26px;
  border: 1px solid #e3e5e2; border-bottom: 0;
  box-shadow: 0 12px 32px rgba(15, 23, 42, .07);
  animation: cs-sheet-in .55s cubic-bezier(.22, 1, .36, 1) both;
  font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif;
  -webkit-font-smoothing: antialiased;
}
.cs-grabber { width: 38px; height: 5px; margin-top: 15px; flex: none; border-radius: 999px; background: #d9d9dc; }
.cs-title {
  margin: 19px 0 0; text-align: center;
  font-size: clamp(30px, 8.2vw, 37px); line-height: 1.15; font-weight: 700;
  letter-spacing: -0.045em; color: #101318;
}
.cs-cert-wrap { position: relative; margin-top: 42px; width: min(80%, 620px); flex: none; }
.cs-actions {
  position: absolute; left: 50%; bottom: -36px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 8px;
}
.cs-btn {
  display: inline-flex; align-items: center; gap: 5px;
  height: 32px; padding: 0 14px; border: 0; border-radius: 999px;
  background: #fff; color: #17191c; cursor: pointer;
  font: 700 17px/1 'Inter', system-ui, sans-serif; letter-spacing: -0.015em;
  box-shadow: 0 8px 18px rgba(24,34,54,.16), 0 2px 4px rgba(24,34,54,.10);
  transition: transform .2s ease-out, box-shadow .2s ease-out;
}
.cs-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 12px 24px rgba(24,34,54,.20), 0 3px 6px rgba(24,34,54,.12);
}
.cs-btn:active:not(:disabled) { transform: scale(.96); }
.cs-btn:disabled { cursor: default; }
.cs-btn:focus-visible { outline: 2px solid #17191c; outline-offset: 2px; }
.cs-btn svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.cs-btn .ic-idle { color: #5b5e62; }
.cs-btn .ic-busy { color: #55585c; animation: cs-spin 1s linear infinite; }
.cs-btn .ic-done { color: #1a9a5b; }
.cs-btn .ic-error { color: #c8382f; }
@keyframes cs-spin { to { transform: rotate(360deg); } }
@keyframes cs-sheet-in { from { transform: translateY(100%); } to { transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .cs-sheet { animation: none; } }
.cs-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.cs-coming { flex: 1 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; margin: 0; padding: 68px 0 36px; text-align: center; font-family: 'Inter', system-ui, sans-serif; font-size: clamp(40px, 11.5vw, 62px); font-weight: 900; line-height: 1.02; letter-spacing: -0.01em; color: #101318; }
.cs-coming-line { display: block; }
.cs-coming-o { display: inline-block; transform: scaleX(2.8); margin: 0 .5em; }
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
.cert-export-host { position: fixed; left: -12000px; top: 0; width: 1000px; height: 686px; overflow: hidden; pointer-events: none; z-index: -1; }
.cert-export-canvas { position: relative; width: 1000px; height: 686px; }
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

function stateIcon(state: ButtonState) {
  if (state === 'busy') return <svg className="ic-busy" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>;
  if (state === 'done') return <svg className="ic-done" viewBox="0 0 24 24" aria-hidden="true" style={{ strokeWidth: 2.8 }}><path d="M20 6 9 17l-5-5" /></svg>;
  if (state === 'error') return <svg className="ic-error" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" /><line x1="12" x2="12" y1="8" y2="12" /><line x1="12" x2="12.01" y1="16" y2="16" /></svg>;
  return <svg className="ic-idle" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14" /><path d="m19 12-7 7-7-7" /></svg>;
}

function fileBase(data: CertData): string {
  const slug = data.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = slug || 'course';
  return /certificate$/.test(base) ? base : `${base}-certificate`;
}

export default function CertificatePage() {
  const { profile, settings } = useAuth();
  const exportRef = useRef<HTMLDivElement | null>(null);
  const busyRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const [buttonStates, setButtonStates] = useState<Record<ExportKind, ButtonState>>({ pdf: 'idle', image: 'idle' });
  const [status, setStatus] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [visibleW, setVisibleW] = useState(VISIBLE_W);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => setVisibleW(Math.min(620, el.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => { timersRef.current.forEach((timer) => window.clearTimeout(timer)); }, []);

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

  const setButtonState = (kind: ExportKind, state: ButtonState) =>
    setButtonStates((current) => ({ ...current, [kind]: state }));
  const scheduleReset = (kind: ExportKind, delay: number) => {
    timersRef.current.push(window.setTimeout(() => setButtonState(kind, 'idle'), delay));
  };

  const renderPng = async (node: HTMLElement): Promise<string> => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const options = { pixelRatio: PIXEL_RATIO, cacheBust: false };
    try {
      return await htmlToImage.toPng(node, options);
    } catch {
      return await htmlToImage.toPng(node, options);
    }
  };

  const saveDataUrl = (url: string, name: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const run = async (kind: ExportKind) => {
    if (busyRef.current) return;
    const node = exportRef.current;
    if (!node) return;
    const label = kind === 'pdf' ? 'PDF' : 'Image';
    busyRef.current = true;
    setButtonState(kind, 'busy');
    setStatus(`Preparing ${label} download…`);
    try {
      const png = await renderPng(node);
      if (kind === 'pdf') {
        const { default: jsPDF } = await import('jspdf');
        const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [CERT_W, CERT_H], hotfixes: ['px_scaling'], compress: true });
        pdf.addImage(png, 'PNG', 0, 0, CERT_W, CERT_H, undefined, 'FAST');
        pdf.save(`${fileBase(data)}.pdf`);
      } else {
        saveDataUrl(png, `${fileBase(data)}.png`);
      }
      setButtonState(kind, 'done');
      setStatus(`Certificate downloaded as ${label}.`);
      scheduleReset(kind, 1800);
    } catch (err) {
      console.error(`Certificate export failed (${kind})`, err);
      setButtonState(kind, 'error');
      setStatus(`Sorry, the ${label} download failed. Please try again.`);
      scheduleReset(kind, 2600);
    } finally {
      busyRef.current = false;
    }
  };

  const anyBusy = buttonStates.pdf === 'busy' || buttonStates.image === 'busy';
  const visibleScale = visibleW / CERT_W;

  return (
    <section aria-label="Your certificate" className="h-full">
      <style>{CERT_CSS}</style>
      <div className="cs-sheet">
        <div className="cs-grabber" aria-hidden="true" />
        <h1 className="cs-title">Your certificate</h1>
        <div className="cs-cert-wrap" ref={wrapRef}>
          <div className="cert-root" style={{ width: visibleW, height: CERT_H * visibleScale }}>
            <div className="cert" style={{ transform: `scale(${visibleScale})`, transformOrigin: 'top left' }}>
              <CertificateArt data={data} uid="v" />
            </div>
          </div>
          <div className="cs-actions">
            {(['image'] as ExportKind[]).map((kind) => (
              <button
                key={kind}
                type="button"
                className="cs-btn"
                disabled={anyBusy}
                onClick={() => void run(kind)}
                aria-label={kind === 'pdf' ? 'Download certificate as PDF' : 'Download certificate as Image'}
              >
                {stateIcon(buttonStates[kind])}
                <span>{kind === 'pdf' ? 'PDF' : 'Image'}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="cs-coming">
          <span className="cs-coming-line">C<span className="cs-coming-o">O</span>MING</span>
          <span className="cs-coming-line">SO<span className="cs-coming-o">O</span>N</span>
        </p>
        <p className="cs-sr" role="status" aria-live="polite">{status}</p>
      </div>
      <div className="cert-export-host" aria-hidden="true">
        <div className="cert-export-canvas" ref={exportRef}>
          <div className="cert-root" style={{ width: CERT_W, height: CERT_H }}>
            <div className="cert">
              <CertificateArt data={data} uid="x" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
