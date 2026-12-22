export const PLACES = ['start', 'about', 'projects', 'setup', 'sidefacts', 'homelab', 'contact'] as const;
export type PlaceId = (typeof PLACES)[number];
