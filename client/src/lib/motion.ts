import { useStill } from "@/hooks/useWide";

/** False when the OS asks for reduced motion; every animated component branches on it. */
export const useMotionSafe = (): boolean => !useStill();
