// A package the main process imports: shipped JavaScript with its own declarations, as most npm packages are. It reads
// Node's process through node:process when it loads, as stubborn-fs and conf do.
import process from "node:process";
import fs from "node:fs";
import { promisify } from "node:util";

const platform = process.platform;

// Synchronous fs functions taken as values, wrapped the way stubborn-fs wraps them (attemptifySync(fs.mkdirSync)).
const attempt = (fn) => (...args) => {
  try {
    return fn(...args);
  } catch (error) {
    return error.code;
  }
};
const statSync = attempt(fs.statSync);
const fsValues = `${statSync(".").isDirectory()}:${statSync("./egen-missing-entry")}`;

// Callback fs functions promisified in an object literal, as stubborn-fs builds its table (promisify(fs.chmod)).
const FS = { stat: promisify(fs.stat) };

export function open(name) {
  let open = true;
  const connection = {
    name,
    platform,
    fsValues,
    fsAsync: "",
    async end(options) {
      if (!open) throw new Error(`${name} is closed`);
      open = false;
      const here = await FS.stat(".");
      const missing = await FS.stat("./egen-missing-entry").then(() => "found", (error) => error.code);
      connection.fsAsync = `${here.isDirectory()}:${missing}`;
      return options?.timeout ?? 0;
    },
  };
  return connection;
}
