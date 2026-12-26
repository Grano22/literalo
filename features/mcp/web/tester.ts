import {
  Component,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { call } from "./grant";

type Tool = {
  name: string;
  description?: string;
  inputSchema: {
    properties?: Record<string, { default?: unknown; type?: string }>;
    required?: string[];
  };
  annotations?: { readOnlyHint?: boolean };
};

@Component({
  selector: "lit-mcp-tester",
  template: `
    <section class="settings-panel" aria-labelledby="mcp-test-title">
      <h3 id="mcp-test-title" #title tabindex="-1" i18n>
        Test MCP calls as {{ name() }}
      </h3>
      @if (tools(); as list) {
        <form (submit)="run($event)">
          <label
            ><ng-container i18n>Tool</ng-container>
            <select
              class="form-select"
              (change)="choose($any($event.target).value)"
            >
              @for (item of list; track item.name) {
                <option [value]="item.name">{{ item.name }}</option>
              }
            </select></label
          >
          @if (tool(); as current) {
            <p class="settings-note">{{ current.description }}</p>
            @if (!current.annotations?.readOnlyHint) {
              <p class="settings-banner" role="status" i18n>
                This tool changes real records.
              </p>
            }
          }
          <label
            ><ng-container i18n>Arguments (JSON)</ng-container>
            <textarea
              class="form-input font-mono"
              rows="6"
              spellcheck="false"
              [value]="text()"
              (input)="text.set($any($event.target).value)"
            ></textarea>
          </label>
          <button type="submit" class="primary" [disabled]="busy()" i18n>
            Run
          </button>
        </form>
      }
      <p role="alert">{{ error() }}</p>
      @if (result(); as output) {
        <h4>
          @if (failed()) {
            <ng-container i18n>The call failed</ng-container>
          } @else {
            <ng-container i18n>Result</ng-container>
          }
        </h4>
        <pre class="mcp-result" tabindex="0">{{ output }}</pre>
      }
    </section>
  `,
})
export class McpTester {
  title = viewChild.required<ElementRef<HTMLElement>>("title");
  /** An account or a person, as the server expects it. */
  target = input.required<{ account: string } | { user: string }>();
  name = input.required<string>();
  tools = signal<Tool[] | null>(null);
  tool = signal<Tool | undefined>(undefined);
  text = signal("{}");
  result = signal("");
  failed = signal(false);
  busy = signal(false);
  error = signal("");
  constructor() {
    effect(() => {
      void this.load(this.target());
      // The panel opens below the list, so lead people to it.
      this.title().nativeElement.focus();
    });
  }
  private async load(target: object) {
    this.tools.set(null);
    this.result.set("");
    this.error.set("");
    try {
      const { tools } = await call("/mcp-test", target);
      this.tools.set(tools);
      this.choose(tools[0]?.name);
    } catch {
      this.error.set($localize`Could not load the tools of this account.`);
    }
  }
  choose(name: string) {
    const tool = this.tools()?.find((item) => item.name === name);
    this.tool.set(tool);
    this.result.set("");
    const { properties = {}, required = [] } = tool?.inputSchema ?? {};
    // Start from what the tool needs. IDs of new records must be unique.
    const example = Object.fromEntries(
      required
        .filter((key) => properties[key]?.default === undefined)
        .map((key) => [
          key,
          key === "requestKey" || (key === "id" && name === "create_ticket")
            ? crypto.randomUUID()
            : properties[key]?.type === "object"
              ? {}
              : "",
        ]),
    );
    this.text.set(JSON.stringify(example, null, 2));
  }
  async run(event: Event) {
    event.preventDefault();
    this.error.set("");
    this.result.set("");
    let input: unknown;
    try {
      input = JSON.parse(this.text());
    } catch {
      this.error.set($localize`The arguments are not valid JSON.`);
      return;
    }
    this.busy.set(true);
    try {
      const output = await call("/mcp-test", {
        ...this.target(),
        tool: this.tool()?.name,
        arguments: input,
      });
      this.failed.set(!!output.isError);
      this.result.set(
        output.structuredContent
          ? JSON.stringify(output.structuredContent, null, 2)
          : output.content.map((part: { text: string }) => part.text).join(),
      );
    } catch {
      this.error.set($localize`The call could not be sent.`);
    } finally {
      this.busy.set(false);
    }
  }
}
