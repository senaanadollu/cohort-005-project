import { describe, it, expect, beforeEach } from "vitest";
import { UserRole } from "~/db/schema";
import {
  act,
  addStudent,
  addUser,
  addWrittenLesson,
  createWorld,
  enroll,
  fullPageAs,
  NOW,
  status,
  type World,
} from "./fixtures";

let world: World;
let lesson: ReturnType<typeof addWrittenLesson>;
let student: ReturnType<typeof addStudent>;
let other: ReturnType<typeof addStudent>;

beforeEach(() => {
  world = createWorld();
  lesson = addWrittenLesson(world, "Generics");
  student = addStudent(world, "Sam Student");
  other = addStudent(world, "Olive Other");
});

function comment(userId: number, body: string, parentId?: number) {
  const fields: Record<string, string> = { intent: "create-comment", body };
  if (parentId !== undefined) fields.parentId = String(parentId);
  return act(world, { userId, lesson, fields });
}

async function thread() {
  return (await fullPageAs(world, student.id, lesson)).comments;
}

describe("comments on the page", () => {
  it("shows a posted comment with its author and rendered body", async () => {
    const result = await comment(student.id, "What is **T**?");

    expect(result).toEqual({ ok: true });
    expect(await thread()).toEqual([
      {
        id: expect.any(Number),
        body: "What is **T**?",
        bodyHtml: expect.stringContaining("<strong>T</strong>"),
        createdAt: NOW.toISOString(),
        editedAt: null,
        deleted: false,
        author: {
          id: student.id,
          name: "Sam Student",
          avatarUrl: null,
          isInstructor: false,
          isPlatformAdmin: false,
        },
        replies: [],
      },
    ]);
  });

  it("never lets a comment's raw HTML through", async () => {
    await comment(student.id, "<script>alert(1)</script>");

    const [posted] = await thread();

    expect(posted.bodyHtml).not.toContain("<script>");
    expect(posted.bodyHtml).toContain("&lt;script&gt;");
  });

  it("nests replies under their question, oldest first, and badges the Instructor", async () => {
    await comment(student.id, "First question");
    await comment(other.id, "Second question");
    const [first, second] = await thread();
    await comment(world.instructor.id, "An answer", first.id);
    await comment(other.id, "A follow-up", first.id);

    const comments = await thread();

    expect(comments.map((c) => c.body)).toEqual([
      "First question",
      "Second question",
    ]);
    expect(comments[0].replies.map((reply) => reply.body)).toEqual([
      "An answer",
      "A follow-up",
    ]);
    expect(comments[0].replies[0]).toMatchObject({
      bodyHtml: expect.stringContaining("An answer"),
      author: { id: world.instructor.id, isInstructor: true },
    });
    expect(comments[1]).toMatchObject({ id: second.id, replies: [] });
  });

  it("badges a Platform Admin's comment, and nobody else's", async () => {
    const admin = addUser(world.db, "Pat Admin", UserRole.Admin);
    await comment(admin.id, "From the platform");
    await comment(world.instructor.id, "From the Instructor");

    const comments = await thread();

    expect(comments.map((c) => c.author)).toMatchObject([
      { id: admin.id, isPlatformAdmin: true, isInstructor: false },
      { id: world.instructor.id, isPlatformAdmin: false, isInstructor: true },
    ]);
  });

  it("notifies through the injected Notifications when someone replies", async () => {
    await comment(student.id, "A question");
    const [question] = await thread();

    await comment(other.id, "A reply", question.id);

    expect(world.notifications.sent).toMatchObject([
      { kind: "discussion-question" },
      { kind: "discussion-reply", data: { questionId: question.id } },
    ]);
  });

  it("shows only this lesson's comments", async () => {
    const second = addWrittenLesson(world, "Second", 2);
    const fields = { intent: "create-comment", body: "Elsewhere" };
    await act(world, { userId: student.id, lesson: second, fields });

    expect(await thread()).toEqual([]);
  });
});

describe("create-comment", () => {
  it("refuses an empty comment with a message", async () => {
    expect(await comment(student.id, "   ")).toEqual({
      ok: false,
      error: "Comment cannot be empty",
    });
    expect(await thread()).toEqual([]);
  });

  it("refuses a post with no body field", async () => {
    const fields = { intent: "create-comment" };

    const result = await act(world, { userId: student.id, lesson, fields });

    expect(result).toEqual({
      ok: false,
      error: "Enter a comment before posting.",
    });
  });
});

