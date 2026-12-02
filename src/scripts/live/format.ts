import { ui, type Ui } from '../../data/ui';
import { lang } from '../lang';

const t = ui[lang].live;

const WMO: [number[], string, keyof Ui['live']['conditions']][] = [
  [[0], '☀︎', 'sunny'],
  [[1], '◐', 'mostlyClear'],
  [[2], '◐', 'partlyCloudy'],
  [[3], '☁︎', 'overcast'],
  [[45, 48], '≋', 'fog'],
  [[51, 53, 55], '☂︎', 'drizzle'],
  [[56, 57], '☂︎', 'freezingDrizzle'],
  [[61, 63], '☂︎', 'rain'],
  [[65], '☂︎', 'heavyRain'],
  [[66, 67], '☂︎', 'freezingRain'],
  [[80, 81, 82], '☂︎', 'showers'],
  [[71, 73, 77], '❄︎', 'snow'],
  [[75], '❄︎', 'heavySnow'],
  [[85, 86], '❄︎', 'snowShowers'],
  [[95], 'ϟ', 'thunderstorm'],
  [[96, 99], 'ϟ', 'hail'],
];

export function condition(code: number, isDay: boolean): { glyph: string; text: string } {
  if (code === 0 && !isDay) return { glyph: '☾', text: t.conditions.clearNight };
  const hit = WMO.find(([codes]) => codes.includes(code));
  return hit ? { glyph: hit[1], text: t.conditions[hit[2]] } : { glyph: '·', text: t.conditions.unknown };
}

export const pct = (n: number): string => `${n.toFixed(1)}%`;
export const deg = (n: number): string => `${Math.round(n)}°`;

export function uptime(s: number): string {
  const d = Math.floor(s / 86400);
  if (d > 0) return t.days(d);
  const h = Math.floor(s / 3600);
  return h > 0 ? t.hours(h) : t.minutes(Math.floor(s / 60));
}

export function sparkline(values: number[]): SVGSVGElement | null {
  if (values.length < 2) return null;
  const NS = 'http://www.w3.org/2000/svg';
  const top = Math.max(10, ...values) * 1.15;
  const step = 100 / (values.length - 1);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 32');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute(
    'points',
    values.map((v, i) => `${(i * step).toFixed(2)},${(31 - (v / top) * 30).toFixed(2)}`).join(' ')
  );
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', 'var(--subtext0)');
  line.setAttribute('stroke-width', '1.5');
  line.setAttribute('stroke-linejoin', 'round');
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(line);
  return svg;
}
