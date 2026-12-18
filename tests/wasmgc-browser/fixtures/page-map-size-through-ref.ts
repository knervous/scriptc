// @refuse: Map.size on a Map a page object holds
// A Map that a page library holds and hands back (React's useRef as page JavaScript, pagehooks: `.current` typed
// `Map<K, V>` by its declaration) is a page value: the compiled Map crossed to the page as a handle, which has no `size`
// of its own. The read is refused, as the Map's methods are, so a partial build fences it. It was an internal error
// (SC9001) that no partial build fences; read as a page member it answered undefined (Node: "empty", "size 2").
import { main } from "./page-map-size-through-ref-lib/entry.ts";
main();
