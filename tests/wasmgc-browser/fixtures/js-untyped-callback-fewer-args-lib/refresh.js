import { memo } from "./memo.js";

// An untyped JavaScript callback, handed back through a typed generic (memo's declaration): its callers may leave out
// any of its arguments, which are undefined inside, as in JavaScript.
export const makeRefresh = (log) => memo(async (id, view, when) => {
  log(`refresh id=${String(id)} view=${String(view)} when=${typeof when}`);
  return id ?? "all";
}, []);
