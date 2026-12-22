export interface Navigator {
  go(place: number, opts?: { pane?: string; project?: string; instant?: boolean }): void;
  step(direction: 1 | -1): void;
  readonly current: number;
  onChange(cb: (place: number) => void): void;
  onScroll(cb: (position: number) => void): void;
}

const SECTIONS = ['#top', '#about', '#projects', '#tools', '#sidefacts', '[data-live-drawer]', '#contact'];
const HOMELAB = 5;
const PROBE = 0.35;

export function createNavigator(): Navigator {
  const sections = SECTIONS.map((s) => document.querySelector<HTMLElement>(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const changed: ((place: number) => void)[] = [];
  const scrolled: ((position: number) => void)[] = [];

  const visible = (place: number): boolean => !!sections[place]?.getClientRects().length;

  function measure(): { current: number; position: number } {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const y = window.scrollY;
    const spots = sections.flatMap((el, place) => {
      if (!el || !visible(place)) return [];
      const { top } = el.getBoundingClientRect();
      const at = y + top - parseFloat(getComputedStyle(el).scrollMarginTop);
      return [{ place, top, at: Math.min(end, Math.max(0, at)) }];
    });
    let current = 0;
    let position = 0;
    spots.forEach((spot, i) => {
      if (spot.top <= window.innerHeight * PROBE) current = spot.place;
      if (y < spot.at) return;
      const next = spots[i + 1];
      const part = next && next.at > spot.at ? Math.min(1, (y - spot.at) / (next.at - spot.at)) : 0;
      position = spot.place + part * ((next?.place ?? spot.place) - spot.place);
    });
    // The last section is too short to ever reach the probe line.
    if (end > 0 && y >= end - 2) current = sections.length - 1;
    return { current, position };
  }

  function go(place: number, opts: { instant?: boolean } = {}): void {
    let target = sections[place];
    if (place === HOMELAB) {
      if (visible(place)) target?.querySelector('details')?.setAttribute('open', '');
      else target = document.querySelector<HTMLElement>('#hardware');
    }
    target?.scrollIntoView({ behavior: opts.instant || reduced.matches ? 'instant' : 'smooth' });
  }

  let last = measure().current;
  let raf = 0;
  const update = () => {
    raf = 0;
    const { current, position } = measure();
    for (const cb of scrolled) cb(position);
    if (current === last) return;
    last = current;
    for (const cb of changed) cb(current);
  };
  const schedule = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule, { passive: true });

  return {
    go,
    step(direction) {
      let place = measure().current + direction;
      while (sections[place] && !visible(place)) place += direction;
      if (sections[place]) go(place);
    },
    get current() {
      return measure().current;
    },
    onChange: (cb) => void changed.push(cb),
    onScroll: (cb) => void scrolled.push(cb),
  };
}
