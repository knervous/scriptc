import { ROWS } from "./reflected-rows";

// Every property of an HTML element that reflects an attribute, set on a new element of each of its tags. The rows come
// from a real Electron, so a property the host only keeps as a plain one shows here.
export function reflected(): string {
  const wrong: string[] = [];
  let count = 0;
  for (const row of ROWS.split("\n")) {
    const [name = "", attr = "", kind = "", absent = "", tags = ""] = row.split("\t");
    for (const tag of tags === "*" ? ["div"] : tags.split(" ")) {
      const element = document.createElement(tag);
      const properties: any = element;
      const before = JSON.stringify(properties[name]);
      const sample = kind === "number" ? 7 : kind === "flag" ? true : kind.startsWith("word") ? absent !== "true" : "s1";
      properties[name] = sample;
      const wrote = element.getAttribute(attr);
      const expected = kind === "number" ? "7" : kind === "flag" ? "" : kind.startsWith("word") ? kind.slice(5) : "s1";
      const back = String(properties[name]);
      const answers = kind === "text" ? back === "s1" : kind === "url" ? back === new URL("s1", location.href).href : kind === "flag" ? back === "true" : true;
      count++;
      if ((kind !== "page url" && before !== absent) || wrote !== expected || !answers) wrong.push(`${tag}.${name} ${before} ${wrote} ${back}`);
    }
  }
  return `${count} properties${wrong.length === 0 ? "" : `, wrong: ${wrong.join("; ")}`}`;
}
