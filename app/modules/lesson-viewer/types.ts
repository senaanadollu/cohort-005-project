import type { loadLessonPage } from "./lib/load";

export type { RenderedComment } from "./lib/thread";

/** What the lesson page loader returns: the locked view or the full one. */
export type LessonPageData = Awaited<ReturnType<typeof loadLessonPage>>;
