import { useEffect } from 'react';

let activeLocks = 0;
let restoreScroll: (() => void) | null = null;

function acquireScrollLock() {
  if (activeLocks === 0) {
    const html = document.documentElement;
    const body = document.body;
    const main = document.querySelector('main');
    const scrollY = window.scrollY;
    const saved = {
      htmlOverflow: html.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyWidth: body.style.width,
      bodyOverflow: body.style.overflow,
      bodyOverscroll: body.style.overscrollBehavior,
      mainOverflow: main instanceof HTMLElement ? main.style.overflow : '',
      mainOverscroll: main instanceof HTMLElement ? main.style.overscrollBehavior : '',
    };

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.overscrollBehavior = 'none';
    if (main instanceof HTMLElement) {
      main.style.overflow = 'hidden';
      main.style.overscrollBehavior = 'none';
    }

    restoreScroll = () => {
      html.style.overflow = saved.htmlOverflow;
      html.style.overscrollBehavior = saved.htmlOverscroll;
      body.style.position = saved.bodyPosition;
      body.style.top = saved.bodyTop;
      body.style.width = saved.bodyWidth;
      body.style.overflow = saved.bodyOverflow;
      body.style.overscrollBehavior = saved.bodyOverscroll;
      if (main instanceof HTMLElement) {
        main.style.overflow = saved.mainOverflow;
        main.style.overscrollBehavior = saved.mainOverscroll;
      }
      window.scrollTo(0, scrollY);
      restoreScroll = null;
    };
  }
  activeLocks += 1;

  return () => {
    activeLocks = Math.max(0, activeLocks - 1);
    if (activeLocks === 0) restoreScroll?.();
  };
}

export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    return acquireScrollLock();
  }, [active]);
}
