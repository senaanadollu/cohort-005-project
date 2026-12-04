import { describe, it, expect } from "vitest";
import { noteDraft } from "../index";
import { MAX_NOTE_LENGTH } from "~/lib/notes";

const base = { draft: "", savedBody: null, saving: false };

describe("noteDraft", () => {
  it("counts characters against the note limit", () => {
    const draft = noteDraft({ ...base, draft: "hello" });
    expect(draft.length).toBe(5);
    expect(draft.max).toBe(MAX_NOTE_LENGTH);
  });

  it("is empty and cannot be saved before the Student writes anything", () => {
    const draft = noteDraft(base);
    expect(draft.status).toEqual({ kind: "empty" });
    expect(draft.canSave).toBe(false);
  });

  it("cannot save whitespace only", () => {
    expect(noteDraft({ ...base, draft: "   \n" }).canSave).toBe(false);
    expect(
      noteDraft({ ...base, draft: "   \n", savedBody: "old" }).canSave
    ).toBe(false);
  });

  it("is unsaved and saveable once the text differs from the saved note", () => {
    const draft = noteDraft({ ...base, draft: "new", savedBody: "old" });
    expect(draft.status).toEqual({ kind: "unsaved" });
    expect(draft.canSave).toBe(true);
  });

  it("is saved, with nothing to save, when the text matches the saved note", () => {
    const draft = noteDraft({ ...base, draft: "same", savedBody: "same" });
    expect(draft.status).toEqual({ kind: "saved" });
    expect(draft.canSave).toBe(false);
  });

  it("allows exactly the limit but not one character more", () => {
    const atLimit = noteDraft({ ...base, draft: "a".repeat(MAX_NOTE_LENGTH) });
    expect(atLimit.tooLong).toBe(false);
    expect(atLimit.canSave).toBe(true);

    const over = noteDraft({ ...base, draft: "a".repeat(MAX_NOTE_LENGTH + 1) });
    expect(over.tooLong).toBe(true);
    expect(over.canSave).toBe(false);
    expect(over.status).toEqual({ kind: "too-long" });
  });

  it("shows saving while a save is in flight, and blocks a second save", () => {
    const draft = noteDraft({ ...base, draft: "new", saving: true });
    expect(draft.status).toEqual({ kind: "saving" });
    expect(draft.canSave).toBe(false);
  });

  it("shows the error from a failed save while the text is still unsaved", () => {
    const draft = noteDraft({ ...base, draft: "new", error: "Nope" });
    expect(draft.status).toEqual({ kind: "error", message: "Nope" });
    expect(draft.canSave).toBe(true);
  });

  it("drops a stale error once the text matches the saved note", () => {
    const draft = noteDraft({
      ...base,
      draft: "same",
      savedBody: "same",
      error: "Nope",
    });
    expect(draft.status).toEqual({ kind: "saved" });
  });

  it("is saved after the server trims the draft it was sent", () => {
    const draft = noteDraft({ ...base, draft: "hi\n", savedBody: "hi" });
    expect(draft.status).toEqual({ kind: "saved" });
    expect(draft.canSave).toBe(false);
  });

  it("measures the length the server will check, without edge whitespace", () => {
    const draft = noteDraft({
      ...base,
      draft: `${"a".repeat(MAX_NOTE_LENGTH)}   `,
    });
    expect(draft.length).toBe(MAX_NOTE_LENGTH);
    expect(draft.tooLong).toBe(false);
    expect(draft.canSave).toBe(true);
  });

  it("keeps the error from a failed save while the text is still unsaved", () => {
    const draft = noteDraft({
      ...base,
      draft: "edited again",
      savedBody: "old",
      error: "Nope",
    });
    expect(draft.status).toEqual({ kind: "error", message: "Nope" });
  });
});
