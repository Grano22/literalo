import { Injectable, signal } from "@angular/core";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { contract, type Item } from "../../../packages/shared";
export const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({ url: location.origin + "/rpc" }),
);
export type OwnerAccount = { id: string; name: string; email: string };
@Injectable({ providedIn: "root" })
export class Workspace {
  items = signal<Item[]>([]);
  ownerAccounts = signal<Record<string, OwnerAccount>>({});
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
        if (response.ok) this.rememberOwners(await response.json());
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
      void this.resolveOwners(result.items);
    }
    return result.current;
  }
  async open() {
    const current = await this.refresh();
    this.listen();
    return current;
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
