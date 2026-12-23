import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base } from "@playwright/test";

export const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const SERVE = path.join(REPO, "shield/viewer/server/serve.py");
export const EXAMPLE = path.join(REPO, "shield/examples/python-api/docs/shield");

async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, "close");
  return port;
}

/** The address the server prints once it is ready. */
function address(server: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let output = "";
    const read = (chunk: Buffer) => {
      output += chunk;
      const found = /^Shield viewer: (\S+)$/m.exec(output);
      if (found) resolve(found[1]);
    };
    server.stdout!.on("data", read);
    server.stderr!.on("data", read);
    server.on("error", reject);
    server.on("exit", (code) => reject(new Error(`serve.py ended (${code}):\n${output}`)));
  });
}

/** Starts serve.py on the project. Returns its address and how to stop it. */
export async function start(project: string) {
  const server = spawn(
    "uv", ["run", "--no-project", "--python", ">=3.11", SERVE, "docs/shield",
      "--port", String(await freePort())],
    // A group of its own, so that stopping it reaches uv and the Python under it.
    { cwd: project, detached: true, stdio: ["ignore", "pipe", "pipe"] });
  const kill = () => {
    try {
      process.kill(-server.pid!, "SIGKILL");
    } catch {
      // It never started, or has already ended.
    }
  };
  process.on("exit", kill); // For when the run is cut short and stop() is never called.
  const stop = async () => {
    const isRunning = server.pid !== undefined && server.exitCode === null && server.signalCode === null;
    const ended = isRunning ? once(server, "exit") : undefined;
    kill();
    await ended;
    process.off("exit", kill);
  };
  try {
    return { url: await address(server), stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export interface Viewer {
  url: string;
  /** The temporary project. Tests may change what is in it. */
  file: (relative: string) => string;
}

/** Each test gets its own server, over its own copy of this repository's docs. So no
 * test depends on another, and nothing is written to the repository. */
export const test = base.extend<{ viewer: Viewer }>({
  viewer: async ({}, use) => {
    const project = await realpath(await mkdtemp(path.join(tmpdir(), "shield-viewer-")));
    try {
      await cp(path.join(REPO, "docs"), path.join(project, "docs"), { recursive: true });
      // Marks the project's root, whatever the temporary folder is in.
      await writeFile(path.join(project, ".shield.json"), "{}\n");
      const { url, stop } = await start(project);
      try {
        await use({ url, file: (relative) => path.join(project, relative) });
      } finally {
        await stop();
      }
    } finally {
      await rm(project, { recursive: true, force: true });
    }
  },
});
export { expect } from "@playwright/test";
