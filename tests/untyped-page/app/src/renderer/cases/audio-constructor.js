// @ts-nocheck
// `new Audio(src)` makes an <audio> element with that source and preload "auto" (todometer plays its notification sound
// so). One with a source it cannot play rejects play() with NotSupportedError, which a page's catch takes.
const sound = new Audio("missing-sound.mp3");
console.log("audio", sound instanceof HTMLAudioElement, sound.tagName, sound.getAttribute("src"), sound.preload, sound.paused, typeof Audio);
sound.play().then(() => console.log("audio played"), (e) => console.log("audio play rejected", e.name));
