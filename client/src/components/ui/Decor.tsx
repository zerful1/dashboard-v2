import { Component, type ReactNode } from "react";

/** What may fail without taking the rest along: decoration, which leaves nothing behind, or a page, which says so. */
export class Decor extends Component<{ children: ReactNode; instead?: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.instead : this.props.children;
  }
}
