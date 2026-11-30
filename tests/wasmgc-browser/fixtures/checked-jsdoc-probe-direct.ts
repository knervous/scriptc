// @options: {"experimentalCheckedJsdoc": true}
// The default-probe JavaScript file under experimentalCheckedJsdoc: JavaScript callers get what JavaScript gives.
import { run } from "./checked-jsdoc-default-probe-direct-helper.js";
run((line: string) => console.log(line));
