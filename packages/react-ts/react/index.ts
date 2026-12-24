/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 *
 */
import '../react-ts-globals'; // the port's ambient types (react-ts-globals.ts)
import * as ReactModule from './src/ReactExports';
// Keep in sync with https://github.com/facebook/flow/blob/main/lib/react.js
export type ElementType = React.ElementType;
export type Element<C> = React.ReactElement<React.ComponentProps<C>>;
export type MixedElement = React.ReactElement<React.ComponentProps<ElementType>>;
export type Key = React.Key;
export type Node = React.ReactNode;
export type Context<T> = React.Context<T>;
export type Portal = React.ReactPortal;
export type RefSetter<I> = React.RefSetter<I>;
export type ElementProps<C> = React.ComponentProps<C>;
export type ElementConfig<C> = React.ComponentProps<C>;
export type ElementRef<C> = React.ElementRef<C>;
export type ChildrenArray<T> = ReadonlyArray<Array<T> | T> | T;
export * from './src/ReactExports';
/** The module as one object, `import React from "react"`, as npm's CommonJS React gives it through interop: its own namespace,
 * so that `React.Component` is the class itself (an object literal would hold the class as a value). */
export default ReactModule;
