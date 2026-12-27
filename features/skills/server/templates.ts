import license from "../templates/LICENSE.txt" with { type: "text" };
import work from "../templates/literalo/SKILL.md" with { type: "text" };
import workCodex from "../templates/literalo/agents/openai.yaml" with { type: "text" };
import specs from "../templates/literalo-import-specs/SKILL.md" with { type: "text" };
import specsCodex from "../templates/literalo-import-specs/agents/openai.yaml" with { type: "text" };
import layouts from "../templates/literalo-import-specs/references/layouts.md" with { type: "text" };
import mapping from "../templates/literalo-import-specs/references/mapping.md" with { type: "text" };
import sync from "../templates/literalo-sync-specs/SKILL.md" with { type: "text" };
import syncCodex from "../templates/literalo-sync-specs/agents/openai.yaml" with { type: "text" };

export type Files = Record<string, string>;
const templates: Record<string, Files> = {
  literalo: {
    "SKILL.md": work,
    "LICENSE.txt": license,
    "agents/openai.yaml": workCodex,
  },
  "literalo-import-specs": {
    "SKILL.md": specs,
    "LICENSE.txt": license,
    "agents/openai.yaml": specsCodex,
    "references/layouts.md": layouts,
    "references/mapping.md": mapping,
  },
  "literalo-sync-specs": {
    "SKILL.md": sync,
    "LICENSE.txt": license,
    "agents/openai.yaml": syncCodex,
  },
};
export const names = Object.keys(templates);
/** The files of a skill, for a Literalo at this address. */
export const filesOf = (name: string, url: string): Files =>
  Object.fromEntries(
    Object.entries(templates[name]).map(([path, text]) => [
      path,
      text.replaceAll("{{MCP_URL}}", url),
    ]),
  );
