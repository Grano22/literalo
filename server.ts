import { guard } from "./features/recovery/server";

// The recovery helper runs the same executable without loading the server.
if (process.env.LITERALO_GUARD) await guard();
else await import("./serve");
