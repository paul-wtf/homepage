import { createGesture } from './gesture';

export interface GoOptions {
  pane?: string;
  project?: string;
  instant?: boolean;
}

export interface KeyMove {
  direction: 1 | -1;
  by: 'line' | 'page';
  repeat: boolean;
  from: Element | null;
}

export interface Navigator {
  go(place: number, opts?: GoOptions): void;
  step(direction: 1 | -1): void;
  /** False when the browser should scroll what surrounds the focus instead. */
  press(move: KeyMove): boolean;
  /** Whether a window around `from` has more to show at the current place. */
  hasMore(from: Element | null, direction: 1 | -1): boolean;
  /** While moving, the place it leads to. */
  readonly current: number;
  /** Runs before each jump, so that the place can show the wanted pane or project. */
  beforeGo(cb: (place: number, opts: GoOptions) => void): void;
  onChange(cb: (place: number) => void): void;
  onScroll(cb: (position: number) => void): void;
}

interface Flight {
  to: number;
  frame: number;
  /** Pixels per millisecond. */
  speed: number;
}

const LINE_PX = 40;
const PAGE = 0.875;
const OVERLAYS = 'dialog, [data-terminal], [data-lock]';

/** 480 ms to the next place, 700 ms at most. */
const flightTime = (places: number) => Math.min(700, 360 + 120 * places);

export function positionAt(scrollTop: number, tops: number[]): number {
  const place = tops.findLastIndex((top) => top <= scrollTop);
  if (place < 0) return 0;
  if (place === tops.length - 1) return place;
  return place + (scrollTop - tops[place]) / (tops[place + 1] - tops[place]);
}

