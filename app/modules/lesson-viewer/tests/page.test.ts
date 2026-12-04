import { describe, it, expect, beforeEach } from "vitest";
import { UserRole } from "~/db/schema";
import {
  act,
  addCourse,
  addLesson,
  addModule,
  addQuiz,
  addStudent,
  addUser,
  addWatchEvent,
  addWrittenLesson,
  createWorld,
  enroll,
  fullPageAs,
  pageAs,
  status,
  type World,
} from "./fixtures";

let world: World;
let lesson: ReturnType<typeof addWrittenLesson>;
let student: ReturnType<typeof addStudent>;

beforeEach(() => {
  world = createWorld();
  lesson = addWrittenLesson(world, "Generics");
  student = addStudent(world, "Sam Student");
});

describe("page: not found", () => {
  it("throws 404 for an unknown course", async () => {
    const thrown = await world.viewer
      .page(new Request("http://localhost:3000"), {
        slug: "no-such-course",
        lessonId: String(lesson.id),
      })
      .catch((error) => error);

    expect(thrown).toMatchObject(status(404));
  });

  it("throws 404 for a lesson that belongs to another course", async () => {
    const other = addCourse(world, "other-course");
    const elsewhere = addLesson(world.db, addModule(world.db, other.id).id);

    const thrown = await pageAs(world, student.id, elsewhere).catch(
      (error) => error
    );

    expect(thrown).toMatchObject(status(404));
  });

  it.each(["abc", "0", "1.5", ""])(
    "throws 404 for the malformed lesson id %j",
    async (lessonId) => {
      const thrown = await world.viewer
        .page(new Request("http://localhost:3000"), {
          slug: world.course.slug,
          lessonId,
        })
        .catch((error) => error);

      expect(thrown).toMatchObject(status(404));
    }
  );
});

describe("page: locked view", () => {
  it("gives a signed-out visitor the outline and the reason, never the body", async () => {
    const page = await pageAs(world, null, lesson);

    expect(page).toEqual({
      view: "locked",
      course: {
        id: world.course.id,
        title: world.course.title,
        slug: world.course.slug,
      },
      curriculum: [
        {
          id: world.firstModule.id,
          title: world.firstModule.title,
          lessons: [{ id: lesson.id, title: "Generics" }],
        },
      ],
      module: { id: world.firstModule.id, title: world.firstModule.title },
      lesson: { id: lesson.id, title: "Generics" },
      enrolled: false,
      lockedReason: { kind: "signed-out" },
    });
  });

  it("tells a signed-in Student who is not enrolled why it is locked", async () => {
    const visitor = addUser(world.db, "Vera Visitor");

    const page = await pageAs(world, visitor.id, lesson);

    expect(page).toMatchObject({
      view: "locked",
      enrolled: false,
      lockedReason: { kind: "not-enrolled" },
    });
  });

  it("records no progress for someone who is locked out", async () => {
    const visitor = addUser(world.db, "Vera Visitor");
    const second = addWrittenLesson(world, "Second", 2);
    await pageAs(world, visitor.id, lesson);
    enroll(world.db, visitor.id, world.course.id);

    const page = await fullPageAs(world, visitor.id, second);

    expect(page.lessonProgressMap).toEqual({ [second.id]: "in_progress" });
  });
});

describe("page: full view", () => {
  it("renders the lesson for an enrolled Student and marks it in progress", async () => {
    const page = await fullPageAs(world, student.id, lesson);

    expect(page).toMatchObject({
      view: "full",
      course: { id: world.course.id, slug: world.course.slug },
      module: { id: world.firstModule.id },
      lesson: { id: lesson.id, title: "Generics" },
      enrolled: true,
      currentUserId: student.id,
      lessonStatus: "in_progress",
      lessonProgressMap: { [lesson.id]: "in_progress" },
      canModerate: false,
      instructorName: world.instructor.name,
      bookmarked: false,
      note: null,
      quiz: null,
      bestAttempt: null,
      comments: [],
    });
    expect(page.contentHtml).toContain("Generics</h1>");
  });

  it("has no rendered body for a lesson without content", async () => {
    const bare = addLesson(world.db, world.firstModule.id, { position: 2 });

    const page = await fullPageAs(world, student.id, bare);

    expect(page.contentHtml).toBeNull();
  });

  it("links the previous and next lesson across modules, in position order", async () => {
    const secondModule = addModule(world.db, world.course.id, 2);
    const third = addLesson(world.db, secondModule.id, { title: "Third" });
    const second = addWrittenLesson(world, "Second", 2);

    const first = await fullPageAs(world, student.id, lesson);
    const middle = await fullPageAs(world, student.id, second);
    const last = await fullPageAs(world, student.id, third);

    expect(first.prevLesson).toBeNull();
    expect(first.nextLesson).toMatchObject({ id: second.id, title: "Second" });
    expect(middle.prevLesson).toMatchObject({ id: lesson.id });
    expect(middle.nextLesson).toMatchObject({
      id: third.id,
      moduleId: secondModule.id,
      moduleTitle: secondModule.title,
    });
    expect(last.prevLesson).toMatchObject({ id: second.id });
    expect(last.nextLesson).toBeNull();
    expect(first.curriculum.map((mod) => mod.lessons.map((l) => l.id))).toEqual(
      [[lesson.id, second.id], [third.id]]
    );
  });

  it("keeps a completed lesson completed on the next visit", async () => {
    const fields = { intent: "mark-complete" };
    await act(world, { userId: student.id, lesson, fields });

    const page = await fullPageAs(world, student.id, lesson);

    expect(page.lessonStatus).toBe("completed");
    expect(page.lessonProgressMap).toEqual({ [lesson.id]: "completed" });
  });

  it("shows only this person's progress, and only for this course", async () => {
    const other = addStudent(world, "Olive Other");
    const second = addWrittenLesson(world, "Second", 2);
    await pageAs(world, other.id, second);

    const page = await fullPageAs(world, student.id, lesson);

    expect(page.lessonProgressMap).toEqual({ [lesson.id]: "in_progress" });
  });

  it("lets the owning Instructor view and moderate without recording progress", async () => {
    const page = await fullPageAs(world, world.instructor.id, lesson);

    expect(page).toMatchObject({
      canModerate: true,
      enrolled: false,
      lessonStatus: null,
      lessonProgressMap: {},
    });
  });

  it("lets a Platform Admin view and moderate", async () => {
    const admin = addUser(world.db, "Pat Admin", UserRole.Admin);

    const page = await fullPageAs(world, admin.id, lesson);

    expect(page).toMatchObject({ canModerate: true, lessonStatus: null });
  });
});

