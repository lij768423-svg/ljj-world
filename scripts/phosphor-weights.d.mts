import type { Plugin } from "vite";
export function phosphorWeights(): Plugin;
export function usedWeights(files: string[]): Map<string, Set<string> | null>;