function canScroll(from: Element | null, until: Element, direction: 1 | -1): boolean {
  for (let el = from; el && el !== until; el = el.parentElement) {
    const room = direction > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
    if (room > 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}

export function createNavigator(view: HTMLElement): Navigator {
  const places = [...view.querySelectorAll<HTMLElement>('[data-place]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const print = matchMedia('print');
  const gesture = createGesture();
  const going: ((place: number, opts: GoOptions) => void)[] = [];
  const changed: ((place: number) => void)[] = [];
  const scrolled: ((position: number) => void)[] = [];

  const isSnapping = () => getComputedStyle(places[0]).scrollSnapAlign !== 'none';
  const measure = () => positionAt(view.scrollTop, places.map((el) => el.offsetTop));
  const placeOf = (el: EventTarget | null) => places.findIndex((place) => place.contains(el as Node));
  // With a margin, because a rounded scale just above 1 would lock the page.
  const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
  const size = () => `${view.clientWidth} ${view.clientHeight}`;

  let kept = size();
  let snapping = isSnapping();
  let flight: Flight | null = null;
  let position = measure();
  let last = current();
  let raf = 0;
  let tabbed = false;

  function current(): number {
    if (flight) return flight.to;
    const middle = view.scrollTop + view.clientHeight / 2;
    return Math.max(0, places.findLastIndex((el) => el.offsetTop <= middle));
  }

  function announce(): void {
    const now = current();
    if (now === last) return;
    last = now;
    for (const cb of changed) cb(now);
  }

  function update(): void {
    raf = 0;
    if (print.matches) return;
    // A new size moves the scroll position too, and its scroll event can come before the observer.
    resized();
    const now = measure();
    if (now !== position) {
      position = now;
      for (const cb of scrolled) cb(position);
    }
    announce();
  }

  function schedule(): void {
    if (!raf) raf = requestAnimationFrame(update);
  }

  function land(): void {
    if (!flight) return;
    cancelAnimationFrame(flight.frame);
    flight = null;
    view.style.scrollSnapType = '';
  }

  /** Browsers take longer the further it is, over a second for all places. Snapping would fight each frame. */
  function fly(to: number): void {
    const from = view.scrollTop;
    const way = places[to].offsetTop - from;
    const time = flightTime(Math.abs(to - measure()));
    const limit = (3 * Math.abs(way)) / time;
    const start = Math.min(limit, Math.max(-limit, flight?.speed ?? 0));
    land();
    if (!way) return;
    view.style.scrollSnapType = 'none';
    let began = 0;
    const frame = (now: number): void => {
      began ||= now;
      const t = Math.min(1, (now - began) / time);
      view.scrollTop = from + way * t * t * (3 - 2 * t) + start * time * t * (1 - t) ** 2;
      if (t === 1) return land();
      flight!.speed = (way / time) * 6 * t * (1 - t) + start * (1 - t) * (1 - 3 * t);
      flight!.frame = requestAnimationFrame(frame);
    };
    flight = { to, speed: start, frame: requestAnimationFrame(frame) };
  }

  function go(place: number, opts: GoOptions = {}): void {
    if (!places[place]) return;
    for (const cb of going) cb(place, opts);
    if (opts.instant || reduced.matches) {
      land();
      view.scrollTo({ top: places[place].offsetTop, behavior: 'instant' });
    } else {
      fly(place);
    }
    announce();
    schedule();
  }

  function step(direction: 1 | -1): void {
    go(current() + direction);
  }

  function hasMore(from: Element | null, direction: 1 | -1): boolean {
    return snapping && places[current()].contains(from) && canScroll(from, view, direction);
  }

  function press({ direction, by, repeat, from }: KeyMove): boolean {
    if (snapping) {
      if (hasMore(from, direction)) return false;
      if (!repeat) step(direction);
      return true;
    }
    if (view.contains(from)) return false;
    view.scrollBy({
      top: direction * (by === 'page' ? view.clientHeight * PAGE : LINE_PX),
      behavior: repeat || reduced.matches ? 'instant' : 'smooth',
    });
    return true;
  }

  function onWheel(e: WheelEvent): void {
    const from = e.target as Element;
    if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || from.closest(OVERLAYS)) return;
    if (!snapping) return land();
    if (isZoomed()) return;
    const unit = [1, LINE_PX, view.clientHeight][e.deltaMode];
    const move = gesture.feed({
      delta: e.deltaY * unit,
      time: e.timeStamp,
      canScroll: canScroll(from, view, e.deltaY > 0 ? 1 : -1),
    });
    if (move === 'inside') return;
    e.preventDefault();
    if (move !== 'ignore') step(move);
  }

  /** The place outlives a change of the layout, without snapping also the spot in it. */
  function keep(): void {
    if (print.matches) return;
    kept = size();
    snapping = isSnapping();
    makeRoomToPan();
    const spot = flight || snapping ? last : position;
    const place = Math.floor(spot);
    const top = places[place].offsetTop;
    const next = places[place + 1]?.offsetTop ?? top;
    land();
    view.scrollTo({ top: top + (spot - place) * (next - top), behavior: 'instant' });
    schedule();
  }

  function resized(): void {
    if (size() !== kept) keep();
  }

  /** The browser pans an enlarged page only where nothing below takes the scroll. */
  function makeRoomToPan(): void {
    view.style.overflowY = snapping && isZoomed() ? 'hidden' : '';
  }

  view.addEventListener('scroll', schedule, { passive: true });
  view.addEventListener('touchmove', land, { passive: true });
  document.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('keydown', (e) => (tabbed = e.key === 'Tab'), { capture: true });
  document.addEventListener('focusin', (e) => {
    const place = tabbed && snapping ? placeOf(e.target) : -1;
    tabbed = false;
    if (place >= 0 && place !== current()) go(place);
  });
  view.addEventListener('beforematch', (e) => {
    if (snapping) go(placeOf(e.target), { instant: true });
  });
  print.addEventListener('change', keep);
  new ResizeObserver(resized).observe(view);
  window.visualViewport?.addEventListener('resize', makeRoomToPan);
  makeRoomToPan();

  return {
    go,
    step,
    press,
    hasMore,
    get current() {
      return current();
    },
    beforeGo: (cb) => void going.push(cb),
    onChange: (cb) => void changed.push(cb),
    onScroll: (cb) => void scrolled.push(cb),
  };
}
