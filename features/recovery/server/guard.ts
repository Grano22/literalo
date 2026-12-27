import { needsFile, writeRecovery, type Plan } from "./file";

type Message = { plan: Plan } | { stopped: true; unsynced: boolean };

/** Runs in the helper process until the server is gone. */
export async function guard() {
  // Signals to the whole group must not end the helper before its work.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
    process.on(signal, () => {});
  let plan: Plan | undefined;
  let stopped: { unsynced: boolean } | undefined;
  let text = "";
  const decoder = new TextDecoder();
  for await (const chunk of Bun.stdin.stream()) {
    const lines = (text + decoder.decode(chunk, { stream: true })).split("\n");
    // The last part is incomplete when the server dies while writing.
    text = lines.pop()!;
    for (const line of lines) {
      const message: Message = JSON.parse(line);
      if ("plan" in message) plan = message.plan;
      else stopped = message;
    }
  }
  if (!plan) return;
  try {
    if (stopped ? stopped.unsynced : needsFile(plan))
      console.error(
        `Literalo saved ${writeRecovery(plan)} in ${plan.directory}. Start Literalo again to recover it.`,
      );
  } catch (error) {
    console.error(
      "Could not write a recovery file. The databases keep all saved changes.",
      (error as Error).message,
    );
    process.exitCode = 1;
  }
}

/** Starts the helper and keeps it informed about what is worth saving. */
export function guarded(plan: () => Plan) {
  let stopping = false;
  let sent = "";
  let helper = start();
  function start() {
    sent = "";
    const child = Bun.spawn(
      [process.execPath, ...(Bun.embeddedFiles.length ? [] : [Bun.main])],
      {
        // The helper needs none of the configured secrets.
        env: { PATH: process.env.PATH, LITERALO_GUARD: "1" },
        stdin: "pipe",
        stdout: "ignore",
        stderr: "inherit",
        // Windows ends other children together with a process that crashed.
        detached: process.platform === "win32",
      },
    );
    child.unref();
    void child.exited.then(() => {
      if (!stopping) setTimeout(() => (helper = start()), 5000).unref();
    });
    return child;
  }
  function send(message: Message) {
    try {
      helper.stdin.write(JSON.stringify(message) + "\n");
      helper.stdin.flush();
    } catch {
      // The helper is restarting and gets the plan again.
      sent = "";
    }
  }
  function update() {
    const next = plan();
    const text = JSON.stringify(next);
    if (text === sent) return;
    sent = text;
    send({ plan: next });
  }
  update();
  setInterval(update, 1000).unref();
  return {
    stop(unsynced: boolean) {
      stopping = true;
      update();
      send({ stopped: true, unsynced });
    },
  };
}
