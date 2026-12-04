import { readdirSync, readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';

export type HardcodedString = { file: string; line: number; text: string };

/** JSX props whose string values are shown to (or read out to) the user. */
const USER_FACING_PROPS = new Set([
  'title',
  'label',
  'placeholder',
  'accessibilityLabel',
  'accessibilityHint',
  'text',
]);

// Any letter in any script; symbols, digits and punctuation are allowed.
const HAS_LETTER = /\p{L}/u;

function addIfText(
  out: HardcodedString[],
  sf: ts.SourceFile,
  node: ts.Node,
  text: string
) {
  if (!HAS_LETTER.test(text)) return;
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
  out.push({ file: sf.fileName, line: line + 1, text: text.trim() });
}

/** Finds user-visible string literals in JSX of a .tsx source. */
export function findHardcodedStringsInSource(
  fileName: string,
  source: string
): HardcodedString[] {
  const sf = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const out: HardcodedString[] = [];

  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      addIfText(out, sf, node, node.getText(sf));
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      (ts.isStringLiteral(node.expression) ||
        ts.isNoSubstitutionTemplateLiteral(node.expression)) &&
      !ts.isJsxAttribute(node.parent)
    ) {
      addIfText(out, sf, node, node.expression.text);
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      ts.isTemplateExpression(node.expression) &&
      !ts.isJsxAttribute(node.parent)
    ) {
      // Only the literal parts of `...${x}...` count; substitutions are code.
      const tpl = node.expression;
      const literal = [
        tpl.head.text,
        ...tpl.templateSpans.map((s) => s.literal.text),
      ];
      addIfText(out, sf, node, literal.join(' '));
    } else if (
      ts.isJsxAttribute(node) &&
      USER_FACING_PROPS.has(node.name.getText(sf)) &&
      node.initializer
    ) {
      const init = node.initializer;
      if (ts.isStringLiteral(init)) {
        addIfText(out, sf, node, init.text);
      } else if (
        ts.isJsxExpression(init) &&
        init.expression &&
        (ts.isStringLiteral(init.expression) ||
          ts.isNoSubstitutionTemplateLiteral(init.expression))
      ) {
        addIfText(out, sf, node, init.expression.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

export function listTsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === '__tests__' || name === 'node_modules'
        ? []
        : listTsxFiles(full);
    }
    return name.endsWith('.tsx') ? [full] : [];
  });
}

export function findHardcodedStrings(dir: string): HardcodedString[] {
  return listTsxFiles(dir).flatMap((file) =>
    findHardcodedStringsInSource(file, readFileSync(file, 'utf8'))
  );
}
