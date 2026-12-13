import { createServer as http, request } from "node:http";
import { createServer as https } from "node:https";
import { readFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";

const [mode, socket, authority, key, cert] = process.argv.slice(2);
const ip = authority?.split(":")[0];
const port = Number(authority?.split(":")[1]);
const privateIp = isIPv4(ip || "") && /^(?:127\.0\.0\.1$|10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(ip);
if (!privateIp || port !== 3443 || !socket.startsWith("/") || !["host", "bridge"].includes(mode)) {
  throw new Error("invalid private fixture transport");
}
if (mode === "bridge" && Object.values(networkInterfaces()).flat().some((nic) => !nic.internal)) {
  throw new Error("fixture container must have no non-loopback interface");
}

const dropped = new Set(["connection", "proxy-connection", "transfer-encoding", "upgrade",
  "proxy-authenticate", "proxy-authorization", "te", "trailer", "keep-alive"]);
function headersOf(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) =>
    !dropped.has(name) && !name.startsWith("x-forwarded-") && name !== "forwarded"));
}
function accept(req, res) {
  if (req.headers.host !== authority || !req.url?.startsWith("/") || req.url.startsWith("//") ||
      /[\\\x00-\x1f]/.test(req.url) || (req.headers.origin && req.headers.origin !== "https://" + authority)) {
    res.writeHead(403).end();
    return;
  }
  const headers = { ...headersOf(req.headers), host: authority, "x-forwarded-host": authority,
    "x-forwarded-proto": "https", "x-forwarded-port": String(port) };
  const dest = mode === "host" ? { socketPath: socket } : { host: "127.0.0.1", port: 3121 };
  const up = request({ ...dest, path: req.url, method: req.method, headers, timeout: 15000 }, (incoming) => {
    res.writeHead(incoming.statusCode || 502, headersOf(incoming.headers));
    incoming.on("error", () => res.destroy());
    incoming.pipe(res);
  });
  up.on("timeout", () => up.destroy());
  up.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.on("aborted", () => up.destroy());
  res.on("close", () => { if (!res.writableEnded) up.destroy(); });
  req.pipe(up);
}
const server = mode === "host"
  ? https({ key: readFileSync(key), cert: readFileSync(cert), minVersion: "TLSv1.2" }, accept)
  : http(accept);
server.on("upgrade", (_, conn) => conn.destroy());
server.maxConnections = 32;
server.requestTimeout = 20000;
server.listen(mode === "host" ? { host: ip, port } : { path: socket });
