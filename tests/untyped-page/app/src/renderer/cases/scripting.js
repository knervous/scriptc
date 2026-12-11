// @ts-nocheck
// The page's scripts run: what a <noscript> holds is not shown, and `(scripting)` matches as `enabled`. (Its computed
// display is `none` here, from a user-agent rule; Chrome keeps `inline` and makes no box for it.)
const off = document.createElement("noscript");
off.textContent = "You need to enable JavaScript";
document.body.appendChild(off);
console.log("scripting", off.offsetHeight, off.getBoundingClientRect().height, matchMedia("(scripting)").matches, matchMedia("(scripting: enabled)").matches, matchMedia("(scripting: none)").matches);
off.remove();
