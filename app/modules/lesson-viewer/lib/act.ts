import { parseFormData } from "~/lib/validation";
import {
  createComment,
  deleteComment,
  editComment,
} from "~/lib/comments.server";
import { toggleBookmark } from "~/lib/bookmarks.server";
import { saveNote } from "~/lib/notes.server";
import { MAX_NOTE_LENGTH } from "~/lib/notes";
import { data } from "react-router";
import { z } from "zod";
import { lessonRef, lessonIdOf, INTENT_CAPABILITY } from "./course";
import { markLessonComplete } from "./progress";
import { computeResult, getQuizById } from "./quiz";
import { getCommentById } from "./thread";
import type { LessonViewerDeps } from "./deps";

const createCommentSchema = z.object({
  intent: z.literal("create-comment"),
  body: z.string(),
  parentId: z.coerce.number().int().optional(),
});

const editCommentSchema = z.object({
  intent: z.literal("edit-comment"),
  commentId: z.coerce.number().int(),
  body: z.string(),
});

const saveNoteSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Write something before saving your note.")
    .max(
      MAX_NOTE_LENGTH,
      `Your note is over ${MAX_NOTE_LENGTH.toLocaleString("en")} characters, so it was not saved.`
    ),
});

const submitQuizSchema = z.object({
  quizId: z.coerce.number().int().positive(),
});

const answerIdSchema = z.coerce.number().int().positive();

/** Answers arrive as fields named `question-{questionId}` holding an optionId. */
function parseQuizAnswers(formData: FormData) {
  const selectedAnswers: Record<number, number> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("question-")) continue;
    const questionId = answerIdSchema.safeParse(key.slice("question-".length));
    const optionId = answerIdSchema.safeParse(value);
    if (questionId.success && optionId.success) {
      selectedAnswers[questionId.data] = optionId.data;
    }
  }
  return selectedAnswers;
}

const deleteCommentSchema = z.object({
  intent: z.literal("delete-comment"),
  commentId: z.coerce.number().int(),
});

/** One posted intent: the request, its route params and the clock. */
export type LessonActionCall = {
  request: Request;
  params: { slug: string; lessonId: string };
  now: Date;
};

export async function runLessonAction(
  { db, permissions, notifications }: LessonViewerDeps,
  { request, params, now }: LessonActionCall
) {
  const formData = await request.formData();
  const intent = formData.get("intent");

  // Every intent checks its own capability here — loader guards don't protect
  // actions. The ref includes the lesson, so a lesson from another course (or
  // a malformed id) is a 404.
  const capability =
    typeof intent === "string" ? INTENT_CAPABILITY[intent] : undefined;
  if (!capability) {
    throw data("Invalid action", { status: 400 });
  }
  const ref = lessonRef(params);
  const { person } = await permissions.requireCapability(
    request,
    capability,
    ref
  );
  const currentUserId = person.id;
  const lessonId = lessonIdOf(params);

  if (
    intent === "create-comment" ||
    intent === "edit-comment" ||
    intent === "delete-comment"
  ) {
    try {
      if (intent === "create-comment") {
        const parsed = parseFormData(formData, createCommentSchema);
        if (!parsed.success) {
          return { ok: false, error: "Enter a comment before posting." };
        }
        const created = await createComment(
          db,
          currentUserId,
          lessonId,
          parsed.data.parentId ?? null,
          parsed.data.body,
          now,
          await notifications()
        );
        if (!created.ok) return created;
        return { ok: true };
      }

      if (intent === "edit-comment") {
        const parsed = parseFormData(formData, editCommentSchema);
        if (!parsed.success) {
          return { ok: false, error: "Enter a comment before saving." };
        }
        // Scope the id to this lesson so a comment elsewhere can't be reached
        // by posting its id to this route.
        const existing = getCommentById(db, parsed.data.commentId);
        if (!existing || existing.lessonId !== lessonId) {
          throw data("Comment not found", { status: 404 });
        }
        const edited = editComment(
          db,
          parsed.data.commentId,
          currentUserId,
          parsed.data.body,
          now
        );
        if (!edited.ok) return edited;
        return { ok: true };
      }

      const parsed = parseFormData(formData, deleteCommentSchema);
      if (!parsed.success) {
        return { ok: false, error: "Could not delete that comment." };
      }
      const existing = getCommentById(db, parsed.data.commentId);
      if (!existing || existing.lessonId !== lessonId) {
        throw data("Comment not found", { status: 404 });
      }
      // Anyone who can view may delete their own posts; moderating someone
      // else's takes the manage capability.
      const decisions = permissions.decide(person, ref);
      const canModerate = decisions.found && decisions.manage.allowed;
      const deleted = await deleteComment(
        db,
        parsed.data.commentId,
        currentUserId,
        canModerate,
        now,
        await notifications()
      );
      if (!deleted.ok) return deleted;
      return { ok: true };
    } catch (error) {
      // Service validation failures are user-correctable; anything thrown as a
      // Response (404 above) should keep bubbling.
      if (error instanceof Error) {
        return { ok: false, error: error.message };
      }
      throw error;
    }
  }

  if (intent === "toggle-bookmark" || intent === "save-note") {
    if (intent === "toggle-bookmark") {
      const bookmarked = toggleBookmark(db, currentUserId, lessonId, now);
      return { ok: true, bookmarked };
    }

    const parsed = parseFormData(formData, saveNoteSchema);
    if (!parsed.success) {
      return { ok: false, error: parsed.errors.body };
    }
    const saved = saveNote(db, currentUserId, lessonId, parsed.data.body, now);
    if (!saved.ok) return saved;
    return { ok: true };
  }

  if (intent === "mark-complete") {
    markLessonComplete(db, { userId: currentUserId, lessonId }, now);
    return { success: true };
  }

  if (intent === "submit-quiz") {
    const parsed = parseFormData(formData, submitQuizSchema);
    if (!parsed.success) {
      throw data("Invalid quiz ID", { status: 400 });
    }
    const { quizId } = parsed.data;
    // Scope the quiz to this lesson so a quiz elsewhere can't be reached by
    // posting its id to this route.
    const quiz = getQuizById(db, quizId);
    if (!quiz || quiz.lessonId !== lessonId) {
      throw data("Quiz not found", { status: 404 });
    }

    const selectedAnswers = parseQuizAnswers(formData);

    const result = computeResult(
      db,
      { userId: currentUserId, quizId },
      selectedAnswers
    );
    if (!result) {
      throw data("Failed to score quiz", { status: 500 });
    }

    return { quizResult: result };
  }

  throw data("Invalid action", { status: 400 });
}
