/// <reference types="node" />
// Run: npx tsx lib/a11y-web.check.ts
// Dependency-free check ensuring every JSX opening tag in app/ and components/ that uses
// `accessibilityState` also carries at least one `aria-*` prop for react-native-web 0.21.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

interface A11yViolation {
  file: string;
  line: number;
  tag: string;
}

function expectEqual(actual: unknown, expected: unknown, name: string): void {
  if (actual !== expected) {
    throw new Error(`${name}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function propertyNameText(name: ts.PropertyName): string | null {
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) {
    return name.text;
  }
  if (ts.isIdentifier(name)) {
    return name.text;
  }
  return null;
}

function hasAriaAttribute(attributes: ts.JsxAttributes, sourceFile: ts.SourceFile): boolean {
  for (const prop of attributes.properties) {
    if (ts.isJsxAttribute(prop)) {
      if (prop.name.getText(sourceFile).startsWith('aria-')) {
        return true;
      }
      continue;
    }
    if (ts.isJsxSpreadAttribute(prop)) {
      const expr = unwrapExpression(prop.expression);
      if (!ts.isObjectLiteralExpression(expr)) continue;
      for (const objProp of expr.properties) {
        if (!ts.isPropertyAssignment(objProp)) continue;
        const key = propertyNameText(objProp.name);
        if (key !== null && key.startsWith('aria-')) {
          return true;
        }
      }
    }
  }
  return false;
}

function findBareAccessibilityState(filePath: string, content: string): A11yViolation[] {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations: A11yViolation[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const accessibilityStateProp = node.attributes.properties.find(
        (prop): prop is ts.JsxAttribute =>
          ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'accessibilityState',
      );
      if (accessibilityStateProp && !hasAriaAttribute(node.attributes, sourceFile)) {
        const line = sourceFile.getLineAndCharacterOfPosition(accessibilityStateProp.getStart(sourceFile)).line + 1;
        violations.push({
          file: filePath,
          line,
          tag: node.tagName.getText(sourceFile),
        });
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violations;
}

function collectTsxFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files.sort();
}

check('flags bare accessibilityState on Pressable with exact line', () => {
  const sample = [
    'const Demo = () => (',
    '  <Pressable',
    '    accessibilityRole="tab"',
    '    accessibilityState={{ selected: true }}',
    '  />',
    ');',
  ].join('\n');
  const found = findBareAccessibilityState('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 4, 'violation line');
  expectEqual(found[0]?.tag, 'Pressable', 'violation tag');
});

check('flags bare accessibilityState after arrow-function style prop', () => {
  const sample = [
    'const Demo = () => (',
    '  <Pressable',
    '    style={({ pressed }) => [pressed && { opacity: 0.7 }]}',
    '    accessibilityState={{ disabled: true }}',
    '  />',
    ');',
  ].join('\n');
  const found = findBareAccessibilityState('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 4, 'violation line');
});

check('flags bare accessibilityState after JSX text with apostrophe', () => {
  const sample = [
    'const Demo = () => (',
    '  <View>',
    "    <Text>Don't miss this</Text>",
    '    <TouchableOpacity',
    '      accessibilityState={{ busy: true }}',
    '    />',
    '  </View>',
    ');',
  ].join('\n');
  const found = findBareAccessibilityState('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 5, 'violation line');
  expectEqual(found[0]?.tag, 'TouchableOpacity', 'violation tag');
});

check('passes accessibilityState paired with direct aria-disabled', () => {
  const sample = [
    'const Demo = () => (',
    '  <GesturePressable',
    '    accessibilityState={{ disabled }}',
    '    aria-disabled={disabled}',
    '  />',
    ');',
  ].join('\n');
  expectEqual(findBareAccessibilityState('demo.tsx', sample).length, 0, 'violation count');
});

check('passes accessibilityState paired with spread aria-pressed object', () => {
  const sample = [
    'const Demo = () => (',
    '  <Pressable',
    '    accessibilityState={{ selected: isBookmarked }}',
    "    {...({ 'aria-pressed': isBookmarked } as object)}",
    '  />',
    ');',
  ].join('\n');
  expectEqual(findBareAccessibilityState('demo.tsx', sample).length, 0, 'violation count');
});

check('ignores commented accessibilityState and aria-only tags', () => {
  const sample = [
    'const Demo = () => (',
    '  // <Pressable accessibilityState={{ selected: true }} />',
    '  <Pressable',
    '    aria-checked={true}',
    '    aria-busy={false}',
    '  />',
    ');',
  ].join('\n');
  expectEqual(findBareAccessibilityState('demo.tsx', sample).length, 0, 'violation count');
});

check('all app/ and components/ TSX tags with accessibilityState include an aria-* prop', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const appFiles = collectTsxFiles(path.join(rootDir, 'app'));
  const componentFiles = collectTsxFiles(path.join(rootDir, 'components'));

  if (appFiles.length === 0) throw new Error('expected .tsx files under app/');
  if (componentFiles.length === 0) throw new Error('expected .tsx files under components/');

  const violations: A11yViolation[] = [];
  for (const filePath of [...appFiles, ...componentFiles]) {
    const content = fs.readFileSync(filePath, 'utf8');
    violations.push(...findBareAccessibilityState(filePath, content));
  }

  if (violations.length > 0) {
    const details = violations
      .map((v) => `${path.relative(rootDir, v.file)}:${v.line} (<${v.tag}>)`)
      .join('\n');
    throw new Error(`accessibilityState without aria-* found:\n${details}`);
  }
});

console.log(`a11y-web: ${passed} checks passed`);
