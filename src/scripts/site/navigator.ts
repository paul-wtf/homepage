import { createGesture, PAUSE_MS } from './gesture';
import { createSwipe } from './swipe';

export interface GoOptions {
  pane?: string;
  project?: string;
  instant?: boolean;
}

interface WindowMove {
  direction: 1 | -1;
  by: 'line' | 'page' | 'end';
  from: Element | null;
}

export interface KeyMove extends WindowMove {
  by: 'line' | 'page';
  repeat: boolean;
}

export interface Navigator {
  go(place: number, opts?: GoOptions): void;
  step(direction: 1 | -1): void;
  /** False when the browser should scroll what surrounds the focus instead. */
  press(move: KeyMove): boolean;
  /** False when no window around `from` has more to show at the current place. */
  scrollWindow(move: WindowMove): boolean;
  /** For a window that shows something else now. */
  endSlide(): void;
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

interface Slide {
  box: Element;
  to: number;
  at: number;
  /** Where the box was left. Anything else means that something else scrolls it. */
  shown: number;
  /** The part of the way from keys that have not moved the box yet. */
  fresh: number;
  /** The last key leads to the very end, wherever the box is by then. */
  toEnd: boolean;
}

const LINE_PX = 40;
const PAGE = 0.875;
/** The time in which a slide covers 63 % of the way that is left. */
const SLIDE_MS = 40;
/** The speed of a swipe outlives a new size and would take the page on. */
const COAST_MS = 400;
const OVERLAYS = 'dialog, [data-terminal], [data-lock]';

/** 480 ms to the next place, 700 ms at most. */
const flightTime = (places: number) => Math.min(700, 360 + 120 * places);

export function positionAt(scrollTop: number, tops: number[]): number {
  const place = tops.findLastIndex((top) => top <= scrollTop);
  if (place < 0) return 0;
  if (place === tops.length - 1) return place;
  return place + (scrollTop - tops[place]) / (tops[place + 1] - tops[place]);
}

const clampTop = (box: Element, top: number) => Math.max(0, Math.min(box.scrollHeight - box.clientHeight, top));

function findScrollable(
  from: Element | null,
  until: Element,
  direction: 1 | -1,
  topOf = (el: Element) => el.scrollTop
): Element | null {
  for (let el = from; el && el !== until; el = el.parentElement) {
    const room = direction > 0 ? el.scrollHeight - el.clientHeight - topOf(el) : topOf(el);
    if (room > 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  }
  return null;
}

export function createNavigator(view: HTMLElement): Navigator {
  const places = [...view.querySelectorAll<HTMLElement>('[data-place]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const print = matchMedia('print');
  const gesture = createGesture();
  const swipe = createSwipe(places);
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
  let slide: Slide | null = null;
  let position = measure();
  let last = current();
  let raf = 0;
  let tabbed = false;
  let wheeled = -Infinity;
  let coastsUntil = -Infinity;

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
    swipe.scrolled(view.scrollTop);
    if (!swipe.touching && isAtPlace()) {
      if (performance.now() < coastsUntil) schedule();
      else swipe.free();
    }
    announce();
  }

  const isAtPlace = () => Math.abs(places[current()].offsetTop - view.scrollTop) <= 1;

  /** Not while the page is enlarged, when a finger pans it, or with a second finger, which enlarges it. */
  function touch({ touches }: TouchEvent): void {
    if (snapping && !flight && touches.length === 1 && !isZoomed()) swipe.start(swipe.aim ?? current(), view.scrollTop);
    else swipe.free();
  }

  function touchMove(e: TouchEvent): void {
    if (!flight) return;
    land();
    touch(e);
  }

  function touchEnd({ touches }: TouchEvent): void {
    if (touches.length) return;
    swipe.end();
    schedule();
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
    swipe.free();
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

  /** Not left to the browser: Chromium drops a key between the last step of a smooth scroll and its scrollend. */
  function slideTo(box: Element, top: number, toEnd: boolean): void {
    const to = clampTop(box, top);
    if (reduced.matches) {
      box.scrollTo({ top: to, behavior: 'instant' });
      return;
    }
    if (slide?.box !== box) {
      const { scrollTop } = box;
      slide = { box, to: scrollTop, at: scrollTop, shown: scrollTop, fresh: 0, toEnd };
      runSlide(slide);
    }
    slide.fresh += to - slide.to;
    slide.to = to;
    slide.toEnd = toEnd;
  }

  function runSlide(own: Slide): void {
    const { box } = own;
    let before = 0;
    const frame = (now: number): void => {
      if (slide !== own) return;
      const giveWay = yieldSlide();
      if (giveWay && !own.fresh) return endSlide();
      // Writing now would cut the scroll of the browser short.
      if (!giveWay && before) {
        own.at += (own.to - own.at) * (1 - Math.exp((before - now) / SLIDE_MS));
        const done = Math.abs(own.to - own.at) < 0.5;
        box.scrollTop = done ? own.to : own.at;
        if (done) return endSlide();
        own.shown = box.scrollTop;
        own.fresh = 0;
      }
      before = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** When something else has scrolled the box, only the fresh keys go on, from where it is now. */
  function yieldSlide(): boolean {
    if (!slide) return false;
    const top = slide.box.scrollTop;
    if (Math.abs(top - slide.shown) < 1) return false;
    slide.at = slide.shown = top;
    if (!slide.toEnd || !slide.fresh) slide.to = clampTop(slide.box, top + slide.fresh);
    slide.fresh = slide.to - top;
    return true;
  }

  function endSlide(): void {
    slide = null;
  }

  function scrollWindow({ direction, by, from }: WindowMove): boolean {
    if (!snapping || !places[current()].contains(from)) return false;
    yieldSlide();
    const topOf = (el: Element) => (slide?.box === el ? slide.to : el.scrollTop);
    const box = findScrollable(from, view, direction, topOf);
    if (!box) return false;
    const way = { line: LINE_PX, page: box.clientHeight * PAGE, end: box.scrollHeight }[by];
    slideTo(box, topOf(box) + direction * way, by === 'end');
    return true;
  }

  function press({ direction, by, repeat, from }: KeyMove): boolean {
    if (snapping) {
      if (!scrollWindow({ direction, by, from }) && !repeat) step(direction);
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
    if (snapping && isZoomed()) return;
    const unit = [1, LINE_PX, view.clientHeight][e.deltaMode];
    const move = gesture.feed({
      delta: e.deltaY * unit,
      time: e.timeStamp,
      canScroll: snapping && !!findScrollable(from, view, e.deltaY > 0 ? 1 : -1),
    });
    const goesOn = e.timeStamp - wheeled < PAUSE_MS;
    wheeled = e.timeStamp;
    if (!snapping) {
      if (!flight) return;
      // The fading rest of a gesture from before the flight does not end it.
      if (!goesOn || move !== 'ignore') land();
      else if (e.cancelable) e.preventDefault();
      return;
    }
    if (move === 'inside') return;
    e.preventDefault();
    if (move !== 'ignore') step(move);
  }

  /** The place outlives a change of the layout, without snapping also the spot in it. */
  function keep(): void {
    if (print.matches) return;
    kept = size();
    const aim = swipe.touching ? null : swipe.aim;
    swipe.free();
    snapping = isSnapping();
    makeRoomToPan();
    const spot = flight || snapping ? (aim ?? last) : position;
    const place = Math.floor(spot);
    const top = places[place].offsetTop;
    const next = places[place + 1]?.offsetTop ?? top;
    land();
    view.scrollTo({ top: top + (spot - place) * (next - top), behavior: 'instant' });
    if (snapping && aim !== null) {
      swipe.hold(aim);
      coastsUntil = performance.now() + COAST_MS;
    }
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
  view.addEventListener('touchstart', touch, { passive: true });
  view.addEventListener('touchmove', touchMove, { passive: true });
  for (const type of ['touchend', 'touchcancel'] as const) view.addEventListener(type, touchEnd, { passive: true });
  document.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('keydown', (e) => (tabbed = e.key === 'Tab'), { capture: true });
  document.addEventListener('focusin', (e) => {
    if (!tabbed) return;
    tabbed = false;
    const floating = (e.target as Element).closest<HTMLElement>('[data-belongs-to]');
    const place = floating ? Number(floating.dataset.belongsTo) : placeOf(e.target);
    // Without snapping the browser scrolls there, but not for what floats over the page.
    if (place < 0 || !(snapping || floating)) return;
    if (place !== current()) go(place);
    // The browser has scrolled there already. Its scroll event comes later, maybe after the next Tab.
    else announce();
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
    scrollWindow,
    endSlide,
    get current() {
      return current();
    },
    beforeGo: (cb) => void going.push(cb),
    onChange: (cb) => void changed.push(cb),
    onScroll: (cb) => void scrolled.push(cb),
  };
}
