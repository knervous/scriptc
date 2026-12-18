// This file was modified from scriptc (Apache-2.0); see MODIFICATIONS.md.
/** Node entry for declaration projection. Syntax passes are shared with
 * the native compiler; this module only obtains their source ASTs. */
import * as syntax from "./npm-static-declaration-syntax.js";
import { nodeFrontendServices } from "./services-node.js";
import type { NpmStaticDeclarationOverloads, NpmStaticDeclarationProperties, NpmStaticOverloadRewrite, NpmStaticRuntimeClassTarget, NpmStaticDeclarationFunctions, NpmStaticDeclarationTypes } from "./npm-static-declaration-syntax.js";
export type { NpmStaticDeclarationFunctions, NpmStaticDeclarationType, NpmStaticDeclarationTypes, NpmStaticOverloadParameter, NpmStaticOverloadSignature, NpmStaticDeclarationOverloads, NpmStaticDeclarationProperties, NpmStaticOverloadRewrite, NpmStaticRuntimeClassTarget } from "./npm-static-declaration-syntax.js";

export function applyNpmStaticNullableClassFields(
  path: string,
  source: string,
): NpmStaticOverloadRewrite | null {
  return syntax.applyNpmStaticNullableClassFields(
    nodeFrontendServices().parse(path, source, "js"),
    source,
  );
}

export function applyNpmStaticFindReturnWidening(
  path: string,
  source: string,
): NpmStaticOverloadRewrite | null {
  return syntax.applyNpmStaticFindReturnWidening(
    nodeFrontendServices().parse(path, source, "js"),
    source,
  );
}

export function applyNpmStaticDeclaredReturns(
  path: string,
  source: string,
  declarationPath: string,
  declarationText: string,
  moduleSpecifier: string,
): NpmStaticOverloadRewrite | null {
  return syntax.applyNpmStaticDeclaredReturns(
    nodeFrontendServices().parse(path, source, "js"),
    source,
    nodeFrontendServices().parse(declarationPath, declarationText, "ts"),
    moduleSpecifier,
  );
}

export function applyNpmStaticJsDocNamepaths(path: string, source: string): string | null {
  return syntax.applyNpmStaticJsDocNamepaths(
    nodeFrontendServices().parse(path, source, "js"),
    source,
  );
}

export function parseNpmStaticDeclarationOverloads(
  path: string,
  source: string,
): NpmStaticDeclarationOverloads {
  return syntax.parseNpmStaticDeclarationOverloads(
    nodeFrontendServices().parse(path, source, "ts"),
  );
}

export function parseNpmStaticDeclarationProperties(
  path: string,
  source: string,
): NpmStaticDeclarationProperties {
  return syntax.parseNpmStaticDeclarationProperties(
    nodeFrontendServices().parse(path, source, "ts"),
  );
}

export function npmStaticDeclarationReexports(path: string, source: string): readonly string[] {
  return syntax.npmStaticDeclarationReexports(nodeFrontendServices().parse(path, source, "ts"));
}

export function npmStaticRuntimeClassTargets(
  path: string,
  source: string,
  classNames: ReadonlySet<string>,
): ReadonlyMap<string, NpmStaticRuntimeClassTarget> {
  return syntax.npmStaticRuntimeClassTargets(
    nodeFrontendServices().parse(path, source, "js"),
    source,
    classNames,
  );
}

export function applyNpmStaticDeclarationOverloads(
  path: string,
  source: string,
  declarations: NpmStaticDeclarationOverloads,
): NpmStaticOverloadRewrite | null {
  if (declarations.size === 0) return null;
  return syntax.applyNpmStaticDeclarationOverloads(
    nodeFrontendServices().parse(path, source, "js"),
    source,
    declarations,
  );
}

export function applyNpmStaticDeclarationProperties(
  path: string,
  source: string,
  declarations: NpmStaticDeclarationProperties,
): NpmStaticOverloadRewrite | null {
  if (declarations.size === 0) return null;
  return syntax.applyNpmStaticDeclarationProperties(
    nodeFrontendServices().parse(path, source, "js"),
    source,
    declarations,
  );
}

export function parseNpmStaticDeclarationFunctions(path: string, source: string): NpmStaticDeclarationFunctions {
  return syntax.parseNpmStaticDeclarationFunctions(nodeFrontendServices().parse(path, source, "ts"));
}

export function applyNpmStaticDeclarationFunctions(path: string, source: string, declarations: NpmStaticDeclarationFunctions): NpmStaticOverloadRewrite | null {
  if (declarations.size === 0) return null;
  return syntax.applyNpmStaticDeclarationFunctions(nodeFrontendServices().parse(path, source, "js"), source, declarations);
}

export function parseNpmStaticDeclarationTypes(path: string, source: string): NpmStaticDeclarationTypes {
  return syntax.parseNpmStaticDeclarationTypes(nodeFrontendServices().parse(path, source, "ts"));
}

export const npmStaticDeclarationTypedefs = syntax.npmStaticDeclarationTypedefs;
