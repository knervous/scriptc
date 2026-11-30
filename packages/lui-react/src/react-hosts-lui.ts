// React hosting LUI: a React component that owns an empty container and lets a LUI program own everything inside it.
// React never reconciles the container's children; LUI never touches the container's own attributes. Inputs reach the
// program as messages on every React render that changes them; the program is remounted only when `mount` changes or
// the component's key does, never for a new props object. (createElement rather than JSX, so the package needs no JSX
// settings from whoever bundles it.)

import { createElement, useLayoutEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { program, type Next, type ProgramSpec } from '@scriptw/lui';

/** A mounted LUI widget, as its React host drives it. */
export interface LuiWidget<Props> {
  /** New inputs (the same object again is a no-op). */
  update(props: Props): void;
  /** Stops the widget: subscriptions, command scopes, DOM. Idempotent. */
  dispose(): void;
}

/** Starts a widget in `root` (an empty element the React host owns) with its first inputs. */
export type LuiMount<Props> = (root: Element, props: Props) => LuiWidget<Props>;

/**
 * A LUI program as a widget: `spec` makes the program from the first inputs, and `toMsg` turns each later change of
 * inputs into one of its messages (a props message).
 */
export function luiWidget<Props, Model, Msg>(spec: (props: Props) => ProgramSpec<Model, Msg>, toMsg: (props: Props) => Msg): LuiMount<Props> {
  return (root, first) => {
    const app = program<Model, Msg>(spec(first), root);
    let last = first;
    let live = true;
    return {
      update: (props) => {
        if (!live || props === last) return;
        last = props;
        app.send(toMsg(props));
        // Drawn now, not in a microtask: the handlers the widget's DOM runs belong to the drawn view, and React code
        // later in this commit (a parent's layout effect) may press them.
        app.flush();
      },
      dispose: () => {
        if (!live) return;
        live = false;
        app.dispose();
      },
    };
  };
}

/** A next model without effects: LUI's `only`, under a name that reads well in a widget spec. */
export const settle = <Model, Msg>(model: Model): Next<Model, Msg> => ({ model, cmds: [] });

export interface LuiHostProps<Props> {
  readonly mount: LuiMount<Props>;
  readonly props: Props;
  readonly className?: string;
  readonly style?: CSSProperties;
}

/**
 * The host. Mounts after React commits (a layout effect, so the widget is drawn before the browser paints), sends
 * changed inputs in the same commit (a layout effect, drawn at once), and disposes the mount it made. Passes React
 * Strict Mode's mount, unmount, mount: each setup makes its own widget and each cleanup disposes exactly that one.
 */
export function LuiHost<Props>({ mount, props, className, style }: LuiHostProps<Props>): ReactElement {
  const container = useRef<HTMLDivElement | null>(null);
  const widget = useRef<LuiWidget<Props> | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useLayoutEffect(() => {
    const root = container.current;
    if (root === null) return undefined;
    const made = mount(root, latest.current);
    widget.current = made;
    return () => {
      made.dispose();
      if (widget.current === made) widget.current = null;
    };
  }, [mount]);

  // A layout effect, not a passive one: a child's layout effects run before its parent's, so a parent's layout effect
  // in the same commit already reaches a widget holding the new inputs.
  useLayoutEffect(() => {
    widget.current?.update(props);
  }, [props]);

  return createElement('div', { ref: container, className, style, 'data-lui-host': '' });
}
