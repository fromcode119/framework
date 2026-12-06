import ts from 'typescript';

/**
 * Which imported names a file uses as VALUES — the ones that survive compilation.
 *
 * The codebase writes no `import type`: tsc, esbuild and SWC all drop an import whose names appear only
 * in type positions, so the keyword says nothing the compiler does not already know. A guard that cares
 * whether an import reaches runtime therefore cannot read the keyword; it has to look at how each name
 * is used. This is that look, shared by every guard that asks the question.
 */
export class ValueImportReader {
  static parse(file: string, text: string): ts.SourceFile {
    return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  }

  /**
   * The names imported from a module `matches` accepts that the file uses outside a type position,
   * reported by the name the module exports (`default` for a default import, `*` for a namespace).
   */
  static valueImports(source: ts.SourceFile, matches: (specifier: string) => boolean): string[] {
    const candidates = new Map<string, string>();

    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) continue;
      if (!ts.isStringLiteralLike(statement.moduleSpecifier)) continue;
      if (!matches(statement.moduleSpecifier.text)) continue;
      const clause = statement.importClause;
      if (!clause || clause.isTypeOnly) continue;
      if (clause.name) candidates.set(clause.name.text, 'default');
      const bindings = clause.namedBindings;
      if (!bindings) continue;
      if (ts.isNamespaceImport(bindings)) {
        candidates.set(bindings.name.text, '*');
        continue;
      }
      for (const element of bindings.elements) {
        if (element.isTypeOnly) continue;
        candidates.set(element.name.text, (element.propertyName ?? element.name).text);
      }
    }
    if (!candidates.size) return [];

    const used = new Set<string>();
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) && candidates.has(node.text) && !ValueImportReader.inTypePosition(node)) {
        used.add(candidates.get(node.text) as string);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return [...used];
  }

  /**
   * The modules this file still imports after compilation: a side-effect import, or one at least one of
   * whose names is used as a value. An import whose every name is a type is dropped, so it loads nothing.
   */
  static valueSpecifiers(source: ts.SourceFile): string[] {
    const out = new Set<string>();
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier)) continue;
      const specifier = statement.moduleSpecifier.text;
      if (!statement.importClause || ValueImportReader.valueImports(source, (other) => other === specifier).length) {
        out.add(specifier);
      }
    }
    return [...out];
  }

  /** Is this identifier inside a type annotation, and therefore erased before any bundle sees it? */
  private static inTypePosition(node: ts.Node): boolean {
    for (let current: ts.Node | undefined = node.parent; current; current = current.parent) {
      if (ts.isTypeNode(current) || ts.isTypeAliasDeclaration(current) || ts.isInterfaceDeclaration(current)) return true;
      // `typeof X` in a type query is erased with the annotation it sits in.
      if (ts.isTypeQueryNode(current)) return true;
      if (ts.isImportDeclaration(current)) return true;
      // `class C implements I` — the heritage clause of an interface is erased too.
      if (ts.isHeritageClause(current) && current.token === ts.SyntaxKind.ImplementsKeyword) return true;
    }
    return false;
  }
}
