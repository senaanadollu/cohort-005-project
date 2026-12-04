import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as schema from "~/db/schema";
import type { Notifications } from "~/lib/notifications.server";
import type { createCoursePermissions } from "~/modules/permissions/course-permissions.server";

export type Db = BetterSQLite3Database<typeof schema>;

/** Everything the lesson viewer reaches outside itself. */
export type LessonViewerDeps = {
  db: Db;
  permissions: ReturnType<typeof createCoursePermissions>;
  notifications: () => Promise<Notifications>;
};
