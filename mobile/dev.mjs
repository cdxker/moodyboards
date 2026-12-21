import http from "node:http";
import { readFile } from "node:fs/promises";

const port = 5276;
const origin = "http://127.0.0.1:" + port;
const types = {
  "/": "text/html",
  "/app.js": "text/javascript",
  "/style.css": "text/css",
  "/icon.png": "image/png",
  "/manifest.webmanifest": "application/manifest+json",
};
// The handler below checks Origin is this page. The server only accepts its own page's Origin, so forward the request as a script would.
const forwarded = ({ origin: _, ...headers }) => ({ ...headers, host: "moody.localhost" });
http
  .createServer(async (req, res) => {
    const path = new URL(req.url, origin).pathname;
    if (
      req.headers.host !== "127.0.0.1:" + port ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return res.writeHead(403).end();
    if (Object.hasOwn(types, path)) {
      const file = path === "/" ? "/index.html" : path;
      return res
        .writeHead(200, { "Content-Type": types[path] })
        .end(
          await readFile(new URL("./www" + file, import.meta.url)).catch(
            () => null,
          ),
        );
    }
    if (!/^\/(api\/(boards|items)|thumb|file|audio|email)(\/|$)/.test(path))
      return res.writeHead(404).end();
    const proxy = http.request(
      {
        hostname: "127.0.0.1",
        port: 5230,
        method: req.method,
        path: req.url,
        headers: forwarded(req.headers),
      },
      (r) => {
        res.writeHead(r.statusCode, r.headers);
        r.pipe(res);
      },
    );
    proxy.on("error", () => res.writeHead(502).end());
    res.on("close", () => proxy.destroy());
    req.pipe(proxy);
  })
  .listen(port, "127.0.0.1", () => console.log(origin));
