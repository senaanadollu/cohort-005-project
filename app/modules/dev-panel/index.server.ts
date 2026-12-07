import { db } from "~/db";
import { loadDevPanel, type Db } from "./lib/dev-panel";

/**
 * What the DevUI panel shows, bound to a database. The app uses `devPanel`;
 * tests build their own against a test database.
 */
export function createDevPanel(database: Db) {
  return {
    /**
     * Every user to switch to, the signed-in one (null when signed out or
     * when the session points at a deleted user), and the dev country with
     * its PPP tier.
     */
    load(request: Request) {
      return loadDevPanel(database, request);
    },
  };
}

// Pure so a route importing this only for its loader doesn't pull the
// database into the client bundle (see `~/db`).
export const devPanel = /* @__PURE__ */ createDevPanel(db);
