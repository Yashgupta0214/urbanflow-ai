const http = require("node:http");
const next = require("next");
const httpProxy = require("http-proxy");

const port = Number(process.env.PORT || 3000);
const hostname = "0.0.0.0";
const app = next({ dev: false, hostname, port });
const backend = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_API_URL ||
  (process.env.RAILWAY_ENVIRONMENT ? "" : "http://127.0.0.1:8000");
const target = backend.replace(/\/+$/, "").replace(/\/api\/v1$/, "");
const proxy = httpProxy.createProxyServer({ changeOrigin: true, ws: true });
const isApi = (req) => /^\/api\/v1(?:\/|\?|$)/.test(req.url);

proxy.on("error", (error, _req, res) => {
  console.error("Backend proxy error:", error.message);
  if (res instanceof http.ServerResponse) {
    if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "Simulation backend is unavailable" }));
  } else {
    res.destroy();
  }
});

app.prepare().then(() => {
  const handle = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();
  const server = http.createServer((req, res) => {
    if (!isApi(req)) return handle(req, res);
    if (target) return proxy.web(req, res, { target });
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "BACKEND_URL is not configured on the frontend service" }));
  });
  server.on("upgrade", (req, socket, head) => {
    if (!isApi(req)) return upgrade(req, socket, head);
    if (target) return proxy.ws(req, socket, head, { target });
    socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
  });
  server.listen(port, hostname, () => console.log(`UrbanFlow frontend listening on ${port}`));
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
