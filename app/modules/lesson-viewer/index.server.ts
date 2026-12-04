import { db } from "~/db";
import { defaultNotifications } from "~/lib/notifications.server";
import { createCoursePermissions } from "~/modules/permissions/course-permissions.server";
import { loadLessonPage } from "./lib/load";
import { runLessonAction } from "./lib/act";
import type { Db, LessonViewerDeps } from "./lib/deps";

/**
 * The lesson page bound to a database. The app uses `lessonViewer`, which
 * reads the app database and sends real Notifications; tests build their own
 * against a test database and a fake.
 */
export function createLessonViewer(
  database: Db,
  notifications: LessonViewerDeps["notifications"] = defaultNotifications
) {
  const deps: LessonViewerDeps = {
    db: database,
    permissions: createCoursePermissions(database),
    notifications,
  };

  return {
    /**
     * The lesson page for whoever is asking: the locked view (title, module
     * and course outline, with the reason) or the full one. A full view by
     * someone who can take the course marks the lesson in progress. Throws
     * 404 for an unknown course, a malformed lesson id, or a lesson from
     * another course.
     */
    page(request: Request, params: { slug: string; lessonId: string }) {
      return loadLessonPage(deps, request, params);
    },

    /**
     * Runs one posted intent after checking its own capability, since a
     * loader guard does not cover an action. Throws 400 for an unknown
     * intent, then 404, 401 and 403 as the permission check does. A mistake
     * the person can correct comes back as `{ ok: false, error }`.
     */
    act(
      request: Request,
      params: { slug: string; lessonId: string },
      now: Date
    ) {
      return runLessonAction(deps, { request, params, now });
    },
  };
}

// Pure so a route importing this only for its loader doesn't pull the
// database into the client bundle (see `~/db`).
export const lessonViewer = /* @__PURE__ */ createLessonViewer(db);
