// Fails when browser code shows text that is not marked for translation.
// `node tests/i18n.mjs --fix` marks plain template text and message strings.
import assert from "node:assert/strict";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { parseTemplate } from "@angular/compiler";
import ts from "typescript";
import {
  availability,
  choices,
  fields,
  styleTypes,
} from "../packages/shared/index.ts";

const letters = (value) => /\p{L}{2}/u.test(value);
// Product and protocol names read the same in every language.
const names = /^(◩ )?(Literalo|SMTP|Mailpit)$/;
const spoken = new Set(["aria-label", "title", "alt"]);

// Strings an expression can display. Arguments and comparisons are data.
function literals(ast) {
  if (!ast) return [];
  if (ast.ast) return literals(ast.ast);
  if (typeof ast.value === "string")
    return letters(ast.value) ? [ast.value] : [];
  if (Array.isArray(ast.expressions) && ast.strings)
    return ast.expressions.flatMap(literals);
  if (ast.trueExp) return [ast.trueExp, ast.falseExp].flatMap(literals);
  if (["+", "||", "??"].includes(ast.operation))
    return [ast.left, ast.right].flatMap(literals);
  return ast.expression ? literals(ast.expression) : [];
}

export function scan(template) {
  const parsed = parseTemplate(template, "template.html", {
    preserveWhitespaces: true,
  });
  assert.equal(parsed.errors, null, String(parsed.errors));
  const issues = [];
  const report = (node, text, fix) =>
    issues.push({ at: node.sourceSpan.start.offset, text, fix });
  const visit = (node, marked, parent) => {
    const kind = node.constructor.name.replace(/\$\d+$/, "");
    if (kind === "Text" || kind === "BoundText") {
      const ast = node.value?.ast;
      const text = ast ? ast.strings.join("") : node.value;
      for (const value of ast ? literals(ast) : [])
        report(node, "expression text “" + value + "”");
      if (!marked && letters(text) && !names.test(text.trim())) {
        const { start, end } = node.sourceSpan;
        report(node, text.trim(), {
          start: start.offset,
          end: end.offset,
          parent,
        });
      }
      return;
    }
    for (const attribute of node.attributes ?? [])
      if (
        letters(attribute.value) &&
        !attribute.i18n &&
        (spoken.has(attribute.name) ||
          (attribute.name === "placeholder" && /\s/.test(attribute.value)))
      )
        report(attribute, attribute.name + "=" + attribute.value, {
          insert: attribute.sourceSpan.end.offset,
          text: " i18n-" + attribute.name,
        });
    for (const input of node.inputs ?? [])
      if (spoken.has(input.name) || input.name === "placeholder") {
        const fixed = input.value?.ast?.strings?.join("") ?? "";
        // Angular 22.3 drops interpolated i18n attributes, so compose them in code.
        if (letters(fixed)) report(input, input.name + "=" + fixed);
        for (const value of literals(input.value))
          report(input, input.name + " expression “" + value + "”");
      }
    const inside = marked || !!node.i18n;
    for (const key of ["children", "branches", "cases", "groups"])
      for (const child of node[key] ?? [])
        visit(child, inside, key === "children" ? node : undefined);
    if (node.empty) visit(node.empty, inside);
  };
  for (const node of parsed.nodes) visit(node, false);
  return issues;
}

for (const [template, count] of [
  ["<p>Hello</p>", 1],
  ["<p i18n>Hello {{ name }}</p>", 0],
  ["<p>{{ ok ? 'Yes' : 'No' }}</p>", 2],
  ["<p>{{ label('Name') }} · {{ name }}</p>", 0],
  ["@if (a) { Hello } @else { <b>World</b> }", 2],
  ["@for (a of b; track a) { Hello } @empty { World }", 2],
  ["@switch (a) { @case (1) { Hello } @default { World } }", 2],
  ['<ng-template><input aria-label="Name" /></ng-template>', 1],
  ['<input aria-label="Name" i18n-aria-label placeholder="a@b.example" />', 0],
  [`<input [attr.aria-label]="'Remove ' + name" />`, 1],
  ['<input aria-label="Remove {{ name }}" />', 1],
  ['<input aria-label="Remove {{ name }}" i18n-aria-label />', 1],
])
  assert.equal(scan(template).length, count, "scanner sample: " + template);

