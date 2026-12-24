// A string switch over literal labels whose value the compiler holds as an atom id (a parameter, field or local that only
// ever holds literals) dispatches on the id. The first case of a repeated label wins, bodies fall through, `default` may
// stand anywhere, and a string that only looks like a literal (built, parsed, cast) still matches by its text.
// @hits(native,native-any): ^\$hit\.switch\.atom$
type Mood = "calm" | "angry" | "sad" | "glad" | "" | "calmer";
function plain(m: Mood): string { switch (m) { case "calm": return "c"; case "angry": return "a"; case "sad": return "s"; case "glad": return "g"; case "": return "empty"; case "calmer": return "cc"; default: return "none"; } }
function falls(m: Mood): string {
  let out = "";
  switch (m) { case "calm": out += "c"; case "angry": out += "a"; break; default: out += "d"; case "sad": out += "s"; break; case "glad": out += "g"; }
  return out;
}
function repeated(m: Mood): number { switch (m) { case "sad": return 1; case "calm": return 2; case "sad" as Mood: return 3; default: return 0; } }
function noDefault(m: Mood): number { let n = 5; switch (m) { case "glad": n = 6; break; case "": n = 7; } return n; }
class Actor {
  mood: Mood = "calm"; turns = 0;
  next(): void { this.turns++; switch (this.mood) { case "calm": this.mood = "angry"; break; case "angry": this.mood = "sad"; break; case "sad": this.mood = "glad"; break; default: this.mood = "calm"; } }
}
function walk(moods: Mood[]): string {
  const seen: string[] = [];
  outer: for (const m of moods) {
    let now: Mood = "sad";
    if (m === "glad") now = "glad"; else if (m === "calmer") now = "calmer";
    switch (now) { case "glad": continue outer; case "calmer": break outer; case "sad": seen.push(m); }
    seen.push("|");
  }
  return seen.join("");
}
function local(k: number): string { const m = k === 0 ? "calm" : k === 1 ? "sad" : "glad"; switch (m) { case "calm": return "zero"; case "sad": return "one"; default: return m; } }
const moods: Mood[] = ["calm", "angry", "sad", "glad", "", "calmer"];
for (const m of moods) console.log(JSON.stringify(m), plain(m), falls(m), repeated(m), noDefault(m));
console.log(plain("calm"), plain(""), falls("glad"), repeated("sad"), noDefault("angry"), local(0), local(1), local(2));
const actor = new Actor(), path: string[] = [];
for (let i = 0; i < 6; i++) { actor.next(); path.push(actor.mood); }
console.log(path.join(" "), actor.turns);
console.log(walk(moods), walk(["sad", "calm"]));
// Strings no literal of the program made.
const built = ["ca" + "lm", ["s", "ad"].join(""), "GLAD".toLowerCase(), " ".trim(), "calmer".slice(0, 4), "furious", "Calm", "cal"] as Mood[];
const parsed = JSON.parse('["calm","angry","other","","calmer"]') as Mood[];
for (const m of [...built, ...parsed]) console.log(JSON.stringify(m), plain(m), falls(m), repeated(m), noDefault(m));
const late = new Actor(); late.mood = ("an" + "gry") as Mood; late.next(); console.log(late.mood); late.mood = "nowhere" as string as Mood; late.next(); console.log(late.mood);
