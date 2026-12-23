import { useReducedMotion } from "motion/react";

/** False when the OS asks for reduced motion; every animated component branches on it. */
export function useMotionSafe(): boolean {
  return !useReducedMotion();
}
