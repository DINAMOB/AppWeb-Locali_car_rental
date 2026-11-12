// Preloaded by Node scripts (npm run email:test) that import server modules.
// "server-only" throws outside Next's server bundle; in a CLI script there is no browser
// bundle to protect, so it resolves to an empty file here.
import { registerHooks } from "node:module";

const EMPTY = new URL("./server-only-empty.cjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: EMPTY, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
