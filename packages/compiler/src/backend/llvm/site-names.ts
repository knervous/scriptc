// This file is part of this fork of scriptc (Apache-2.0); see MODIFICATIONS.md.
/* Stable names for the per-site state an emission numbers from module-wide counters: the property caches
 * (@sc_js_ic_N, js-ic.ts), the constant-key read caches (@sc_dyn_read_ic_N), the guard groups (@sc_js_group_N,
 * js-groups.ts) and the speculative loops' bail counters (@sc_spec_bails_N).
 *
 * Each counter numbers sites in emission order across the whole module, so one site more in one function renumbers
 * every site after it: every function past the edit then names different globals, its text changes, and the LLVM
 * helper, which reuses each partition's compiled artifacts by its exact text, compiles every partition again. A
 * one-line edit of a JavaScript app's component did that to all 32 partitions of the app.
 *
 * Every such site is mutable state of the one function its code is in: an internal global that starts zeroed. So the
 * name can come from that function instead: `@sc_js_ic_<hash of the function's symbol>_<k>`, the k-th site of the family
 * the function names first. An edit then renames only the sites of the functions it changes. A site that a later
 * function also names (a CPU-dispatch copy of the same body) keeps the first function's name, and a site no function
 * names keeps its number. Two functions whose symbols hash alike are told apart by their order among the symbols that
 * collide.
 *
 * A thread-instanced program addresses these sites by their number in its thread block (thread-block.ts), so its text
 * keeps the numbers. */

/** The families of per-site globals numbered from a module counter. */
const SITE = /@(sc_(?:js_ic|dyn_read_ic|js_group|spec_bails)_)(\d+)\b/g;
/** A function's definition line (its symbol), the line that closes it, or a site. */
const SCAN = /^define [^\n]*?@("[^"]*"|[-$._A-Za-z0-9]+)\(|^\}$|@(sc_(?:js_ic|dyn_read_ic|js_group|spec_bails)_)(\d+)\b/gm;

/** 64-bit FNV-1a of `text`, as 16 hexadecimal digits. */
function symbolHash(text: string): string {
  let high = 0xcbf29ce4, low = 0x84222325;
  for (let index = 0; index < text.length; index++) {
    low = (low ^ text.charCodeAt(index)) >>> 0;
    // Multiply the 64-bit value by the FNV prime 0x100000001b3.
    const lowProduct = low * 0x1b3;
    const carry = Math.floor(lowProduct / 0x100000000);
    high = (Math.imul(high, 0x1b3) + Math.imul(low, 0x100) + carry) >>> 0;
    low = lowProduct >>> 0;
  }
  return high.toString(16).padStart(8, "0") + low.toString(16).padStart(8, "0");
}

/** The module's parts with every numbered site named after the function that first names it. */
export function stableSiteNames(parts: readonly string[]): string[] {
  // The function that first names each site, in the module's order, and each function's sites by family.
  const owner = new Map<string, string>();
  const sitesOf = new Map<string, string[]>();
  let current: string | null = null;
  for (const part of parts) {
    if (!part.includes("@sc_") && !part.includes("define ") && !part.includes("}")) continue;
    SCAN.lastIndex = 0;
    for (let match = SCAN.exec(part); match !== null; match = SCAN.exec(part)) {
      if (match[1] !== undefined) current = match[1];
      else if (match[2] === undefined) current = null;
      else if (current !== null) {
        const site = match[2] + match[3]!;
        if (owner.has(site)) continue;
        owner.set(site, current);
        let sites = sitesOf.get(current);
        if (sites === undefined) sitesOf.set(current, (sites = []));
        sites.push(site);
      }
    }
  }
  if (owner.size === 0) return [...parts];

  // One tag per function; functions whose symbols collide take their order among the colliding symbols.
  const byHash = new Map<string, string[]>();
  for (const fn of sitesOf.keys()) {
    const hash = symbolHash(fn);
    const fns = byHash.get(hash);
    if (fns === undefined) byHash.set(hash, [fn]);
    else fns.push(fn);
  }
  const tagOf = new Map<string, string>();
  for (const [hash, fns] of byHash) {
    if (fns.length === 1) tagOf.set(fns[0]!, hash);
    else [...fns].sort().forEach((fn, index) => tagOf.set(fn, `${hash}x${index}`));
  }
  const names = new Map<string, string>();
  for (const [fn, sites] of sitesOf) {
    const counts = new Map<string, number>();
    for (const site of sites) {
      const family = site.replace(/\d+$/, "");
      const k = counts.get(family) ?? 0;
      counts.set(family, k + 1);
      names.set(site, `${family}${tagOf.get(fn)!}_${k}`);
    }
  }
  return parts.map((part) =>
    part.includes("@sc_")
      ? part.replace(SITE, (whole, family: string, number: string) => {
          const name = names.get(family + number);
          return name === undefined ? whole : `@${name}`;
        })
      : part,
  );
}
