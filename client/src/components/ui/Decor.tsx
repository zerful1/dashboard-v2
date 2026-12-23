import { Component, type ReactNode } from "react";

/** Decoration that may fail without taking its page along: the screen that reports a crash is drawn with it too. */
export class Decor extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
