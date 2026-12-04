import { loadLessonPage } from "./lib/load";
import { runLessonAction } from "./lib/act";

/**
 * The lesson page's data and writes. `lessonPage` resolves the locked or full
 * view for whoever is asking; `lessonAction` runs one posted intent after
 * checking its own capability, since a loader guard does not cover an action.
 */
export const lessonPage = loadLessonPage;
export const lessonAction = runLessonAction;
