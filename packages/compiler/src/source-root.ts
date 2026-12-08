import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** The repository around an entry file: the nearest folder above it with a `.git`, else with a package.json, else its own. */
export function repositoryAround(entry: string): string {
  const own = dirname(resolve(entry));
  for (const mark of [".git", "package.json"]) {
    for (let dir = own; ; dir = dirname(dir)) {
      if (existsSync(join(dir, mark))) return dir;
      if (dirname(dir) === dir) break;
    }
  }
  return own;
}
