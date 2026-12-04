import { describe, it, expect, beforeEach } from "vitest";
import { MAX_NOTE_LENGTH } from "~/lib/notes";
import {
  act,
  addCourse,
  addLesson,
  addModule,
  addQuiz,
  addStudent,
  addUser,
  addWrittenLesson,
  createWorld,
  fullPageAs,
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

const post = (userId: number | null, fields: Record<string, string>) =>
  act(world, { userId, lesson, fields }).catch((error) => error);

const INTENTS = [
  "create-comment",
  "edit-comment",
  "delete-comment",
  "toggle-bookmark",
  "save-note",
  "mark-complete",
  "submit-quiz",
];

describe("act: who may post", () => {
  it.each<Record<string, string>>([{ intent: "no-such-intent" }, {}])(
    "throws 400 for the unknown intent %j, before asking who is posting",
    async (fields) => {
      expect(await post(null, fields)).toMatchObject(status(400));
    }
  );

  it.each(INTENTS)("throws 401 for %s when signed out", async (intent) => {
    expect(await post(null, { intent })).toMatchObject(status(401));
  });

  it.each(INTENTS)(
    "throws 403 for %s from a Student who is not enrolled",
    async (intent) => {
      const visitor = addUser(world.db, "Vera Visitor");

      expect(await post(visitor.id, { intent })).toMatchObject(status(403));
    }
  );

  it.each(["mark-complete", "submit-quiz"])(
    "throws 403 for %s from the owning Instructor, who views but does not take",
    async (intent) => {
      expect(await post(world.instructor.id, { intent })).toMatchObject(
        status(403)
      );
    }
  );

  it("lets the owning Instructor bookmark, which needs only view", async () => {
    const result = await post(world.instructor.id, {
      intent: "toggle-bookmark",
    });

    expect(result).toEqual({ ok: true, bookmarked: true });
  });

  it("throws 404 for a lesson that belongs to another course", async () => {
    const elsewhere = addCourse(world, "other-course");
    const foreign = addLesson(world.db, addModule(world.db, elsewhere.id).id);
    const fields = { intent: "toggle-bookmark" };

    const thrown = await act(world, {
      userId: student.id,
      lesson: foreign,
      fields,
    }).catch((error) => error);

    expect(thrown).toMatchObject(status(404));
  });
});

describe("toggle-bookmark", () => {
  it("bookmarks, then removes the bookmark, and the page follows", async () => {
    const fields = { intent: "toggle-bookmark" };

    expect(await post(student.id, fields)).toEqual({
      ok: true,
      bookmarked: true,
    });
    expect((await fullPageAs(world, student.id, lesson)).bookmarked).toBe(true);

    expect(await post(student.id, fields)).toEqual({
      ok: true,
      bookmarked: false,
    });
    expect((await fullPageAs(world, student.id, lesson)).bookmarked).toBe(
      false
    );
  });

  it("keeps one person's bookmark off another person's page", async () => {
    const other = addStudent(world, "Olive Other");
    await post(student.id, { intent: "toggle-bookmark" });

    expect((await fullPageAs(world, other.id, lesson)).bookmarked).toBe(false);
  });
});

describe("save-note", () => {
  const save = (body: string) =>
    post(student.id, { intent: "save-note", body });

  it("saves a trimmed note and shows it on the page", async () => {
    expect(await save("  Remember T extends U  ")).toEqual({ ok: true });

    const page = await fullPageAs(world, student.id, lesson);

    expect(page.note).toEqual({
      body: "Remember T extends U",
      updatedAt: "2026-10-06T12:00:00.000Z",
    });
  });

  it("replaces the earlier note", async () => {
    await save("First draft");
    await save("Second draft");

    const page = await fullPageAs(world, student.id, lesson);

    expect(page.note?.body).toBe("Second draft");
  });

  it("keeps one person's note off another person's page", async () => {
    const other = addStudent(world, "Olive Other");
    await save("Private");

    expect((await fullPageAs(world, other.id, lesson)).note).toBeNull();
  });

  it("refuses a blank note with a message and saves nothing", async () => {
    expect(await save("   ")).toEqual({
      ok: false,
      error: "Write something before saving your note.",
    });
    expect((await fullPageAs(world, student.id, lesson)).note).toBeNull();
  });

  it("accepts a note at the length limit and refuses one over it", async () => {
    expect(await save("a".repeat(MAX_NOTE_LENGTH))).toEqual({ ok: true });
    expect(await save("a".repeat(MAX_NOTE_LENGTH + 1))).toEqual({
      ok: false,
      error: "Your note is over 2,000 characters, so it was not saved.",
    });
  });
});

describe("mark-complete", () => {
  it("completes a lesson that was in progress", async () => {
    await fullPageAs(world, student.id, lesson);

    const result = await post(student.id, { intent: "mark-complete" });

    expect(result).toEqual({ success: true });
    expect((await fullPageAs(world, student.id, lesson)).lessonStatus).toBe(
      "completed"
    );
  });

  it("completes a lesson the Student never opened, and only that lesson", async () => {
    const second = addWrittenLesson(world, "Second", 2);

    await post(student.id, { intent: "mark-complete" });

    const page = await fullPageAs(world, student.id, second);
    expect(page.lessonProgressMap).toEqual({
      [lesson.id]: "completed",
      [second.id]: "in_progress",
    });
  });
});

describe("submit-quiz", () => {
  function fourQuestionQuiz(on = lesson) {
    const question = { options: ["Right", "Wrong"], correct: 0 };
    return addQuiz(
      world.db,
      on.id,
      ["One", "Two", "Three", "Four"].map((text) => ({ text, ...question }))
    );
  }

  type Quiz = ReturnType<typeof fourQuestionQuiz>;

  /** Answers the first `right` questions correctly and the rest wrongly. */
  function answers({ quiz, questions }: Quiz, right: number) {
    const fields: Record<string, string> = {
      intent: "submit-quiz",
      quizId: String(quiz.id),
    };
    questions.forEach((question, index) => {
      const optionId = question.optionIds[index < right ? 0 : 1];
      fields[`question-${question.id}`] = String(optionId);
    });
    return fields;
  }

  it("scores every answer and reports the result", async () => {
    const quiz = fourQuestionQuiz();

    const result = await post(student.id, answers(quiz, 3));

    expect(result).toEqual({
      quizResult: {
        attemptId: expect.any(Number),
        score: 0.75,
        passed: true,
        grade: "C",
        totalCorrect: 3,
        totalQuestions: 4,
        questionResults: quiz.questions.map((question, index) => ({
          questionId: question.id,
          correct: index < 3,
          selectedOptionId: question.optionIds[index < 3 ? 0 : 1],
          correctOptionId: question.correctId,
        })),
      },
    });
  });

  it.each([
    { right: 4, score: 1, grade: "A", passed: true },
    { right: 2, score: 0.5, grade: "F", passed: false },
    { right: 0, score: 0, grade: "F", passed: false },
  ])(
    "grades $right of 4 as $grade, passed: $passed",
    async ({ right, score, grade, passed }) => {
      const result = await post(student.id, answers(fourQuestionQuiz(), right));

      expect(result.quizResult).toMatchObject({ score, grade, passed });
    }
  );

  it.each([
    { right: 9, grade: "A", passed: true },
    { right: 8, grade: "B", passed: true },
    { right: 7, grade: "C", passed: false },
    { right: 6, grade: "D", passed: false },
    { right: 5, grade: "F", passed: false },
  ])(
    "grades $right of 10 as $grade, passed: $passed",
    async ({ right, grade, passed }) => {
      const question = { options: ["Right", "Wrong"], correct: 0 };
      const quiz = addQuiz(
        world.db,
        lesson.id,
        Array.from({ length: 10 }, (_, index) => ({
          text: `Q${index}`,
          ...question,
        }))
      );

      const result = await post(student.id, answers(quiz, right));

      expect(result.quizResult).toMatchObject({ grade, passed });
    }
  );

  it("counts an unanswered question as wrong, without revealing its answer", async () => {
    const quiz = fourQuestionQuiz();
    const fields = answers(quiz, 4);
    delete fields[`question-${quiz.questions[3].id}`];
    fields[`question-${quiz.questions[2].id}`] = "not-a-number";

    const result = await post(student.id, fields);

    expect(result.quizResult).toMatchObject({ totalCorrect: 2, score: 0.5 });
    expect(result.quizResult.questionResults.slice(2)).toEqual(
      quiz.questions.slice(2).map((question) => ({
        questionId: question.id,
        correct: false,
        selectedOptionId: null,
        correctOptionId: null,
      }))
    );
  });

  it("scores a quiz with no questions as zero, not passed", async () => {
    const { quiz } = addQuiz(world.db, lesson.id, []);
    const fields = { intent: "submit-quiz", quizId: String(quiz.id) };

    const result = await post(student.id, fields);

    expect(result.quizResult).toMatchObject({
      score: 0,
      grade: "F",
      passed: false,
      totalQuestions: 0,
      questionResults: [],
    });
    expect((await fullPageAs(world, student.id, lesson)).quiz).toMatchObject({
      id: quiz.id,
      questions: [],
    });
  });

  it("shows the best attempt on the page, not the latest", async () => {
    const quiz = fourQuestionQuiz();
    await post(student.id, answers(quiz, 1));
    await post(student.id, answers(quiz, 4));
    await post(student.id, answers(quiz, 2));
    const other = addStudent(world, "Olive Other");

    const mine = await fullPageAs(world, student.id, lesson);
    const theirs = await fullPageAs(world, other.id, lesson);

    expect(mine.bestAttempt).toEqual({ score: 1, passed: true });
    expect(theirs.bestAttempt).toBeNull();
  });

  it.each(["", "abc", "0", "-1", "1.5"])(
    "throws 400 for the quiz id %j",
    async (quizId) => {
      const fields = { intent: "submit-quiz", quizId };

      expect(await post(student.id, fields)).toMatchObject(status(400));
    }
  );

  it("throws 404 for a quiz on another lesson, and for one that does not exist", async () => {
    const second = addWrittenLesson(world, "Second", 2);
    const elsewhere = fourQuestionQuiz(second);
    const missing = { intent: "submit-quiz", quizId: "999" };

    expect(await post(student.id, answers(elsewhere, 4))).toMatchObject(
      status(404)
    );
    expect(await post(student.id, missing)).toMatchObject(status(404));
    expect(
      (await fullPageAs(world, student.id, second)).bestAttempt
    ).toBeNull();
  });
});
