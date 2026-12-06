import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { resolve } from 'path'

// Run every test in the building's time zone, whatever the machine is set to
// (GitHub's runners are on UTC). The week rolls over at local midnight and the
// tests cross the days the clocks change, so the zone has to be fixed. Set
// here, before the test workers start, so they inherit it.
process.env.TZ = 'America/New_York'

// Separate from vite.config.ts so tests don't load the PWA plugin. The alias,
// the Vue plugin and __BUILD_DATE__ have to mirror that file, or components
// and composables cannot be imported from a test.
//
// Tests run in Node by default. A test that needs a page (mounting App.vue)
// opts in with a `// @vitest-environment happy-dom` comment on its first line.
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  define: {
    __BUILD_DATE__: JSON.stringify('test'),
  },
  test: {
    globals: true,
    // The tests gate the deploy, so they must not fail just because the build
    // machine is slow. The default limit is 5 s per test, and the first test
    // that loads date-fns spends over a second on that alone even on an idle
    // machine; slowed down four times, it ran out of time. Real failures are
    // still reported at once: the limit only matters for a test that hangs.
    testTimeout: 30_000,
  },
})
