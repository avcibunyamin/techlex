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

interface NestedPressableViolation {
  file: string;
  line: number;
  tag: string;
  parentTag: string;
  parentLine: number;
}

const PRESSABLE_TAGS = new Set([
  'Pressable',
  'TouchableOpacity',
  'TouchableHighlight',
  'TouchableWithoutFeedback',
  'GesturePressable',
  'AnimatedPressable',
]);

function isPressableTagName(tagName: ts.JsxTagNameExpression, sourceFile: ts.SourceFile): boolean {
  const fullName = tagName.getText(sourceFile);
  if (PRESSABLE_TAGS.has(fullName)) return true;
  if (ts.isPropertyAccessExpression(tagName)) {
    return PRESSABLE_TAGS.has(tagName.name.text);
  }
  return false;
}

function findNestedPressables(filePath: string, content: string): NestedPressableViolation[] {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations: NestedPressableViolation[] = [];

  const visit = (node: ts.Node, enclosing: { tag: string; line: number } | null): void => {
    if (ts.isJsxElement(node)) {
      const tagName = node.openingElement.tagName;
      const tag = tagName.getText(sourceFile);
      const isPressable = isPressableTagName(tagName, sourceFile);
      const line = sourceFile.getLineAndCharacterOfPosition(node.openingElement.getStart(sourceFile)).line + 1;

      if (isPressable && enclosing) {
        violations.push({
          file: filePath,
          line,
          tag,
          parentTag: enclosing.tag,
          parentLine: enclosing.line,
        });
      }

      // Do not propagate enclosing pressable into JSX attributes; only walk children subtree.
      for (const prop of node.openingElement.attributes.properties) {
        visit(prop, null);
      }

      const nextEnclosing = isPressable ? { tag, line } : enclosing;
      for (const child of node.children) {
        visit(child, nextEnclosing);
      }
      return;
    }

    if (ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sourceFile);
      const isPressable = isPressableTagName(node.tagName, sourceFile);
      const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

      if (isPressable && enclosing) {
        violations.push({
          file: filePath,
          line,
          tag,
          parentTag: enclosing.tag,
          parentLine: enclosing.line,
        });
      }

      for (const prop of node.attributes.properties) {
        visit(prop, null);
      }
      return;
    }

    ts.forEachChild(node, (child) => visit(child, enclosing));
  };

  visit(sourceFile, null);
  return violations;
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

interface SwipeCardFaceAriaSummary {
  frontFaces: number;
  frontWithAriaHidden: number;
  backFaces: number;
  backWithAriaHidden: number;
}

function hasNamedAriaAttribute(
  attributes: ts.JsxAttributes,
  sourceFile: ts.SourceFile,
  attrName: string,
): boolean {
  for (const prop of attributes.properties) {
    if (ts.isJsxAttribute(prop)) {
      if (prop.name.getText(sourceFile) === attrName) {
        return true;
      }
      continue;
    }
    if (ts.isJsxSpreadAttribute(prop)) {
      const expr = unwrapExpression(prop.expression);
      if (!ts.isObjectLiteralExpression(expr)) continue;
      for (const objProp of expr.properties) {
        if (!ts.isPropertyAssignment(objProp)) continue;
        if (propertyNameText(objProp.name) === attrName) {
          return true;
        }
      }
    }
  }
  return false;
}

function nodeContainsStyleProp(node: ts.Node, stylePropName: string): boolean {
  let found = false;
  const walk = (current: ts.Node): void => {
    if (found) return;
    if (
      ts.isPropertyAccessExpression(current) &&
      ts.isIdentifier(current.expression) &&
      current.expression.text === 'styles' &&
      current.name.text === stylePropName
    ) {
      found = true;
      return;
    }
    ts.forEachChild(current, walk);
  };
  walk(node);
  return found;
}

