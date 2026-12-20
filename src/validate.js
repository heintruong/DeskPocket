// Character config rules, shared by the app (import JSON) and scripts/check.mjs.

export const COLOR_FIELDS = ['skin', 'hair', 'top', 'pants', 'shoes', 'accent'];
const HEX = /^#[0-9a-fA-F]{6}$/;

// A = the character pack the config is for. → list of problems (Vietnamese, user-facing); empty list = valid
export function characterProblems(c, A) {
  if (!c || typeof c !== 'object') return ['không phải object JSON'];
  const p = [];
  for (const f of ['id', 'name']) if (typeof c[f] !== 'string' || !c[f]) p.push(`thiếu "${f}"`);
  if (A.kind === 'sheet') { // sprite-sheet pack: pick a sheet; colors only for the ramps that sheet can swap
    const sh = A.SHEETS?.[c.sheet];
    if (!sh) return [...p, `sheet "${c.sheet}" không có trong SHEETS`];
    for (const f of Object.keys(sh.swap || {})) if (!HEX.test(c[f] || '')) p.push(`"${f}" phải là màu #RRGGBB`);
    return p;
  }
  for (const f of COLOR_FIELDS) if (!HEX.test(c[f] || '')) p.push(`"${f}" phải là màu #RRGGBB`);
  if (!(c.hairStyle in A.HAIR)) p.push(`hairStyle "${c.hairStyle}" không có trong HAIR`);
  if (!(c.outfit in A.OUTFITS)) p.push(`outfit "${c.outfit}" không có trong OUTFITS`);
  if (!(c.accessory in A.ACCESSORIES)) p.push(`accessory "${c.accessory}" không có trong ACCESSORIES`);
  return p;
}
