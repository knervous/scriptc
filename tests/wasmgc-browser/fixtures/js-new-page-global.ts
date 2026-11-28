// `new X(...)` on a name only the page defines (a JS source's undeclared global) constructs on the page; a feature
// probe keeps it from running where the page lacks the class, and a class the page has (here an alias the test page
// installs) constructs there.
import { Manager } from "./js-new-page-global-helper.js";
const page: any = globalThis;
page.PageOnlyParams = page.URLSearchParams;
const m = new Manager();
console.log(m.getBinding({}, {}), m.made());
