export interface GoOptions {
  pane?: string;
  project?: string;
  instant?: boolean;
}

export interface Navigator {
  go(place: number, opts?: GoOptions): void;
  step(direction: 1 | -1): void;
  readonly current: number;
  onChange(cb: (place: number) => void): void;
  onScroll(cb: (position: number) => void): void;
}

const PROBE = 0.35;

/** `prepare` runs before each jump, so that the place already shows the wanted pane or project. */
export function createNavigator(prepare?: (place: number, opts: GoOptions) => void): Navigator {
  const sections = [...document.querySelectorAll<HTMLElement>('[data-place]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const changed: ((place: number) => void)[] = [];
  const scrolled: ((position: number) => void)[] = [];

  function measure(): { current: number; position: number } {
    const end = document.documentElement.scrollHeight - window.innerHeight;
    const y = window.scrollY;
    const spots = sections.map((el) => {
      const { top } = el.getBoundingClientRect();
      const at = y + top - parseFloat(getComputedStyle(el).scrollMarginTop);
      return { top, at: Math.min(end, Math.max(0, at)) };
    });
    let current = 0;
    let position = 0;
    spots.forEach(({ top, at }, place) => {
      if (top <= window.innerHeight * PROBE) current = place;
      if (y < at) return;
      const next = spots[place + 1];
      position = place + (next && next.at > at ? Math.min(1, (y - at) / (next.at - at)) : 0);
    });
    return { current, position };
  }

  function go(place: number, opts: GoOptions = {}): void {
    prepare?.(place, opts);
    sections[place]?.scrollIntoView({ behavior: opts.instant || reduced.matches ? 'instant' : 'smooth' });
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
      const place = measure().current + direction;
      if (sections[place]) go(place);
    },
    get current() {
      return measure().current;
    },
    onChange: (cb) => void changed.push(cb),
    onScroll: (cb) => void scrolled.push(cb),
  };
}
