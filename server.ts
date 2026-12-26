import { guard } from "./features/recovery/server";

const [name, ...args] = process.argv.slice(2);
// The recovery helper runs the same executable without loading the server.
if (process.env.LITERALO_GUARD) await guard();
else if (name === undefined) await import("./serve");
else {
  const { command } = await import("./features/skills/server");
  process.exitCode = command(name, args);
}
