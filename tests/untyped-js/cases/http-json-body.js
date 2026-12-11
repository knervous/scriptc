// An HTTP server reads a request's body from its chunks (Buffer.concat(chunks).toString(), then JSON.parse), as
// todometer's local API reads a posted item.
import http from "node:http";
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const body = Buffer.concat(chunks).toString();
    let parsed;
    try { parsed = JSON.parse(body); } catch (e) { parsed = { error: e.message, body, kinds: chunks.map((c) => typeof c + ":" + (Buffer.isBuffer(c) ? "buffer" : c?.constructor?.name)) }; }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ method: req.method, url: req.url, type: req.headers["content-type"], parsed }));
  });
});
server.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  const req = http.request({ host: "127.0.0.1", port, path: "/api/items", method: "POST", headers: { "Content-Type": "application/json" } }, (res) => {
    let text = "";
    res.setEncoding("utf8");
    res.on("data", (d) => { text += d; });
    res.on("end", () => { console.log(res.statusCode, text); server.close(); });
  });
  req.end(JSON.stringify({ text: "From the API", status: "pending" }));
});
