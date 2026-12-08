// @window 400x300
// @inject move:220,60@30
// @native-any
// HTML-in-Canvas, content="drawable": the mouse's :hover follows the hit through each drawable element's geometry, as
// clicks and elementFromPoint do (drawable-hit-nested), so a drawable element the page drew elsewhere is hovered where
// it is drawn (lib/drawable-hover-nested.js).
import { run } from "./lib/drawable-hover-nested.js";

run((line: string) => console.log(line), () => window.close());