function repair(source, base, issues) {
  const edits = [];
  const tagged = new Set();
  for (const { fix } of issues) {
    if (!fix) continue;
    if (fix.insert) {
      edits.push([base + fix.insert, 0, fix.text]);
      continue;
    }
    const raw = source.slice(base + fix.start, base + fix.end);
    const start = base + fix.start + raw.length - raw.trimStart().length;
    const text = raw.trim();
    const { parent } = fix;
    if (parent?.attributes && parent.children.length === 1) {
      const end = base + parent.startSourceSpan.end.offset - 1;
      if (!tagged.has(end)) edits.push([end, 0, " i18n"]);
      tagged.add(end);
    } else
      edits.push([
        start,
        text.length,
        "<ng-container i18n>" + text + "</ng-container>",
      ]);
  }
  for (const [at, remove, text] of edits.sort((a, b) => b[0] - a[0]))
    source = source.slice(0, at) + text + source.slice(at + remove);
  return source;
}

const fixing = process.argv.includes("--fix");
const errors = [];
function check(file, source, base, template) {
  const issues = scan(template);
  if (fixing) return repair(source, base, issues);
  for (const { at, text } of issues)
    errors.push(
      file + ":" + source.slice(0, base + at).split("\n").length + " " + text,
    );
  return source;
}
const save = (file, before, after) => {
  if (before !== after) writeFileSync(file, after);
};
for (const file of globSync("features/*/web/**/*.html")) {
  const source = readFileSync(file, "utf8");
  save(file, source, check(file, source, 0, source));
}
for (const file of globSync("features/*/web/**/*.ts")) {
  const original = readFileSync(file, "utf8");
  let source = original;
  const root = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const strings = [];
  let template;
  const walk = (node) => {
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText() === "template" &&
      ts.isNoSubstitutionTemplateLiteral(node.initializer)
    ) {
      (template ??= []).push(node.initializer);
      return;
    }
    if (ts.isStringLiteral(node)) {
      let call = node.parent;
      while (ts.isConditionalExpression(call)) call = call.parent;
      const shown =
        ts.isCallExpression(call) && /\.set$/.test(call.expression.getText());
      if (
        (/^\p{Lu}.*[.…?]$/su.test(node.text) && /\s/.test(node.text)) ||
        (shown && /^\p{Lu}.*\s/u.test(node.text))
      )
        strings.push(node);
    }
    ts.forEachChild(node, walk);
  };
  walk(root);
  const parts = [
    ...strings.map((node) => ({ node })),
    ...(template ?? []).map((node) => ({ node, html: true })),
  ].sort((a, b) => b.node.getStart() - a.node.getStart());
  for (const { node, html } of parts) {
    const start = node.getStart();
    if (html) source = check(file, source, start + 1, node.text);
    else if (fixing)
      source =
        source.slice(0, start) +
        "$localize`" +
        node.text +
        "`" +
        source.slice(node.end);
    else
      errors.push(
        file +
          ":" +
          (root.getLineAndCharacterOfPosition(start).line + 1) +
          " " +
          node.text,
      );
  }
  save(file, original, source);
}

const labels = readFileSync("features/workspace/web/labels.ts", "utf8");
for (const value of [
  ...Object.values(fields).flat(),
  ...Object.values(choices).flat(),
  ...availability,
  ...styleTypes,
])
  if (!labels.includes("$localize`" + value + "`"))
    errors.push("labels.ts has no label for " + value);
assert.deepEqual(errors, []);
console.log("Localization checks passed");