function inspectSwipeCardFaceAriaHidden(filePath: string, content: string): SwipeCardFaceAriaSummary {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const summary: SwipeCardFaceAriaSummary = {
    frontFaces: 0,
    frontWithAriaHidden: 0,
    backFaces: 0,
    backWithAriaHidden: 0,
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const styleAttr = node.attributes.properties.find(
        (prop): prop is ts.JsxAttribute =>
          ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'style',
      );
      if (styleAttr?.initializer) {
        const hasAriaHidden = hasNamedAriaAttribute(node.attributes, sourceFile, 'aria-hidden');
        if (nodeContainsStyleProp(styleAttr.initializer, 'frontFace')) {
          summary.frontFaces += 1;
          if (hasAriaHidden) summary.frontWithAriaHidden += 1;
        }
        if (nodeContainsStyleProp(styleAttr.initializer, 'backFace')) {
          summary.backFaces += 1;
          if (hasAriaHidden) summary.backWithAriaHidden += 1;
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return summary;
}

function nodeContainsFlipCall(node: ts.Node): boolean {
  let found = false;
  const walk = (current: ts.Node): void => {
    if (found) return;
    if (ts.isCallExpression(current)) {
      const callee = unwrapExpression(current.expression);
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'flip') {
        found = true;
        return;
      }
    }
    ts.forEachChild(current, walk);
  };
  walk(node);
  return found;
}

function hasButtonRole(attributes: ts.JsxAttributes, sourceFile: ts.SourceFile): boolean {
  const roleAttr = attributes.properties.find(
    (prop): prop is ts.JsxAttribute =>
      ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'accessibilityRole',
  );
  if (!roleAttr?.initializer) return false;
  if (ts.isStringLiteral(roleAttr.initializer)) {
    return roleAttr.initializer.text === 'button';
  }
  if (ts.isJsxExpression(roleAttr.initializer) && roleAttr.initializer.expression) {
    const expr = unwrapExpression(roleAttr.initializer.expression);
    return ts.isStringLiteral(expr) && expr.text === 'button';
  }
  return false;
}

function hasNonEmptyAccessibilityLabel(attributes: ts.JsxAttributes, sourceFile: ts.SourceFile): boolean {
  const labelAttr = attributes.properties.find(
    (prop): prop is ts.JsxAttribute =>
      ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'accessibilityLabel',
  );
  if (!labelAttr?.initializer) return false;
  if (ts.isStringLiteral(labelAttr.initializer)) {
    return labelAttr.initializer.text.trim().length > 0;
  }
  if (ts.isJsxExpression(labelAttr.initializer) && labelAttr.initializer.expression) {
    const expr = unwrapExpression(labelAttr.initializer.expression);
    if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
      return expr.text.trim().length > 0;
    }
    return true;
  }
  return false;
}

function countLabeledFlipPressables(filePath: string, content: string): number {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = new Map<string, ts.Node[]>();

  const collectDecls = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const list = declarations.get(node.name.text) ?? [];
      list.push(node.initializer);
      declarations.set(node.name.text, list);
    } else if (ts.isFunctionDeclaration(node) && node.name) {
      const list = declarations.get(node.name.text) ?? [];
      list.push(node);
      declarations.set(node.name.text, list);
    }
    ts.forEachChild(node, collectDecls);
  };
  collectDecls(sourceFile);

  let count = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (
        isPressableTagName(node.tagName, sourceFile) &&
        hasButtonRole(node.attributes, sourceFile) &&
        hasNonEmptyAccessibilityLabel(node.attributes, sourceFile)
      ) {
        const onPressAttr = node.attributes.properties.find(
          (prop): prop is ts.JsxAttribute =>
            ts.isJsxAttribute(prop) && prop.name.getText(sourceFile) === 'onPress',
        );
        if (onPressAttr?.initializer && ts.isJsxExpression(onPressAttr.initializer) && onPressAttr.initializer.expression) {
          const expr = unwrapExpression(onPressAttr.initializer.expression);
          if (nodeContainsFlipCall(expr)) {
            count += 1;
          } else if (ts.isIdentifier(expr)) {
            const matching = declarations.get(expr.text) ?? [];
            if (matching.some(nodeContainsFlipCall)) {
              count += 1;
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return count;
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

/** Pressables with onPress but no role: screen readers do not call them buttons and Space does not press them on web. */
function findPressablesWithoutRole(filePath: string, content: string): string[] {
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && isPressableTagName(node.tagName, sourceFile)) {
      const names = node.attributes.properties.map((p) => (ts.isJsxAttribute(p) ? p.name.getText(sourceFile) : '...'));
      if (names.includes('onPress') && !names.some((n) => n === 'accessibilityRole' || n === 'role' || n === '...')) {
        found.push(`${filePath}:${sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
}

check('flags a Pressable with onPress and no role', () => {
  const sample = [
    'const Demo = () => (',
    '  <View>',
    '    <Pressable onPress={() => {}}>No role</Pressable>',
    '    <Pressable onPress={() => {}} accessibilityRole="button">Role</Pressable>',
    '    <Pressable style={{}}>Not pressable by the user</Pressable>',
    '  </View>',
    ');',
  ].join('\n');
  const found = findPressablesWithoutRole('demo.tsx', sample);
  expectEqual(found.join(), 'demo.tsx:3', 'missing roles');
});

check('every Pressable has a role (account and payment screens are left as they are)', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const left = ['login', 'paywall', 'profile', 'PaywallModal', 'ForgotPasswordModal', 'SyncConflictModal'];
  const files = [...collectTsxFiles(path.join(rootDir, 'app')), ...collectTsxFiles(path.join(rootDir, 'components'))];
  const found = files
    .filter((file) => !left.includes(path.basename(file, '.tsx')))
    .flatMap((file) => findPressablesWithoutRole(path.relative(rootDir, file), fs.readFileSync(file, 'utf8')));
  expectEqual(found.join('\n'), '', 'pressables without a role');
});

check('flags direct nested Pressable inside Pressable', () => {
  const sample = [
    'const Demo = () => (',
    '  <Pressable onPress={() => {}}>',
    '    <Pressable onPress={() => {}} />',
    '  </Pressable>',
    ');',
  ].join('\n');
  const found = findNestedPressables('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 3, 'violation line');
  expectEqual(found[0]?.tag, 'Pressable', 'violation tag');
  expectEqual(found[0]?.parentTag, 'Pressable', 'parent tag');
  expectEqual(found[0]?.parentLine, 2, 'parent line');
});

check('flags nested TouchableOpacity inside Pressable through View and conditional', () => {
  const sample = [
    'const Demo = ({ show }: { show: boolean }) => (',
    '  <Pressable onPress={() => {}}>',
    '    <View>',
    '      {show && (',
    '        <TouchableOpacity onPress={() => {}}>Inner</TouchableOpacity>',
    '      )}',
    '    </View>',
    '  </Pressable>',
    ');',
  ].join('\n');
  const found = findNestedPressables('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 5, 'violation line');
  expectEqual(found[0]?.tag, 'TouchableOpacity', 'violation tag');
  expectEqual(found[0]?.parentTag, 'Pressable', 'parent tag');
});

check('flags nested Pressable inside TouchableOpacity', () => {
  const sample = [
    'const Demo = () => (',
    '  <TouchableOpacity onPress={() => {}}>',
    '    <Pressable onPress={() => {}} />',
    '  </TouchableOpacity>',
    ');',
  ].join('\n');
  const found = findNestedPressables('demo.tsx', sample);
  expectEqual(found.length, 1, 'violation count');
  expectEqual(found[0]?.line, 3, 'violation line');
  expectEqual(found[0]?.parentTag, 'TouchableOpacity', 'parent tag');
});

check('passes sibling Pressables inside View and commented nested Pressable', () => {
  const sample = [
    'const Demo = () => (',
    '  <View>',
    '    <Pressable onPress={() => {}}>First</Pressable>',
    '    <Pressable onPress={() => {}}>Second</Pressable>',
    '    <TouchableOpacity onPress={() => {}}>',
    '      {/* <Pressable onPress={() => {}} /> */}',
    '      <Text>Valid</Text>',
    '    </TouchableOpacity>',
    '  </View>',
    ');',
  ].join('\n');
  expectEqual(findNestedPressables('demo.tsx', sample).length, 0, 'violation count');
});

check('no nested Pressable/TouchableOpacity in app/ and components/', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const appFiles = collectTsxFiles(path.join(rootDir, 'app'));
  const componentFiles = collectTsxFiles(path.join(rootDir, 'components'));

  // The sign-in page is left as it is: its language picker keeps the options inside the backdrop.
  const signInPage = path.join(rootDir, 'app', '(auth)', 'login.tsx');
  const violations: NestedPressableViolation[] = [];
  for (const filePath of [...appFiles, ...componentFiles]) {
    if (filePath === signInPage) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    violations.push(...findNestedPressables(filePath, content));
  }

  if (violations.length > 0) {
    const details = violations
      .map(
        (v) =>
          `${path.relative(rootDir, v.file)}:${v.line} (<${v.tag}> inside <${v.parentTag}> at line ${v.parentLine})`,
      )
      .join('\n');
    throw new Error(`Nested Pressable/TouchableOpacity found:\n${details}`);
  }
});

check('detects aria-hidden on both SwipeCard faces and flags missing backFace aria-hidden', () => {
  const valid = [
    'const Demo = ({ frontHidden, backHidden }: { frontHidden: boolean; backHidden: boolean }) => (',
    '  <View>',
    '    <Animated.View style={[styles.card, styles.frontFace]} aria-hidden={frontHidden} />',
    '    <Animated.View style={[styles.card, styles.backFace]} aria-hidden={backHidden} />',
    '  </View>',
    ');',
  ].join('\n');
  const ok = inspectSwipeCardFaceAriaHidden('demo.tsx', valid);
  expectEqual(ok.frontFaces, 1, 'valid frontFaces');
  expectEqual(ok.frontWithAriaHidden, 1, 'valid frontWithAriaHidden');
  expectEqual(ok.backFaces, 1, 'valid backFaces');
  expectEqual(ok.backWithAriaHidden, 1, 'valid backWithAriaHidden');

  const missingBack = [
    'const Demo = () => (',
    '  <View>',
    '    <Animated.View style={[styles.card, styles.frontFace]} aria-hidden={false} />',
    '    <Animated.View style={[styles.card, styles.backFace]} />',
    '  </View>',
    ');',
  ].join('\n');
  const bad = inspectSwipeCardFaceAriaHidden('demo.tsx', missingBack);
  expectEqual(bad.frontFaces, 1, 'bad frontFaces');
  expectEqual(bad.frontWithAriaHidden, 1, 'bad frontWithAriaHidden');
  expectEqual(bad.backFaces, 1, 'bad backFaces');
  expectEqual(bad.backWithAriaHidden, 0, 'bad backWithAriaHidden');
});

check('components/SwipeCard.tsx sets aria-hidden on both frontFace and backFace', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const swipeCardPath = path.join(rootDir, 'components', 'SwipeCard.tsx');
  const content = fs.readFileSync(swipeCardPath, 'utf8');
  const summary = inspectSwipeCardFaceAriaHidden(swipeCardPath, content);
  if (summary.frontFaces < 1) throw new Error('expected at least one styles.frontFace in SwipeCard.tsx');
  if (summary.backFaces < 1) throw new Error('expected at least one styles.backFace in SwipeCard.tsx');
  expectEqual(summary.frontWithAriaHidden, summary.frontFaces, 'frontFace aria-hidden count');
  expectEqual(summary.backWithAriaHidden, summary.backFaces, 'backFace aria-hidden count');
});

check('counts labeled button Pressable calling flip() via handler or inline', () => {
  const viaHandler = [
    'const Demo = () => {',
    '  const handleFlip = useCallback(() => { cardRef.current?.flip(); }, []);',
    '  return <Pressable onPress={handleFlip} accessibilityRole="button" accessibilityLabel={tr("learn.flipCard")} />;',
    '};',
  ].join('\n');
  expectEqual(countLabeledFlipPressables('demo.tsx', viaHandler), 1, 'via handler count');

  const viaInline = [
    'const Demo = () => (',
    '  <Pressable onPress={() => cardRef.current.flip()} accessibilityRole={"button"} accessibilityLabel="Flip card" />',
    ');',
  ].join('\n');
  expectEqual(countLabeledFlipPressables('demo.tsx', viaInline), 1, 'via inline count');
});

check('ignores flip Pressable missing accessibilityLabel or accessibilityRole="button"', () => {
  const sample = [
    'const Demo = () => (',
    '  <View>',
    '    <Pressable onPress={() => cardRef.current?.flip()} accessibilityRole="button" />',
    '    <Pressable onPress={() => cardRef.current?.flip()} accessibilityRole="button" accessibilityLabel="   " />',
    '    <Pressable onPress={() => cardRef.current?.flip()} accessibilityLabel="Flip card" />',
    '  </View>',
    ');',
  ].join('\n');
  expectEqual(countLabeledFlipPressables('demo.tsx', sample), 0, 'invalid flip pressable count');
});

check('components/CardDeck.tsx has a labeled button Pressable calling flip()', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cardDeckPath = path.join(rootDir, 'components', 'CardDeck.tsx');
  const content = fs.readFileSync(cardDeckPath, 'utf8');
  const count = countLabeledFlipPressables(cardDeckPath, content);
  if (count < 1) {
    throw new Error('expected at least one labeled button Pressable calling flip() in CardDeck.tsx');
  }
});

console.log(`a11y-web: ${passed} checks passed`);
