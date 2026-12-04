// Fails when a module under app/modules/ has no test file in its tests/
// folder. A module is a deep module: its behaviour is only safe to change
// when a test calls it through its entry points.
// Usage: node scripts/check-module-tests.js

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const MODULES_ROOT = "app/modules";
const TEST_FILE = /\.test\.tsx?$/;

const hasTests = (moduleDir) => {
  const testsDir = join(moduleDir, "tests");
  return (
    existsSync(testsDir) &&
    readdirSync(testsDir).some((file) => TEST_FILE.test(file))
  );
};

const untested = readdirSync(MODULES_ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(MODULES_ROOT, entry.name))
  .filter((moduleDir) => !hasTests(moduleDir));

if (untested.length > 0) {
  console.error("These modules have no tests:\n");
  for (const moduleDir of untested) {
    console.error(`  ${moduleDir}/tests/ has no *.test.ts file`);
  }
  console.error(`
Add tests that call the module through its entry points. When the module
reads the global db or the session, give it a seam first: take the db as an
argument, the way createInstructorAnalytics(db) does. See
app/modules/README.md.`);
  process.exit(1);
}