describe("edit-comment", () => {
  async function edit(userId: number, commentId: number, body: string) {
    const fields = {
      intent: "edit-comment",
      commentId: String(commentId),
      body,
    };
    return act(world, { userId, lesson, fields });
  }

  it("changes the author's own comment and stamps the edit", async () => {
    await comment(student.id, "Frist");
    const [posted] = await thread();

    const result = await edit(student.id, posted.id, "First");

    expect(result).toEqual({ ok: true });
    expect(await thread()).toMatchObject([
      { id: posted.id, body: "First", editedAt: NOW.toISOString() },
    ]);
  });

  it("refuses to edit someone else's comment", async () => {
    await comment(student.id, "Mine");
    const [posted] = await thread();

    const result = await edit(other.id, posted.id, "Yours now");

    expect(result).toEqual({
      ok: false,
      error: "You can only edit your own comments",
    });
    expect(await thread()).toMatchObject([{ body: "Mine", editedAt: null }]);
  });

  it("refuses a post with no comment id", async () => {
    const fields = { intent: "edit-comment", body: "Text" };

    const result = await act(world, { userId: student.id, lesson, fields });

    expect(result).toEqual({
      ok: false,
      error: "Enter a comment before saving.",
    });
  });

  it("throws 404 for a comment on another lesson, and for one that does not exist", async () => {
    const second = addWrittenLesson(world, "Second", 2);
    await comment(student.id, "On the first lesson");
    const [posted] = await thread();
    const fields = (commentId: number) => ({
      intent: "edit-comment",
      commentId: String(commentId),
      body: "Reached from the second lesson",
    });

    const elsewhere = await act(world, {
      userId: student.id,
      lesson: second,
      fields: fields(posted.id),
    }).catch((error) => error);
    const missing = await act(world, {
      userId: student.id,
      lesson,
      fields: fields(posted.id + 100),
    }).catch((error) => error);

    expect(elsewhere).toMatchObject(status(404));
    expect(missing).toMatchObject(status(404));
    expect(await thread()).toMatchObject([{ body: "On the first lesson" }]);
  });
});

describe("delete-comment", () => {
  async function remove(userId: number, commentId: number, on = lesson) {
    const fields = { intent: "delete-comment", commentId: String(commentId) };
    return act(world, { userId, lesson: on, fields }).catch((error) => error);
  }

  it("removes the author's own comment from the page", async () => {
    await comment(student.id, "Never mind");
    const [posted] = await thread();

    const result = await remove(student.id, posted.id);

    expect(result).toEqual({ ok: true });
    expect(await thread()).toEqual([]);
  });

  it("keeps a deleted question that still has replies, with its text gone", async () => {
    await comment(student.id, "A question");
    const [question] = await thread();
    await comment(other.id, "A reply", question.id);
    await comment(other.id, "A reply to delete", question.id);
    const replies = (await thread())[0].replies;
    await act(world, {
      userId: student.id,
      lesson,
      fields: {
        intent: "edit-comment",
        commentId: String(question.id),
        body: "An edited question",
      },
    });

    await remove(student.id, question.id);
    await remove(other.id, replies[1].id);

    expect(await thread()).toMatchObject([
      {
        id: question.id,
        deleted: true,
        body: "",
        bodyHtml: "",
        editedAt: null,
        replies: [{ id: replies[0].id, body: "A reply", deleted: false }],
      },
    ]);
    expect((await thread())[0].replies).toHaveLength(1);
  });

  it("refuses a Student deleting someone else's comment", async () => {
    await comment(student.id, "Mine");
    const [posted] = await thread();

    const result = await remove(other.id, posted.id);

    expect(result).toEqual({
      ok: false,
      error: "You can only delete your own comments",
    });
    expect(await thread()).toHaveLength(1);
  });

  it("lets the owning Instructor delete anyone's comment", async () => {
    await comment(student.id, "Spam");
    const [posted] = await thread();

    const result = await remove(world.instructor.id, posted.id);

    expect(result).toEqual({ ok: true });
    expect(await thread()).toEqual([]);
  });

  it("does not let an Instructor who does not own the course moderate it", async () => {
    const guest = addUser(world.db, "Ivy Instructor", UserRole.Instructor);
    enroll(world.db, guest.id, world.course.id);
    await comment(student.id, "Mine");
    const [posted] = await thread();

    const result = await remove(guest.id, posted.id);

    expect(result).toEqual({
      ok: false,
      error: "You can only delete your own comments",
    });
    expect(await thread()).toHaveLength(1);
  });

  it("refuses a post with no comment id", async () => {
    const fields = { intent: "delete-comment" };

    const result = await act(world, { userId: student.id, lesson, fields });

    expect(result).toEqual({
      ok: false,
      error: "Could not delete that comment.",
    });
  });

  it("throws 404 for a comment on another lesson", async () => {
    const second = addWrittenLesson(world, "Second", 2);
    await comment(student.id, "On the first lesson");
    const [posted] = await thread();

    const result = await remove(student.id, posted.id, second);

    expect(result).toMatchObject(status(404));
    expect(await thread()).toHaveLength(1);
  });
});