describe("page: video progress", () => {
  it("resumes at the latest watch position and reports the furthest point as a percentage", async () => {
    const video = addLesson(world.db, world.firstModule.id, {
      position: 2,
      videoUrl: "https://example.com/v.mp4",
      durationMinutes: 10,
    });
    const taker = { userId: student.id, lessonId: video.id };
    addWatchEvent(world.db, taker, {
      positionSeconds: 300,
      createdAt: "2026-10-01T10:00:00.000Z",
    });
    addWatchEvent(world.db, taker, {
      positionSeconds: 120,
      createdAt: "2026-10-02T10:00:00.000Z",
    });
    const other = addStudent(world, "Olive Other");
    addWatchEvent(
      world.db,
      { userId: other.id, lessonId: video.id },
      { positionSeconds: 590, createdAt: "2026-10-03T10:00:00.000Z" }
    );

    const page = await fullPageAs(world, student.id, video);

    expect(page.lastWatchPosition).toBe(120);
    expect(page.watchProgress).toBe(50);
  });

  it("caps watch progress at 100", async () => {
    const video = addLesson(world.db, world.firstModule.id, {
      position: 2,
      videoUrl: "https://example.com/v.mp4",
      durationMinutes: 1,
    });
    addWatchEvent(
      world.db,
      { userId: student.id, lessonId: video.id },
      { positionSeconds: 75, createdAt: "2026-10-01T10:00:00.000Z" }
    );

    const page = await fullPageAs(world, student.id, video);

    expect(page.watchProgress).toBe(100);
  });

  it("reports no watch progress for a video with no duration or a lesson with no video", async () => {
    const noDuration = addLesson(world.db, world.firstModule.id, {
      position: 2,
      videoUrl: "https://example.com/v.mp4",
    });
    const taker = { userId: student.id, lessonId: noDuration.id };
    addWatchEvent(world.db, taker, {
      positionSeconds: 40,
      createdAt: "2026-10-01T10:00:00.000Z",
    });
    addWatchEvent(
      world.db,
      { userId: student.id, lessonId: lesson.id },
      { positionSeconds: 40, createdAt: "2026-10-01T10:00:00.000Z" }
    );

    const withVideo = await fullPageAs(world, student.id, noDuration);
    const withoutVideo = await fullPageAs(world, student.id, lesson);

    expect(withVideo).toMatchObject({
      lastWatchPosition: 40,
      watchProgress: 0,
    });
    expect(withoutVideo).toMatchObject({
      lastWatchPosition: 0,
      watchProgress: 0,
    });
  });
});

describe("page: quiz", () => {
  it("sends the quiz without saying which options are correct", async () => {
    const { quiz, questions } = addQuiz(world.db, lesson.id, [
      { text: "What is T?", options: ["A type", "A value"], correct: 0 },
    ]);

    const page = await fullPageAs(world, student.id, lesson);

    expect(page.quiz).toEqual({
      id: quiz.id,
      title: "Check yourself",
      passingScore: 0.7,
      questions: [
        {
          id: questions[0].id,
          questionText: "What is T?",
          questionType: "multiple_choice",
          position: 1,
          options: [
            { id: questions[0].optionIds[0], optionText: "A type" },
            { id: questions[0].optionIds[1], optionText: "A value" },
          ],
        },
      ],
    });
    expect(page.bestAttempt).toBeNull();
  });

  it("gives each question its own options only", async () => {
    const { questions } = addQuiz(world.db, lesson.id, [
      { text: "One", options: ["A", "B"], correct: 0 },
      { text: "Two", options: ["C", "D", "E"], correct: 2 },
    ]);

    const page = await fullPageAs(world, student.id, lesson);

    expect(
      page.quiz?.questions.map((question) =>
        question.options.map((option) => option.id)
      )
    ).toEqual(questions.map((question) => question.optionIds));
  });
});
