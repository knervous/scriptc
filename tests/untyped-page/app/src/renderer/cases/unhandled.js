// @ts-nocheck
// A rejection nothing handles and a throw nothing catches, while the page loads: each is reported and the page goes on.
Promise.reject(new Error("nobody handles this"));
setTimeout(() => { throw new Error("nobody catches this"); }, 0);
setTimeout(() => console.log("unhandled: the page goes on"), 30);
