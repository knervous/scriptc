// @ts-nocheck
// What libraries look for in the user agent; the version numbers are the app's and Electron's own.
console.log("agent", navigator.userAgent.replace(/^Mozilla\/5\.0 \([^)]*\)/, "").replace(/[\d.]+/g, "#"), navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] === String(2 * Number(navigator.userAgent.match(/Electron\/(\d+)/)?.[1]) + 64));
