// Object.keys and Object.hasOwn over records whose optional field holds a host object (a page value on the browser
// target): an absent field holds the host's undefined, and is not an own key. The record walk listed it anyway
// ("name,signal,retries" for the second record, and Object.hasOwn true).
interface Job { name: string; signal?: AbortController; retries?: number }
const job: Job = { name: "a" };
if (job.name.length > 0) job.signal = new AbortController();
const other: Job = { name: "b", retries: 2 };
console.log(Object.keys(job).join(","), Object.keys(other).join(","));
console.log(Object.hasOwn(job, "signal"), Object.hasOwn(other, "signal"), Object.hasOwn(other, "retries"));
