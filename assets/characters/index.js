// Registered character packs. To add one: create a file next to this (copy pocket.js, or a *-png.js sheet pack)
// and import it here.
import pocket from './pocket.js';
import office from './office.js';
import workers from './workers.js';

export const PACKS = Object.fromEntries([pocket, office, workers].map(p => [p.id, p]));
