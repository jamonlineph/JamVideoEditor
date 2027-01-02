import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    conditions: ["@jamcut/source"],
  },
  ssr: {
    resolve: {
      conditions: ["@jamcut/source"],
    },
  },
  test: {
    // As long as the other waits in the tests: a busy machine can take over a second to answer.
    expect: { poll: { timeout: 10_000 } },
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    pool: "forks",
  },
});
