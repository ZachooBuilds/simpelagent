import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    clean: true,
    external: ["react", "react-dom"],
  },
  {
    entry: { react: "src/react.tsx" },
    format: ["esm", "cjs"],
    dts: true,
    external: [
      "react",
      "react-dom",
      "convex",
      "convex/react",
      "@convex-dev/agent",
      "@convex-dev/agent/react",
      "@openuidev/react-ui",
      "@openuidev/lang-react",
      "lucide-react",
      "motion",
      "motion/react",
      "zod",
    ],
  },
]);
