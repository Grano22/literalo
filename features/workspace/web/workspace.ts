import { Injectable, signal } from "@angular/core";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import {
  contract,
  type Author,
  type FeaturePatch,
  type Item,
  type ReactionChange,
} from "../../../packages/shared";
export const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({ url: location.origin + "/rpc" }),
);
export type OwnerAccount = { id: string; name: string; email: string };
@Injectable({ providedIn: "root" })
export class Workspace {
  items = signal<Item[]>([]);
  /** Who changes records, which can be an administrator for someone else. */
  me = signal<Author | null>(null);
  ownerAccounts = signal<Record<string, OwnerAccount>>({});
  /** Owners that no longer belong to a verified account. */
  missingOwners = signal<ReadonlySet<string>>(new Set());
  error = signal("");
  sequence = 0;
  private ownerLookups = new Set<string>();
  rememberOwners(users: OwnerAccount[]) {
    if (!users.length) return;
    this.ownerAccounts.update((known) => ({
      ...known,
      ...Object.fromEntries(users.map((user) => [user.id, user])),
    }));
  }
  private async resolveOwners(items: Item[]) {
    const ids = [
      ...new Set(
        items
          .filter((item) => item.kind === "Project" && item.data.Owner)
          .map((item) => item.data.Owner!),
      ),
    ].filter((id) => !this.ownerLookups.has(id));
    for (const id of ids) this.ownerLookups.add(id);
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids.slice(i, i + 20);
      try {
        const params = new URLSearchParams();
        for (const id of batch) params.append("id", id);
        const response = await fetch("/accounts/search?" + params);
        if (!response.ok) continue;
        const users: OwnerAccount[] = await response.json();
        this.rememberOwners(users);
        const found = new Set(users.map((user) => user.id));
        this.missingOwners.update(
          (known) =>
            new Set([...known, ...batch.filter((id) => !found.has(id))]),
        );
      } catch {
        for (const id of batch) this.ownerLookups.delete(id);
      }
    }
  }
  async refresh() {
    const n = ++this.sequence;
    const result = await client.list();
    if (n === this.sequence) {
      this.items.set(result.items);
      this.me.set(result.me);
      void this.resolveOwners(result.items);
    }
    return result.current;
  }
  async open() {
    const current = await this.refresh();
    this.listen();
    return current;
  }
  async download(file: NonNullable<Item["file"]>, id: string) {
    const a = document.createElement("a");
    let blob: Blob;
    if (file.content) {
      blob = new Blob(
        [Uint8Array.from(atob(file.content), (c) => c.charCodeAt(0))],
        { type: "application/octet-stream" },
      );
    } else if (file.blob) {
      try {
        const res = await fetch(
          "/attachments/" + encodeURIComponent(id) + "/" + file.blob,
        );
        if (!res.ok) throw Error();
        blob = await res.blob();
      } catch {
        this.error.set(
          $localize`The external attachment is unavailable. Try again when storage is online.`,
        );
        return;
      }
    } else return;
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  private changes = Promise.resolve("");
  /**
   * Replaces one part of a record and keeps changes others made to the rest.
   * Returns an empty text when saved, otherwise the reason.
   */
  change<T>(
    id: string,
    read: (item: Item) => T,
    write: (item: Item, value: T) => void,
    value: T,
  ): Promise<string> {
    const same = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);
    const find = () => this.items().find((item) => item.id === id);
    const known = find();
    const before = known && read(known);
    const run = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const latest = find();
        if (!latest) return $localize`This record no longer exists.`;
        if (same(read(latest), value)) return "";
        if (attempt && !same(read(latest), before as T))
          return $localize`Changed elsewhere. Check the current value, then try again.`;
        const item = structuredClone(latest);
        write(item, value);
        const key = crypto.randomUUID();
        let result = await client.save({ key, item });
        if (result === "pending") result = await client.save({ key, item });
        if (result === "pending")
          return $localize`Still queued. Retry to check.`;
        if (result === "saved") {
          this.items.update((items) =>
            items.map((row) =>
              row.id === id && row.revision === latest.revision
                ? { ...item, revision: row.revision + 1 }
                : row,
            ),
          );
          void this.refresh().catch(() => {});
          return "";
        }
        await this.refresh();
        if (find()?.revision === latest.revision)
          return $localize`Refused. Check that the owner still exists.`;
      }
      return $localize`Changed elsewhere. Check the current value, then try again.`;
    };
    const next = this.changes
      .then(run)
      .catch(
        () =>
          $localize`Could not confirm save. Check the fields and connection, then retry.`,
      );
    this.changes = next;
    return next;
  }
  private created = { record: "", key: "", id: "" };
  /** Adds a record. Returns an empty text when saved. */
  /** The ID of what was created last. */
  latest = "";
  async create(
    record: Pick<Item, "kind" | "parent" | "title" | "data" | "file">,
  ): Promise<string> {
    // The same IDs again, so repeating a lost answer adds nothing twice.
    const text = JSON.stringify(record);
    if (this.created.record !== text)
      this.created = {
        record: text,
        key: crypto.randomUUID(),
        id: crypto.randomUUID(),
      };
    const { key, id } = this.created;
    const request = { key, item: { ...record, id, revision: 0 } };
    try {
      let result = await client.save(request);
      if (result === "pending") result = await client.save(request);
      if (result === "pending") return $localize`Still queued. Retry to check.`;
      this.created = { record: "", key: "", id: "" };
      this.latest = id;
      await this.refresh();
      return result === "saved" ? "" : $localize`This record no longer exists.`;
    } catch {
      return $localize`Could not confirm save. Check the fields and connection, then retry.`;
    }
  }
  private recorded = { change: "", key: "" };
  /** Gives a feature a new state. Returns an empty text when recorded. */
  async patch(id: string, change: FeaturePatch): Promise<string> {
    // The same key again, so repeating a lost answer adds no second point.
    const text = JSON.stringify({ id, change });
    if (this.recorded.change !== text)
      this.recorded = { change: text, key: crypto.randomUUID() };
    const request = { key: this.recorded.key, id, change };
    try {
      let result = await client.patch(request);
      if (result === "pending") result = await client.patch(request);
      if (result === "pending") return $localize`Still queued. Retry to check.`;
      this.recorded = { change: "", key: "" };
      await this.refresh();
      return result === "saved"
        ? ""
        : $localize`Nothing is new compared to the current state.`;
    } catch {
      return $localize`Could not confirm save. Check the fields and connection, then retry.`;
    }
  }
  /** Adds or takes back a reaction. Returns an empty text when it is kept. */
  async react(id: string, change: ReactionChange): Promise<string> {
    const request = { key: crypto.randomUUID(), id, change };
    const send = () => client.react(request);
    try {
      // The same key again, so repeating a lost answer changes nothing twice.
      let result = await send().catch(send);
      if (result === "pending") result = await send();
      await this.refresh();
      return result === "conflict"
        ? $localize`This record no longer exists.`
        : "";
    } catch {
      return $localize`Could not keep the reaction. Check the connection, then retry.`;
    }
  }
  /** Deletes a project or an asset. Returns an empty text when it is gone. */
  async remove(id: string, name: string): Promise<string> {
    try {
      const request = { key: crypto.randomUUID(), id, name };
      let result = await client.remove(request);
      if (result === "pending") result = await client.remove(request);
      await this.refresh();
      return result === "saved"
        ? ""
        : result === "pending"
          ? $localize`Still queued. Check again in a moment.`
          : $localize`It changed in the meantime. Check its name and try again.`;
    } catch {
      return $localize`Could not delete it. Check the connection, then retry.`;
    }
  }
  private listen() {
    const stream = new EventSource("/events");
    stream.onmessage = () =>
      this.refresh()
        .then(() => this.error.set(""))
        .catch(() => this.error.set($localize`Refresh failed`));
    stream.onerror = async () => {
      this.error.set($localize`Reconnecting…`);
      // The browser gives up after a refused connection.
      if (stream.readyState === EventSource.CLOSED)
        setTimeout(() => this.listen(), 5000);
      const result = await fetch("/account").catch(() => null);
      if (result?.ok && !(await result.json()).user) location.reload();
    };
  }
}
