// A template tagged with a function of another module, read through its namespace.
import * as css from "./css-helper/css.ts";
const size = css.inline`${4}px`;
const rules: css.Fragment[] = [size];
rules.push(css.inline`width: ${size}; height: ${rules.length}px\n`);
console.log(rules.join(";"), rules[1]!.length, css.inline`plain`.toUpperCase());
