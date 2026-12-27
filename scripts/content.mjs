// Looks for hidden characters in every file of the repository, and for unsafe
// JavaScript and TypeScript in the sources and in the examples of Markdown files.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import ts from "typescript";

/** Characters that show nothing or turn text around, so a reader is misled. */
const hidden =
  /[\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]|(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d/gu;
export const hiddenIn = (text) =>
  [...text.matchAll(hidden)].map(({ 0: found, index }) => ({
    line: text.slice(0, index).split("\n").length,
    problem:
      "hidden character U+" +
      found.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"),
  }));

/** The JavaScript and TypeScript examples of a Markdown file. */
export function snippetsOf(markdown) {
  const all = [];
  let open;
  for (const [at, line] of markdown.split("\n").entries()) {
    const [, fence, language = ""] =
      /^\s*(?:> ?)*\s*(`{3,}|~{3,})\s*([\w-]*)/.exec(line) ?? [];
    if (open) {
      if (fence?.startsWith(open.fence) && !language) {
        if (/^([cm]?[jt]s|[jt]sx|(java|type)script)$/i.test(open.language))
          all.push({ line: open.line, code: open.code.join("\n") });
        open = undefined;
      } else open.code.push(line);
    } else if (fence) open = { fence, language, line: at + 1, code: [] };
  }
  return all;
}

const markup = /^(innerHTML|outerHTML|srcdoc)$/;
/** What can run text as code or switch a protection off. */
export function unsafeIn(code, name = "example.ts") {
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  const found = file.parseDiagnostics.map(({ start, messageText }) => ({
    at: start,
    problem:
      "cannot be read: " + ts.flattenDiagnosticMessageText(messageText, " "),
  }));
  const shells = new Set();
  const nameOf = (node) =>
    ts.isPropertyAccessExpression(node) || ts.isPropertyAssignment(node)
      ? node.name.text
      : ts.isElementAccessExpression(node)
        ? node.argumentExpression.text
        : node.text;
  const isText = (node) =>
    ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
  const visit = (node) => {
    const add = (problem) => found.push({ at: node.getStart(), problem });
    if (
      ts.isImportDeclaration(node) &&
      /^(node:)?child_process$/.test(node.moduleSpecifier.text)
    )
      for (const x of node.importClause?.namedBindings?.elements ?? [])
        if (/^exec(Sync)?$/.test((x.propertyName ?? x.name).text))
          shells.add(x.name.text);
    if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      const called = nameOf(node.expression);
      const [first] = node.arguments ?? [];
      const plain = ts.isIdentifier(node.expression);
      if (plain && /^(eval|Function)$/.test(called))
        add(`${called} runs text as code`);
      if (/^(setTimeout|setInterval)$/.test(called) && first && isText(first))
        add(`${called} runs text as code`);
      if (plain && shells.has(called) && first && !isText(first))
        add("a shell runs text that was put together");
      if (/^(insertAdjacentHTML|createContextualFragment)$/.test(called))
        add(called + " writes HTML that nobody cleaned");
      if (
        /^write(ln)?$/.test(called) &&
        node.expression.expression?.getText() === "document"
      )
        add("document.write writes HTML that nobody cleaned");
      if (called?.startsWith("bypassSecurityTrust"))
        add(called + " switches the protection of Angular off");
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      markup.test(nameOf(node.left) ?? "")
    )
      add(nameOf(node.left) + " writes HTML that nobody cleaned");
    if (ts.isPropertyAssignment(node)) {
      const { kind } = node.initializer;
      if (nameOf(node) === "shell" && kind === ts.SyntaxKind.TrueKeyword)
        add("a shell runs the command");
      if (
        nameOf(node) === "rejectUnauthorized" &&
        kind === ts.SyntaxKind.FalseKeyword
      )
        add("certificates are not checked");
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found.map(({ at, problem }) => ({
    line: file.getLineAndCharacterOfPosition(at).line + 1,
    problem,
  }));
}

if (import.meta.main) {
  const names = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  );
  let problems = 0;
  let checked = 0;
  for (const name of names.split("\0").filter(Boolean)) {
    let content;
    try {
      content = readFileSync(name);
    } catch {
      continue; // Deleted, or a link to a folder.
    }
    if (content.includes(0)) continue;
    checked++;
    const text = content.toString("utf8");
    const all = hiddenIn(text);
    if (/\.([cm]?[jt]s|[jt]sx)$/.test(name)) all.push(...unsafeIn(text, name));
    if (/\.md$/.test(name))
      for (const { line, code } of snippetsOf(text))
        all.push(...unsafeIn(code).map((x) => ({ ...x, line: line + x.line })));
    for (const { line, problem } of all)
      console.error(`${name}:${line} ${problem}`);
    problems += all.length;
  }
  console.log(`Content checks: ${checked} files, ${problems} problems`);
  if (problems) process.exit(1);
}
