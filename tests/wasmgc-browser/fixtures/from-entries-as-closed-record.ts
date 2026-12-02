// Object.fromEntries asserted to a record of named keys (a UI renderer's instrument post: `Object.fromEntries(POST_STAGES
// .map(stage => [stage, post[stage] ?? POST_DEFAULTS[stage]])) as Record<PostStage, boolean>`, and stage statuses as
// records): each key read by name. Same output as Node.
const POST_STAGES = ["taa", "contact", "ssgi", "smaa", "bloom"] as const;
type PostStage = (typeof POST_STAGES)[number];
const POST_DEFAULTS: Record<PostStage, boolean> = { taa: true, contact: true, ssgi: false, smaa: true, bloom: false };
interface StageStatus { status: string; error?: string }
function postFlags(post: Partial<Record<PostStage, boolean>>): Record<PostStage, boolean> {
  return Object.fromEntries(POST_STAGES.map((stage) => [stage, post[stage] ?? POST_DEFAULTS[stage]])) as Record<PostStage, boolean>;
}
const flags = postFlags({ bloom: true, taa: false });
console.log(POST_STAGES.map((s) => `${s}=${flags[s]}`).join(" "), flags.bloom);
const stages = Object.fromEntries(POST_STAGES.map((name) => [name, { status: flags[name] ? "on" : "off" }])) as Record<PostStage, StageStatus>;
stages.ssgi.error = "unsupported";
console.log(stages.taa.status, stages.bloom.status, stages.ssgi.error, stages.smaa.error ?? "-");
