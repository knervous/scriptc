// @ts-nocheck
// Web Animations: element.animate() and its Animation and KeyframeEffect, the ready and finished promises and the finish
// and cancel events, the play states through pause, play, seeks and finish, cancel, getAnimations() during a CSS
// transition (a CSSTransition, canceled), and the sequence dnd-kit runs over a drag and its drop: the running
// animations' final keyframe, a forced finish and its undoing, a pause, and the drop's own animation. Lines that come
// later start with "animation" (the drop's, "animation-drop": on a busy machine it can finish in the frame the first
// animation does, so the two are not held to one order).
const say = (...a) => console.log("animation", ...a);
const box = document.createElement("div");
box.style.cssText = "width: 100px; height: 10px; opacity: 1";
document.body.append(box);

const a = box.animate({ opacity: [0, 1], translate: ["0px 0px", "100px 20px"] }, { duration: 300, easing: "linear" });
console.log("made:", a instanceof Animation, a.effect instanceof KeyframeEffect, a.effect.target === box, a.playState, a.pending, a.currentTime, a.startTime,
  box.getAnimations().length, box.getAnimations()[0] === a, document.getAnimations().includes(a), String(a), String(a.effect));
// A keyframe's properties in name order: an engine lists them in an order of its own (Chrome's follows its property
// table's hashing, not the order the keyframes gave them, nor the names').
const named = (k) => Object.fromEntries(Object.entries(k).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
console.log("keyframes:", JSON.stringify(a.effect.getKeyframes().map(named)));
console.log("timing:", JSON.stringify(a.effect.getTiming()), a.effect.getComputedTiming().duration, a.effect.getComputedTiming().endTime, a.effect.getComputedTiming().activeDuration);
console.log("at 0:", getComputedStyle(box).opacity, getComputedStyle(box).translate, box.style.opacity);
a.finished.then((x) => say("a finished", x === a, a.playState, a.pending, a.currentTime, getComputedStyle(box).opacity, getComputedStyle(box).translate));
a.onfinish = (e) => say("a onfinish", e.type, e instanceof AnimationPlaybackEvent, e.currentTime, typeof e.timelineTime, e.target === a);

const b = box.animate({ width: ["100px", "300px"] }, { duration: 1000 });
b.pause();
console.log("paused:", b.playState, b.pending);
b.currentTime = 250;
console.log("seeked:", b.playState, b.pending, b.currentTime, getComputedStyle(box).width);
b.currentTime = 500;
console.log("seeked:", getComputedStyle(box).width);
b.finish();
console.log("finished:", b.playState, b.currentTime, getComputedStyle(box).width);
b.finished.then(() => say("b finished"));
b.onfinish = () => say("b onfinish");

const c = box.animate([{ height: "10px" }, { height: "50px" }], 100000);
c.finished.then(() => say("c finished?"), (e) => say("c rejected", e.name, e instanceof DOMException));
c.oncancel = (e) => say("c oncancel", e.type, e.currentTime, typeof e.timelineTime);
console.log("before cancel:", getComputedStyle(box).height);
c.cancel();
console.log("canceled:", c.playState, c.currentTime, c.startTime, c.pending, box.getAnimations().includes(c), getComputedStyle(box).height);

const d = box.animate({ opacity: [1, 0.5] }, { duration: 100000, fill: "forwards" });
const states = [d.playState + (d.pending ? "*" : "")];
d.pause();
states.push(d.playState + (d.pending ? "*" : ""));
d.play();
states.push(d.playState + (d.pending ? "*" : ""));
d.currentTime = 100000;
states.push(d.playState + (d.pending ? "*" : ""));
console.log("states:", states.join(" "), getComputedStyle(box).opacity, box.getAnimations().includes(d));
d.cancel();
console.log("after cancel:", d.playState, getComputedStyle(box).opacity);

const t = document.createElement("div");
t.style.cssText = "width: 10px; height: 10px; transition: translate 10s linear";
document.body.append(t);
getComputedStyle(t).translate;
t.style.translate = "50px 0px";
const ts = t.getAnimations();
console.log("transition:", ts.length, ts[0] instanceof CSSTransition, ts[0] instanceof Animation, ts[0].transitionProperty, ts[0].playState, ts[0].effect.target === t,
  JSON.stringify(ts[0].effect.getKeyframes().map((k) => [k.computedOffset, k.translate])), ts[0].effect.getComputedTiming().duration, t.getAnimations()[0] === ts[0]);
ts[0].cancel();
console.log("transition canceled:", t.getAnimations().length, getComputedStyle(t).translate, ts[0].playState);
t.remove();

const item = document.createElement("div");
item.style.cssText = "width: 50px; height: 20px";
document.body.append(item);
const move = item.animate({ translate: ["0px 40px 0px", "0px 0px 0px"] }, { duration: 250, easing: "cubic-bezier(0.25, 1, 0.5, 1)" });
const running = item.getAnimations().filter((x) => x.playState === "running");
const last = running.at(-1).effect.getKeyframes().at(-1);
console.log("drag final keyframe:", running.length, last.translate, last.computedOffset);
const { currentTime } = move;
move.currentTime = move.effect.getComputedTiming().duration;
console.log("drag forced:", move.playState, getComputedStyle(item).translate);
move.currentTime = currentTime;
console.log("drag restored:", move.playState, move.currentTime, getComputedStyle(item).translate);
move.pause();
const drop = item.animate({ translate: ["0px 40px 0px", "0px 0px 0px"] }, { duration: 50, easing: "ease" });
console.log("drop:", drop.playState, item.getAnimations().length, getComputedStyle(item).translate);
drop.finished.then(() => {
  move.finish();
  console.log("animation-drop finished", move.playState, drop.playState, getComputedStyle(item).translate, item.getAnimations().length);
  item.remove();
});
setTimeout(() => box.remove(), 1500);
