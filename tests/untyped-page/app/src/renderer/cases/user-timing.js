// @ts-nocheck
console.log(typeof performance, typeof performance.mark, typeof performance.getEntriesByType, typeof globalThis.performance, typeof performance.timeOrigin, typeof performance.now, typeof performance.measure, typeof performance.clearMarks);
performance.mark("a", { startTime: 5 }); console.log(performance.getEntriesByType("mark").filter((e) => e.name === "a").length);
