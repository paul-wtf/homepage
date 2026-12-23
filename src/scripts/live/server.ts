import { ui } from '../../data/ui';
import { lang } from '../lang';
import { pct, sparkline, uptime } from './format';
import { latest, subscribe, type Server } from './status';

function render(root: HTMLElement, s: Server): void {
  const dl = document.createElement('dl');
  dl.className = 'stats';
  const pairs = [
    ['load', s.load1.toFixed(2)],
    ['cpu', pct(s.cpu_pct)],
    [ui[lang].live.memory, pct(s.mem_pct)],
    ['uptime', uptime(s.uptime_s)],
  ];
  for (const [label, value] of pairs) {
    const pair = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    pair.append(dt, dd);
    dl.append(pair);
  }
  const spark = sparkline(s.cpu_history);
  root.replaceChildren(dl, ...(spark ? [spark] : []));
}

function fillServer(): void {
  const root = document.querySelector<HTMLElement>('[data-server]');
  if (!root) return;
  const s = latest()?.server;
  root.hidden = !s;
  if (s) render(root, s);
}

subscribe(fillServer);
fillServer();
