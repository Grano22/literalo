import { appPath } from "../../../packages/shared";

/** Where the application is. `page` is the position in the page list. */
export type Route = { page: number; project: string; record: string };
const sections = ["", "", "features", "tickets", "discussions", "assets"];
export const settingsPath = "/settings";

export function toPath({ page, project, record }: Route) {
  if (!page) return "/projects";
  return ["/projects", project, sections[page], record]
    .filter(Boolean)
    .join("/");
}
/** Returns nothing for addresses that never existed. */
export function fromPath(path: string): Route | null {
  if (!appPath.test(path) || path === settingsPath) return null;
  const [, , project = "", section = "", record = ""] = path.split("/");
  if (!project) return { page: 0, project, record };
  const page = section ? sections.indexOf(section) : 1;
  return page > 0 ? { page, project, record } : null;
}
