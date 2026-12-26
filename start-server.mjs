// For tests that need the real server: start server.mjs as a child process on a port the system picks (PORT=0), so
// two test files, or two copies of one, can never ask for the same port. Resolves once the server prints where it
// listens. Rejects with what the server said if it exits or fails before that, or if it says nothing in time.
import { spawn } from "node:child_process";
import { join } from "node:path";

const READY = /MoodyBoards on http:\/\/127\.0\.0\.1:(\d+)/;

/** @returns {Promise<{ port: number, url: string, child: import("node:child_process").ChildProcess, stop: () => Promise<void> }>} */
export function startServer(env = {}, { timeout = 15000, script = join(import.meta.dirname, "server.mjs") } = {}) {
  const child = spawn(process.execPath, [script], { env: { ...process.env, ...env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"] });
  const kill = () => child.kill("SIGKILL");
  process.once("exit", kill); // never leave a server behind if the test run ends early
  let out = "", err = "";
  const exited = new Promise((done) => child.once("close", done));
  const stop = async () => {
    process.removeListener("exit", kill);
    if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      const late = setTimeout(kill, 2000);
      await exited;
      clearTimeout(late);
    }
  };
  return new Promise((resolve, reject) => {
    let settled = false, ready = false;
    const fail = (why) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stop().then(() => reject(new Error(`server.mjs ${why}${err.trim() ? `\n${err.trim().slice(-2000)}` : ""}`)));
    };
    const timer = setTimeout(() => fail(`printed no ready line within ${timeout} ms`), timeout);
    child.stdout.on("data", (d) => { // keep reading after ready, so a full pipe never blocks the server
      if (out === null) return;
      out += d;
      const port = Number(READY.exec(out)?.[1]);
      if (!port || settled) return;
      settled = true;
      out = null;
      clearTimeout(timer);
      child.removeListener("close", early);
      ready = true;
      resolve({ port, url: `http://127.0.0.1:${port}`, child, stop });
    });
    child.stderr.on("data", (d) => { if (ready) process.stderr.write(d); else err = (err + d).slice(-8000); }); // as before, once it runs
    const early = (code, signal) => fail(`exited before it was ready (${signal || `code ${code}`})`);
    child.once("close", early);
    child.once("error", (e) => fail(`could not start: ${e.message}`));
  });
}
