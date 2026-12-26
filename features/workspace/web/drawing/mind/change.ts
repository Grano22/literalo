import {
  branchOf,
  mostDeep,
  mostTopics,
  rangeOf,
  treeOf,
  type Area,
  type MindData,
  type Topic,
} from "../../../../../packages/shared/mind";

/** Every change gives a new map and leaves the one before as it was. */
type Map_ = Pick<MindData, "topics" | "areas" | "relations">;
export type Place = { parent: number; index?: number } | { at: Topic["at"] };

export const nextId = ({ topics, areas = [], relations = [] }: Map_) =>
  1 +
  [...topics, ...areas, ...relations].reduce((a, { id }) => Math.max(a, id), 0);

/** Parents first, then their children as they are seen. */
function sorted(topics: Topic[]) {
  const tree = treeOf(topics);
  return [topics[0], ...tree.loose].flatMap(({ id }) => branchOf(tree, id));
}
/** Lets areas and sums shrink with their topics, and drops what is loose. */
function tidy<T extends Map_>(before: T, topics: Topic[]): T {
  const was = treeOf(before.topics);
  let tree = treeOf(topics);
  const ends = (from: number, to: number): [number, number] | undefined => {
    const left = rangeOf(was, from, to).flatMap(({ id }) => tree.get(id) ?? []);
    const [first] = left;
    if (!first) return;
    const all = first.parent === undefined ? [first] : tree.kids(first.parent);
    const ids = new Set(left.map(({ id }) => id));
    const same = all.filter((x) => ids.has(x.id));
    return same.length ? [same[0].id, same.at(-1)!.id] : undefined;
  };
  const fixed = topics.flatMap((topic) => {
    if (!topic.sums || !was.get(topic.id)?.sums) return [topic];
    const range = ends(...topic.sums);
    const parent = range && tree.get(range[0])?.parent;
    return range && parent === topic.parent ? [{ ...topic, sums: range }] : [];
  });
  topics = sorted(fixed);
  tree = treeOf(topics);
  const areas = before.areas?.flatMap((area): Area[] => {
    const range = ends(area.from, area.to);
    return range ? [{ ...area, from: range[0], to: range[1] }] : [];
  });
  const relations = before.relations?.filter(
    (x) => tree.get(x.from) && tree.get(x.to),
  );
  const next: T = { ...before, topics };
  if (areas?.length) next.areas = areas;
  else delete next.areas;
  if (relations?.length) next.relations = relations;
  else delete next.relations;
  return next;
}
const full = ({ topics }: Map_, more: number) =>
  topics.length + more > mostTopics;
export function depthOf(map: Map_, id: number) {
  const tree = treeOf(map.topics);
  let depth = 0;
  for (let x = tree.get(id); x?.parent; x = tree.get(x.parent)) depth++;
  return depth;
}
/** Puts topics below another one. Their own IDs are replaced. */
export function graft<T extends Map_>(
  map: T,
  branch: Topic[],
  place: Place,
): { map: T; ids: number[] } {
  if (!branch.length || full(map, branch.length)) return { map, ids: [] };
  let id = nextId(map);
  const ids = new Map(branch.map((x) => [x.id, id++]));
  const heads: number[] = [];
  const added = branch.flatMap((topic): Topic[] => {
    const { parent, at, sums, side, ...rest } = topic;
    const own = ids.get(topic.id)!;
    if (parent !== undefined && ids.has(parent)) {
      const range = sums?.map((x) => ids.get(x));
      if (range && !range.every((x) => x !== undefined)) return [];
      return [
        {
          ...rest,
          id: own,
          parent: ids.get(parent)!,
          ...(range && { sums: range as [number, number] }),
        },
      ];
    }
    heads.push(own);
    const where = "at" in place ? { at: place.at } : { parent: place.parent };
    return [{ ...rest, id: own, ...where }];
  });
  if ("at" in place)
    return { map: tidy(map, [...map.topics, ...added]), ids: heads };
  const deep = Math.max(
    ...added.map((x) => depthOf({ topics: [map.topics[0], ...added] }, x.id)),
  );
  if (depthOf(map, place.parent) + deep + 1 >= mostDeep)
    return { map, ids: [] };
  const tree = treeOf(map.topics);
  const kids = tree.kids(place.parent);
  const next = kids[place.index ?? kids.length];
  const later = new Set(next ? branchOf(tree, next.id) : []);
  const rest = map.topics.filter((x) => !later.has(x));
  return {
    map: tidy(map, inOrder(rest, added, [...later], kids, next)),
    ids: heads,
  };
}
/** Joins the lists so that siblings keep their order around the new ones. */
function inOrder(
  rest: Topic[],
  added: Topic[],
  next: Topic[],
  kids: Topic[],
  before?: Topic,
) {
  if (!before) return [...rest, ...added];
  const after = new Set(kids.slice(kids.indexOf(before) + 1));
  return [
    ...rest.filter((x) => !after.has(x)),
    ...added,
    ...next,
    ...rest.filter((x) => after.has(x)),
  ];
}
export function add<T extends Map_>(
  map: T,
  place: Place,
  values: Omit<Topic, "id" | "parent">,
) {
  const { map: next, ids } = graft(map, [{ ...values, id: 1 }], place);
  return { map: next, id: ids[0] as number | undefined };
}
const indexOf = (map: Map_, topic: Topic) =>
  treeOf(map.topics).kids(topic.parent!).indexOf(topic);
