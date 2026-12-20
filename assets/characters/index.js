// Registered character packs. To add one: create a file next to this (copy pocket.js, or a *-png.js sheet pack)
// and import it here.
import pocket from './pocket.js';

export const PACKS = Object.fromEntries([pocket].map(p => [p.id, p]));
