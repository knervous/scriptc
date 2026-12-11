// @ts-nocheck
// A page's window.open and a click on a link whose target is a new window both reach the main process's window open
// handler (app/src/main/index.ts and run.mjs's recording print each as `popup ...` and deny it: no window opens, and
// window.open gives the page null). A named target and the document's <base target> open new windows too; a canceled
// click does not. Before, a native page's link click opened nothing and told no one (todometer's docs link).
const link = (href, target) => {
  const a = document.createElement("a");
  a.href = href;
  if (target !== undefined) a.target = target;
  a.textContent = href;
  document.body.append(a);
  return a;
};
console.log("opened", window.open("https://example.com/opened", "_blank"));
console.log("opened with features", window.open("https://example.com/sized", "sized", "width=300,height=200"));
link("https://example.com/blank", "_blank").click();
link("https://example.com/named", "docs").click();
const canceled = link("https://example.com/canceled", "_blank");
canceled.addEventListener("click", (e) => e.preventDefault());
canceled.click();
const base = document.createElement("base");
base.target = "_blank";
document.head.append(base);
link("https://example.com/based").click();
base.remove();
for (const a of document.querySelectorAll('a[href^="https://example.com/"]')) a.remove();
