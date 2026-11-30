// @native-only: an ArrayBuffer as a value (engine dyn has no page form for compiled storage)
// @options: {"npmStatic": ["pagebufs"], "experimentalPageBuffersStayPage": true}
// A page ArrayBuffer detached by transfer(): byteLength 0, views made afterwards throw a TypeError (through an alias, the global constructor and DataView), and a view made before has length 0. With experimentalPageBuffersStayPage.
import { detach } from "./page-buffer-stays-page-lib/entry.ts";
detach();
