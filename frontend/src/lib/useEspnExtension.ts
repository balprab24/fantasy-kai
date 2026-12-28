"use client";

import { EXTENSION_ID, takesExtension } from "./espnExtension";
import { useHydrated } from "./useHydrated";

/** Whether to offer the ESPN extension: it is out, and this browser takes it. Not whether it is installed. */
export function useEspnExtension(): boolean {
  return useHydrated() && EXTENSION_ID !== null && takesExtension(navigator as Parameters<typeof takesExtension>[0]);
}
