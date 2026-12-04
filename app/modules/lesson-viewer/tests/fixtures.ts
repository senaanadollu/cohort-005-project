import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { fakeNotifications } from "~/lib/notifications.fake.server";
import { setCurrentUserId } from "~/lib/session";
import { markdown } from "~/lib/text";
import { createLessonViewer } from "../index.server";

export const NOW = new Date("2026-10-06T12:00:00.000Z");

const ORIGIN = "http://localhost:3000";

// Nothing in this module writes courses, lessons, quizzes or watch events, so
// those rows go in directly. Comments, Notes, Bookmarks, progress and quiz
// attempts are arranged through `act`.

/** A fresh database with one course, one module and a lesson viewer on it. */
export function createWorld() {
  const db = createTestDb();
  const base = seedBaseData(db);
  const notifications = fakeNotifications();
  const viewer = createLessonViewer(db, async () => notifications);
  const firstModule = addModule(db, base.course.id);
  return { db, ...base, notifications, viewer, firstModule };
}

export type World = ReturnType<typeof createWorld>;
type Lesson = typeof schema.lessons.$inferSelect;

export function addUser(
  db: TestDb,
  name: string,
  role = schema.UserRole.Student
) {
  const email = `${name.toLowerCase().replaceAll(" ", ".")}@example.com`;
  return db
    .insert(schema.users)
    .values({ name, email, role })
    .returning()
    .get();
}

export function addCourse(world: World, slug: string) {
  return world.db
    .insert(schema.courses)
    .values({
      title: slug,
      slug,
      description: "Another course",
      salesCopy: world.course.salesCopy,
      instructorId: world.instructor.id,
      categoryId: world.category.id,
      status: schema.CourseStatus.Published,
    })
    .returning()
    .get();
}

export function addModule(db: TestDb, courseId: number, position = 1) {
  return db
    .insert(schema.modules)
    .values({ courseId, title: `Module ${position}`, position })
    .returning()
    .get();
}

export function addLesson(
  db: TestDb,
  moduleId: number,
  values: Partial<typeof schema.lessons.$inferInsert> = {}
) {
  return db
    .insert(schema.lessons)
    .values({ moduleId, title: "A lesson", position: 1, ...values })
    .returning()
    .get();
}

export function enroll(db: TestDb, userId: number, courseId: number) {
  db.insert(schema.enrollments).values({ userId, courseId }).run();
}

/** A Student enrolled in the world's course. */
export function addStudent(world: World, name: string) {
  const student = addUser(world.db, name);
  enroll(world.db, student.id, world.course.id);
  return student;
}

/** A lesson with body text, in the world's first module. */
export function addWrittenLesson(world: World, title: string, position = 1) {
  return addLesson(world.db, world.firstModule.id, {
    title,
    position,
    content: markdown(`# ${title}`),
  });
}

type QuestionSpec = { text: string; options: string[]; correct: number };

/** A quiz of multiple-choice questions. `correct` is an index into options. */
export function addQuiz(db: TestDb, lessonId: number, specs: QuestionSpec[]) {
  const quiz = db
    .insert(schema.quizzes)
    .values({ lessonId, title: "Check yourself", passingScore: 0.7 })
    .returning()
    .get();
  const questions = specs.map((spec, index) => {
    const question = db
      .insert(schema.quizQuestions)
      .values({
        quizId: quiz.id,
        questionText: spec.text,
        questionType: schema.QuestionType.MultipleChoice,
        position: index + 1,
      })
      .returning()
      .get();
    const optionIds = spec.options.map(
      (optionText, optionIndex) =>
        db
          .insert(schema.quizOptions)
          .values({
            questionId: question.id,
            optionText,
            isCorrect: optionIndex === spec.correct,
          })
          .returning()
          .get().id
    );
    return { id: question.id, optionIds, correctId: optionIds[spec.correct] };
  });
  return { quiz, questions };
}

export function addWatchEvent(
  db: TestDb,
  taker: { userId: number; lessonId: number },
  event: { positionSeconds: number; createdAt: string }
) {
  db.insert(schema.videoWatchEvents)
    .values({ ...taker, eventType: "progress", ...event })
    .run();
}

async function requestAs(userId: number | null, form?: FormData) {
  const headers: Record<string, string> = {};
  if (userId !== null) {
    const setCookie = await setCurrentUserId(new Request(ORIGIN), userId);
    headers.Cookie = setCookie.split(";")[0];
  }
  return new Request(ORIGIN, {
    headers,
    ...(form ? { method: "POST", body: form } : {}),
  });
}

const paramsOf = (world: World, lesson: Pick<Lesson, "id">) => ({
  slug: world.course.slug,
  lessonId: String(lesson.id),
});

/** Loads the lesson page as this user, or signed out for `null`. */
export async function pageAs(
  world: World,
  userId: number | null,
  lesson: Pick<Lesson, "id">
) {
  return world.viewer.page(await requestAs(userId), paramsOf(world, lesson));
}

/** The full lesson page; fails the test if the viewer got the locked one. */
export async function fullPageAs(
  world: World,
  userId: number | null,
  lesson: Pick<Lesson, "id">
) {
  const page = await pageAs(world, userId, lesson);
  if (page.view !== "full") throw new Error(`Expected the full view`);
  return page;
}

export type Post = {
  userId: number | null;
  lesson: Pick<Lesson, "id">;
  fields: Record<string, string>;
};

/** Posts one intent to the lesson's action, as the DevUI-signed-in user. */
export async function act(world: World, { userId, lesson, fields }: Post) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return world.viewer.act(
    await requestAs(userId, form),
    paramsOf(world, lesson),
    NOW
  );
}

/** What a thrown `data()` response looks like to `toMatchObject`. */
export const status = (code: number) => ({ init: { status: code } });
