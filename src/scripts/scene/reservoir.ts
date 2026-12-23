import { Group, type Vector3 } from 'three';
import { PLACES } from '../../data/places';
import { mix, moveDots, type Kit, type Part } from './kit';
import { GAS, gasTop } from './terrain';

/** The last place from which the reservoir is not in the picture. */
const ABOVE = PLACES.indexOf('homelab') - 1;

/** Half the width in which gas rises. Further out the layer gets too thin. */
const REACH = 52;

export function buildReservoir(k: Kit): Part {
  const group = new Group();
  const pores = Array.from({ length: k.small ? 260 : 520 }, () => {
    const x = GAS.x + (k.random() * 2 - 1) * REACH;
    return {
      x,
      top: Math.max(GAS.water + 1, gasTop(x) - 1.2),
      start: k.random(),
      speed: 0.02 + k.random() * 0.05,
      swing: k.random() * 6,
    };
  });
  let time = 0;
  const rise = (i: number, at: Vector3) => {
    const { x, top, start, speed, swing } = pores[i];
    at.set(x + Math.sin(time * 0.6 + swing) * 0.35, mix(GAS.water + 0.6, top, (start + time * speed) % 1), 0.6);
  };
  const gas = k.dots(pores.length, rise, '#94e2d5', 1.5, 0.85);
  k.tint(gas.material, 'teal');
  group.add(gas);

  return {
    group,
    tick(dt, position) {
      time += dt;
      if (position > ABOVE) moveDots(gas, rise);
    },
  };
}
