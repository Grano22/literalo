import { expect, test } from "bun:test";
import { fromPath, toPath } from "../features/workspace/web/route.ts";

const project = crypto.randomUUID();
const record = crypto.randomUUID();
test("every page has an address that leads back to it", () => {
  for (const route of [
    { page: 0, project: "", record: "" },
    { page: 1, project, record: "" },
    { page: 2, project, record: "" },
    { page: 2, project, record },
    { page: 3, project, record },
    { page: 4, project, record: "" },
    { page: 5, project, record },
    { page: 5, project, record: "new" },
  ])
    expect(fromPath(toPath(route))).toEqual(route);
});
test("other addresses lead nowhere", () => {
  for (const path of [
    "/",
    "/settings",
    "/projects/",
    `/projects/${project}/secrets`,
    `/projects/${project}/features/${record}/more`,
    "/projects/../account",
    "//example.com",
  ])
    expect(fromPath(path)).toBeNull();
});