/** Adds a topic beside another one. The center has no siblings. */
export function beside<T extends Map_>(
  map: T,
  id: number,
  values: Omit<Topic, "id" | "parent">,
  before = false,
) {
  const topic = treeOf(map.topics).get(id);
  if (topic?.parent === undefined || topic.sums)
    return add(map, { parent: topic?.parent ?? id }, values);
  const index = indexOf(map, topic) + (before ? 0 : 1);
  const side = topic.side && { side: topic.side };
  const made = add(map, { parent: topic.parent, index }, values);
  return side && made.id
    ? { ...made, map: patch(made.map, [made.id], side) }
    : made;
}
/** Adds a topic between one and its parent. */
export function between<T extends Map_>(
  map: T,
  id: number,
  values: Omit<Topic, "id" | "parent">,
): { map: T; id?: number } {
  const topic = treeOf(map.topics).get(id);
  if (topic?.parent === undefined || topic.sums) return { map };
  const made = beside(map, id, values, true);
  if (!made.id) return { map };
  return { map: moved(made.map, [id], { parent: made.id }), id: made.id };
}
/** Removes topics with everything below. The center stays. */
export function removed<T extends Map_>(map: T, ids: number[]): T {
  const tree = treeOf(map.topics);
  const gone = new Set(
    ids
      .filter((id) => id !== map.topics[0].id)
      .flatMap((id) => branchOf(tree, id).map((x) => x.id)),
  );
  return gone.size
    ? tidy(
        map,
        map.topics.filter((x) => !gone.has(x.id)),
      )
    : map;
}
/** Removes one topic, and gives its children to its parent. */
export function dissolved<T extends Map_>(map: T, id: number): T {
  const tree = treeOf(map.topics);
  const topic = tree.get(id);
  if (topic?.parent === undefined) return map;
  const { parent } = topic;
  if (topic.sums) return removed(map, [id]);
  const index = indexOf(map, topic);
  const kids = tree.kids(id).map((x) => x.id);
  return removed(moved(map, kids, { parent, index }), [id]);
}
/** The topics of a list that are not below another one of it. */
export function topmost(map: Map_, ids: Iterable<number>) {
  const tree = treeOf(map.topics);
  const all = new Set(ids);
  const covered = (topic?: Topic): boolean => {
    const parent = tree.get(topic?.parent);
    return !!parent && (all.has(parent.id) || covered(parent));
  };
  return map.topics.filter((x) => all.has(x.id) && !covered(x));
}
/** Hangs topics below another one, or lets them lie loose. */
export function moved<T extends Map_>(map: T, ids: number[], place: Place): T {
  const tree = treeOf(map.topics);
  const heads = topmost(map, ids).filter((x) => x.id !== map.topics[0].id);
  if (!heads.length) return map;
  const parts = heads.map(({ id }) => branchOf(tree, id));
  const taken = new Set(parts.flat());
  const rest = map.topics.filter((x) => !taken.has(x));
  const put = (extra: Partial<Topic>) =>
    parts.flatMap(([head, ...below]) => {
      const { parent, at, sums, side, ...own } = head;
      return [{ ...own, ...extra }, ...below];
    });
  if ("at" in place) {
    const lone = put({ at: place.at });
    return tidy(map, [...rest, ...lone]);
  }
  const target = tree.get(place.parent);
  if (!target || taken.has(target)) return map;
  const below = (id: number): number =>
    1 + Math.max(0, ...tree.kids(id).map((x) => below(x.id)));
  const deepest = Math.max(...heads.map(({ id }) => below(id)));
  if (depthOf(map, target.id) + deepest >= mostDeep) return map;
  const kids = tree.kids(place.parent);
  const next = kids
    .slice(place.index ?? kids.length)
    .find((x) => !taken.has(x));
  const branch = (next ? branchOf(tree, next.id) : []).filter(
    (x) => !taken.has(x),
  );
  const later = new Set(branch);
  const others = rest.filter((x) => !later.has(x));
  const stay = kids.filter((x) => !taken.has(x));
  const hung = put({ parent: place.parent });
  return tidy(map, inOrder(others, hung, branch, stay, next));
}
/** Moves a topic up or down among its siblings. */
export function shiftedBy<T extends Map_>(map: T, id: number, by: 1 | -1): T {
  const topic = treeOf(map.topics).get(id);
  if (topic?.parent === undefined || topic.sums) return map;
  const index = indexOf(map, topic) + by;
  const { parent, side } = topic;
  if (index < 0 || index >= treeOf(map.topics).kids(parent).length) return map;
  const next = moved(map, [id], { parent, index: by > 0 ? index + 1 : index });
  return side ? patch(next, [id], { side }) : next;
}
/** One level deeper, below the sibling before. */
export function indented<T extends Map_>(map: T, id: number): T {
  const tree = treeOf(map.topics);
  const topic = tree.get(id);
  if (topic?.parent === undefined || topic.sums) return map;
  const before = tree.kids(topic.parent)[indexOf(map, topic) - 1];
  return before ? moved(map, [id], { parent: before.id }) : map;
}
/** One level up, behind its parent. */
export function outdented<T extends Map_>(map: T, id: number): T {
  const tree = treeOf(map.topics);
  const parent = tree.get(tree.get(id)?.parent);
  if (parent?.parent === undefined || tree.get(id)?.sums) return map;
  const index = tree.kids(parent.parent).indexOf(parent) + 1;
  return moved(map, [id], { parent: parent.parent, index });
}
/** Gives topics new values. Undefined ones are removed. */
export function patch<T extends Map_>(
  map: T,
  ids: Iterable<number>,
  values: Partial<Topic>,
): T {
  const all = new Set(ids);
  const topics = map.topics.map((topic) => {
    if (!all.has(topic.id)) return topic;
    const next: Record<string, unknown> = { ...topic, ...values };
    for (const key of Object.keys(values)) {
      const value = next[key];
      const none = Array.isArray(value) && !value.length;
      if (value === undefined || none || (value === "" && key !== "text"))
        delete next[key];
    }
    return next as Topic;
  });
  return { ...map, topics };
}
/** The first and last of siblings that were chosen, if they have one parent. */
export function chosenRange(map: Map_, ids: Iterable<number>) {
  const tree = treeOf(map.topics);
  const heads = topmost(map, ids);
  const [first] = heads;
  if (!first || heads.some((x) => x.parent !== first.parent || x.sums)) return;
  if (first.parent === undefined)
    return heads.length === 1 ? ([first.id, first.id] as const) : undefined;
  const order = tree.kids(first.parent);
  const places = heads.map((x) => order.indexOf(x));
  return [
    order[Math.min(...places)].id,
    order[Math.max(...places)].id,
  ] as const;
}
export function enclosed<T extends Map_>(map: T, ids: Iterable<number>): T {
  const range = chosenRange(map, ids);
  if (!range) return map;
  const area = { id: nextId(map), from: range[0], to: range[1] };
  return { ...map, areas: [...(map.areas ?? []), area] };
}
export function summed<T extends Map_>(
  map: T,
  ids: Iterable<number>,
  text: string,
): { map: T; id?: number } {
  const range = chosenRange(map, ids);
  const parent = range && treeOf(map.topics).get(range[0])?.parent;
  if (!range || parent === undefined || full(map, 1)) return { map };
  const id = nextId(map);
  const topic: Topic = { id, parent, text, sums: [...range] };
  return { map: { ...map, topics: sorted([...map.topics, topic]) }, id };
}
export function related<T extends Map_>(map: T, from: number, to: number) {
  const known = map.relations?.some((x) => x.from === from && x.to === to);
  if (from === to || known) return { map };
  const id = nextId(map);
  const relations = [...(map.relations ?? []), { id, from, to }];
  return { map: { ...map, relations }, id };
}
/** Topics that hold a text, whatever the case of its letters. */
export function found(map: Map_, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return map.topics.filter(
    ({ text, note = "", labels = [], assignee = "" }) => {
      const all = [text, note, assignee, ...labels].join(" ").toLowerCase();
      return words.every((word) => all.includes(word));
    },
  );
}
/** Opens everything above a topic, so it can be seen. */
export function unfolded<T extends Map_>(map: T, id: number): T {
  const tree = treeOf(map.topics);
  const above: number[] = [];
  for (let x = tree.get(tree.get(id)?.parent); x; x = tree.get(x.parent))
    if (x.folded) above.push(x.id);
  return above.length ? patch(map, above, { folded: undefined }) : map;
}
/** Folds everything deeper than a level, or opens everything. */
export function levels<T extends Map_>(map: T, depth: number): T {
  const tree = treeOf(map.topics);
  const topics = map.topics.map((topic) => {
    const { folded: _, ...rest } = topic;
    const has = tree.kids(topic.id).length > 0;
    const deep = depthOfTopic(tree, topic);
    return has && deep >= depth ? { ...rest, folded: true as const } : rest;
  });
  return { ...map, topics };
}
function depthOfTopic(tree: ReturnType<typeof treeOf>, topic: Topic) {
  let depth = 0;
  for (let x = tree.get(topic.parent); x; x = tree.get(x.parent)) depth++;
  return depth;
}
