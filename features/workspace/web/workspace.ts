import { Injectable, signal } from "@angular/core";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import { contract, type Item } from "../../../packages/shared";
export const client: ContractRouterClient<typeof contract> = createORPCClient(
  new RPCLink({ url: location.origin + "/rpc" }),
);
@Injectable({ providedIn: "root" })
export class Workspace {
  items = signal<Item[]>([]);
  error = signal("");
  sequence = 0;
  async refresh() {
    const n = ++this.sequence;
    const result = await client.list();
    if (n === this.sequence) this.items.set(result.items);
    return result.current;
  }
  async open() {
    const current = await this.refresh();
    const stream = new EventSource("/events");
    stream.onmessage = () =>
      this.refresh()
        .then(() => this.error.set(""))
        .catch(() => this.error.set("Refresh failed"));
    stream.onerror = async () => {
      this.error.set("Reconnecting…");
      const result = await fetch("/account").catch(() => null);
      if (result?.ok && !(await result.json()).user) location.reload();
    };
    return current;
  }
}
