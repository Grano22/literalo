import { Component, computed, inject, Injectable, signal } from "@angular/core";

type Plugin = {
  id: string;
  name: string;
  description: string;
  version: string;
  bundled: boolean;
  enabled: boolean;
  failed: boolean;
};
type State = { folder: string; plugins: Plugin[] };
/** Bundled plugins in the language of the page. */
const texts: Record<string, { name: string; description: string }> = {
  specs: {
    name: $localize`Spec sync`,
    description: $localize`Writes changes of features, tickets and discussions into the specification files of a repository, piece by piece and after you have seen them.`,
  },
};

@Injectable({ providedIn: "root" })
export class Plugins {
  state = signal<State | null>(null);
  problem = signal("");
  busy = signal(false);
  running = computed(
    () =>
      new Set(
        this.state()
          ?.plugins.filter((x) => x.enabled && !x.failed)
          .map(({ id }) => id),
      ),
  );
  async load(change?: { id: string; enabled: boolean }) {
    this.busy.set(true);
    this.problem.set("");
    try {
      const response = await fetch("/plugins", {
        method: change ? "PUT" : "GET",
        headers: { "Content-Type": "application/json" },
        body: change && JSON.stringify(change),
      });
      if (!response.ok) throw Error(String(response.status));
      this.state.set(await response.json());
    } catch {
      this.problem.set(
        change
          ? $localize`The plugin was not changed. Try again.`
          : $localize`Could not load the plugins. Try again.`,
      );
    }
    this.busy.set(false);
  }
}

@Component({
  selector: "lit-plugins",
  template: `
    <section class="settings-card">
      <div class="settings-title">
        <div>
          <h2 i18n>Plugins</h2>
          <p i18n>Parts of Literalo that you can turn on and off.</p>
        </div>
        <button type="button" (click)="store.load()" i18n>Refresh</button>
      </div>
      <p role="alert">{{ store.problem() }}</p>
      <ul class="plugin-list">
        @for (plugin of store.state()?.plugins; track plugin.id) {
          <li>
            <div>
              <h3 [id]="'plugin-' + plugin.id">
                {{ texts[plugin.id]?.name ?? plugin.name }}
                <small>{{ plugin.version }}</small>
                @if (plugin.bundled) {
                  <span class="badge" i18n>Bundled</span>
                }
                @if (plugin.failed) {
                  <span class="badge" i18n>Failed</span>
                }
              </h3>
              <p [id]="'plugin-text-' + plugin.id">
                {{ texts[plugin.id]?.description ?? plugin.description }}
              </p>
              @if (plugin.failed) {
                <p i18n>It could not start. The server log says why.</p>
              }
            </div>
            <input
              #toggle
              type="checkbox"
              role="switch"
              class="form-switch"
              [attr.aria-labelledby]="'plugin-' + plugin.id"
              [attr.aria-describedby]="'plugin-text-' + plugin.id"
              [checked]="plugin.enabled"
              [disabled]="store.busy()"
              (change)="change(plugin, toggle)"
            />
          </li>
        }
      </ul>
      @if (store.state(); as state) {
        <p class="settings-note" i18n>
          Your own plugins go into {{ state.folder }}, each in its own folder.
          They run with all rights of Literalo on this computer, so turn on only
          code that you trust.
        </p>
      }
    </section>
  `,
})
export class PluginSettings {
  store = inject(Plugins);
  texts = texts;
  async change({ id, enabled }: Plugin, toggle: HTMLInputElement) {
    await this.store.load({ id, enabled: !enabled });
    // The switch shows what is true, also after a failure.
    toggle.checked = !!this.store
      .state()
      ?.plugins.find((plugin) => plugin.id === id)?.enabled;
  }
}
