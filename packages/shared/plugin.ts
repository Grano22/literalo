import type { z } from "zod";
import type { Author, FeaturePatch, Item } from "./index";

/** Who asks. A member and an agent only reach their own workspace. */
export type Caller = {
  owner: string;
  by: Author;
  /** The administrator, or an agent of the administrator. */
  admin: boolean;
  /** Agents may be limited to some projects. */
  may(project: string): boolean;
};
export type Result = "saved" | "conflict" | "pending";
/** Everything that a plugin gets from Literalo. */
export type PluginHost = {
  /** For the inputs of tools. */
  z: typeof z;
  list(owner: string): Promise<Item[]>;
  /** Refuses an item that is not valid and one with an old revision. */
  save(caller: Caller, item: Item): Promise<Result>;
  patch(caller: Caller, id: string, change: FeaturePatch): Promise<Result>;
  /** Settings of the plugin on this computer. They are not synced. */
  get(key: string): unknown;
  set(key: string, value: unknown): void;
};
export type PluginTool = {
  name: string;
  description: string;
  input: z.ZodObject;
  /** Changes nothing. */
  read: boolean;
  /** Permissions such as "Ticket:read". An account needs all of them. */
  needs: string[];
  /** Offered only to agents of the administrator. */
  admin?: boolean;
  run(input: any, caller: Caller): Promise<Record<string, unknown>>;
};
export type RunningPlugin = {
  tools?: PluginTool[];
  /** Answers /plugins/<id>/<path> for people who are signed in. */
  handle?(request: Request, path: string, caller: Caller): Promise<Response>;
  stop?(): void | Promise<void>;
};
/** What people read before they turn a plugin on. */
export type PluginManifest = {
  name: string;
  description: string;
  version: string;
};
export type PluginCode = {
  start(host: PluginHost): RunningPlugin | Promise<RunningPlugin>;
};
export type BundledPlugin = PluginManifest &
  PluginCode & {
    id: string;
    /** On until the administrator turns it off. */
    enabled: boolean;
  };
