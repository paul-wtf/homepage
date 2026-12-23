/** So many pixels lead on to the next place, and so many back again to the place before. */
const ENOUGH = 24;

export interface Swipe {
  /** A finger touches the page, which is at `place` and scrolled to `top`. */
  start(place: number, top: number): void;
  scrolled(top: number): void;
  /** The finger is gone. */
  end(): void;
  /** All places can be scrolled to again. */
  free(): void;
  readonly touching: boolean;
  /** Where the last swipe leads to, null after `free`. */
  readonly aim: number | null;
}

/**
 * One swipe is one place, which `scroll-snap-stop` alone does not guarantee: Chromium looks for the place to stop at
 * only after the first frame without the finger, and a fast swipe is past it by then. A short, slow one falls back.
 * So during a swipe the page can come to rest nowhere but at the place it leads to.
 */
export function createSwipe(places: HTMLElement[]): Swipe {
  let touching = false;
  let from = 0;
  let began = 0;
  /** The farthest from the start in the direction of the swipe. */
  let farthest = 0;
  let aim: number | null = null;
  let open = '';

  function allow(first: number, last: number): void {
    const now = `${first} ${last}`;
    if (now === open) return;
    open = now;
    places.forEach((place, i) => (place.style.scrollSnapAlign = i < first || i > last ? 'none' : ''));
  }

  function head(direction: number): void {
    aim = Math.max(0, Math.min(places.length - 1, from + direction));
    if (direction) allow(aim, aim);
    else allow(from - 1, from + 1);
  }

  return {
    start(place, top) {
      touching = true;
      from = place;
      began = top;
      farthest = 0;
      head(0);
    },
    scrolled(top) {
      if (!touching) return;
      const way = top - began;
      if (Math.abs(way) > Math.abs(farthest) || way * farthest < 0) farthest = way;
      const back = Math.abs(farthest - way) > ENOUGH;
      head(Math.abs(way) > ENOUGH && !back ? Math.sign(way) : 0);
    },
    end: () => void (touching = false),
    free() {
      touching = false;
      aim = null;
      allow(0, places.length - 1);
    },
    get touching() {
      return touching;
    },
    get aim() {
      return aim;
    },
  };
}
