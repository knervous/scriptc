/* The package a piece of compiled code came from (project-gen's scopes, its report, and the project-gen check). */

/** The package of a path: the innermost node_modules segment's. pnpm's real paths hold two
 * (node_modules/.pnpm/vue@3.5.0/node_modules/vue/...), and a nested install is its own package. */
export function packageOfPath(path: string): string | null {
  const m = /(?:.*[\\/]|^)node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)/.exec(path);
  return m ? m[1]!.replace(/\\/g, "/") : null;
}

/** The package a position belongs to: from the path, else, in a bundle, from the module esbuild marks with a
 * `// node_modules/<package>/...` comment before its code. */
export function packageResolver(text: string, file: string): (at: number) => string | null {
  const own = packageOfPath(file);
  if (own !== null) return () => own;
  const marks: [number, string | null][] = [];
  for (const m of text.matchAll(/^\/\/ (\S+\.(?:[cm]?js|[cm]?ts|jsx|tsx))$/gm)) marks.push([m.index!, packageOfPath(m[1]!)]);
  if (!marks.length) return () => null;
  return (at) => {
    let lo = 0, hi = marks.length - 1, best: string | null = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (marks[mid]![0] <= at) { best = marks[mid]![1]; lo = mid + 1; } else hi = mid - 1; }
    return best;
  };
}
