// Real input (run.mjs INPUT) that comes while the page is busy: press-cancelled.js's drag (the press at 1400 ms, moves at 1500
// and 1600, the release at 1700) finds the page busy from its first move until after its release, and the second move
// still holds the button when the page takes it (press-cancelled.js prints it), as in a browser.
let busy = false;
document.getElementById("cancelled").addEventListener("pointermove", (e) => {
  if (!e.buttons || busy) return;
  busy = true;
  const until = performance.now() + 350;
  while (performance.now() < until);
});
