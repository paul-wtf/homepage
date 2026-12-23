export const PLACES = ['start', 'about', 'projects', 'setup', 'sidefacts', 'homelab', 'contact'] as const;
export type PlaceId = (typeof PLACES)[number];
export const PANES = { setup: ['hardware', 'tools'], sidefacts: ['car', 'pax', 'cats', 'music'] } as const;
export type PaneId = (typeof PANES)[keyof typeof PANES][number];
