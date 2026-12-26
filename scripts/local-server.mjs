import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  copyFileSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { parseEnv } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const [mode, action = "start"] = process.argv.slice(2);
if (!["dev", "shared"].includes(mode) || !["start", "stop"].includes(action)) {
  throw new Error(
    "Usage: node scripts/local-server.mjs dev|shared [start|stop]",
  );
}
const repo = realpathSync(".");
const shared = resolve(
  repo,
  process.env.LITERALO_SHARED_DIR || "../literalo-shared",
);
const cwd = mode === "shared" ? shared : repo;
const port = process.env.PORT || (mode === "shared" ? "4311" : "4312");
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  throw new Error("Invalid Literalo port");
const runtime = join(cwd, ".literalo-run");
const binary = join(shared, "literalo");
const bun = join(repo, "node_modules", ".bin", "bun");
const entry = join(repo, "server.ts");
const origin = "http://localhost:" + port;

function inspect(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.error) throw result.error;
  return result.stdout.trim();
}
function listener() {
  const pids = [
    ...new Set(
      inspect("lsof", ["-tiTCP:" + port, "-sTCP:LISTEN"])
        .split(/\s+/)
        .filter(Boolean),
    ),
  ];
  if (pids.length > 1) throw new Error("Multiple listeners own port " + port);
  return pids.length ? Number(pids[0]) : null;
}
function owns(pid) {
  const command = inspect("ps", ["-p", String(pid), "-o", "command="]);
  const paths = inspect("lsof", [
    "-a",
    "-p",
    String(pid),
    "-d",
    "cwd,txt",
    "-Fn",
  ]).split("\n");
  if (mode === "shared")
    return command === binary || paths.includes("n" + binary);
  return (
    paths.includes("n" + repo) &&
    /(?:^|\/|\s)bun(?:\.exe)?\s+/.test(command) &&
    (command.endsWith(" " + entry) || command.endsWith(" " + basename(entry)))
  );
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
async function stop() {
  const pid = listener();
  if (pid && !owns(pid))
    throw new Error("Port " + port + " belongs to an unrelated process");
  const pids = new Set(pid ? [pid] : []);
  // The shared executable may also have been started by hand on another port.
  if (mode === "shared")
    for (const other of inspect("pgrep", ["-x", basename(binary)])
      .split(/\s+/)
      .filter(Boolean)
      .map(Number))
      if (owns(other)) pids.add(other);
  for (const target of pids) {
    process.kill(target, "SIGTERM");
    for (let i = 0; i < 60 && alive(target); i++) await delay(100);
    if (alive(target))
      throw new Error("Literalo process " + target + " did not exit");
    console.log("Stopped Literalo process " + target);
  }
}

mkdirSync(runtime, { recursive: true, mode: 0o700 });
const lock = join(runtime, "switch-" + port);
try {
  mkdirSync(lock, { mode: 0o700 });
} catch (error) {
  if (error.code === "EEXIST")
    throw new Error(
      "A Literalo switch is already in progress. If interrupted, remove " +
        lock,
    );
  throw error;
}
try {
  if (action === "stop") {
    await stop();
  } else {
    if (mode === "shared") {
      const temporary = join(lock, "literalo");
      copyFileSync(join(repo, "bin", "literalo"), temporary);
      await stop();
      renameSync(temporary, binary);
    } else await stop();
    const log = join(lock, "startup.log");
    const fd = openSync(log, "wx", 0o600);
    const appFile = join(shared, "app.env");
    const sharedEnv =
      mode === "shared" && existsSync(appFile)
        ? parseEnv(readFileSync(appFile, "utf8"))
        : {};
    const settings = join(shared, "sync.settings.json");
    const storage =
      mode === "shared" && existsSync(settings)
        ? { LITERALO_SYNC_FILE: settings }
        : {};
    const workspace =
      mode === "shared" ? { LITERALO_HOME: join(shared, "workspace") } : {};
    let child;
    try {
      child = spawn(
        mode === "shared" ? binary : bun,
        mode === "shared" ? [] : [entry],
        {
          cwd,
          detached: true,
          stdio: ["ignore", fd, fd],
          env: {
            ...workspace,
            ...storage,
            ...sharedEnv,
            ...process.env,
            PORT: port,
          },
        },
      );
    } finally {
      closeSync(fd);
    }
    let failure;
    child.on("error", (error) => {
      failure = error;
    });
    child.unref();
    const logPath = join(runtime, "server-" + port + ".log");
    renameSync(log, logPath);
    let started = false;
    try {
      for (let i = 0; i < 100; i++) {
        if (failure || child.exitCode !== null || child.signalCode !== null)
          break;
        const url = readFileSync(logPath, "utf8")
          .split(/\r?\n/)
          .find(
            (line) =>
              line === origin + "/" || line.startsWith(origin + "/#setup="),
          );
        if (url && listener() === child.pid) {
          console.log(url);
          console.log("MCP server: " + origin + "/mcp");
          started = true;
          break;
        }
        await delay(100);
      }
    } finally {
      if (!started && child.exitCode === null && child.signalCode === null)
        child.kill();
    }
    if (!started)
      throw Error("Literalo failed to start. See " + logPath, {
        cause: failure,
      });
  }
} finally {
  rmSync(lock, { recursive: true, force: true });
}
