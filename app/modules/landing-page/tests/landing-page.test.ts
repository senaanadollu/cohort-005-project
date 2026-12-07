import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import * as schema from "~/db/schema";
import { CourseStatus, UserRole } from "~/db/schema";
import { markdown } from "~/lib/text";
import { createLandingPage } from "../index.server";

let db: TestDb;
let instructorId: number;
let categoryId: number;
let baseCourseId: number;

beforeEach(() => {
  db = createTestDb();
  const base = seedBaseData(db);
  instructorId = base.instructor.id;
  categoryId = base.category.id;
  baseCourseId = base.course.id;
});

// ─── Fixtures ───
// The landing page only reads. Nothing in a module writes courses, modules
// or lessons yet, so rows go in directly, kept here so a schema change
// touches only this block.

let slugCounter = 0;

function addCourse(
  title: string,
  options: {
    status?: CourseStatus;
    createdAt?: string;
    instructor?: number;
  } = {}
) {
  slugCounter += 1;
  return db
    .insert(schema.courses)
    .values({
      title,
      slug: `course-${slugCounter}`,
      description: `${title} description`,
      salesCopy: markdown(title),
      instructorId: options.instructor ?? instructorId,
      categoryId,
      status: options.status ?? CourseStatus.Published,
      createdAt: options.createdAt ?? new Date().toISOString(),
    })
    .returning()
    .get();
}

function addLessons(courseId: number, howMany: number) {
  const mod = db
    .insert(schema.modules)
    .values({ courseId, title: "Module", position: 1 })
    .returning()
    .get();
  for (let position = 1; position <= howMany; position++) {
    db.insert(schema.lessons)
      .values({ moduleId: mod.id, title: `Lesson ${position}`, position })
      .run();
  }
}

function addInstructor(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase().replaceAll(" ", ".")}@example.com`,
      role: UserRole.Instructor,
    })
    .returning()
    .get();
}

function addCategory(name: string) {
  return db
    .insert(schema.categories)
    .values({ name, slug: name.toLowerCase() })
    .returning()
    .get();
}

function landing() {
  return createLandingPage(db).get();
}

// The base course was created "now"; push it back so dated fixtures win.
function ageBaseCourse() {
  db.update(schema.courses)
    .set({ createdAt: "2025-01-01T00:00:00.000Z" })
    .run();
}

describe("featured courses", () => {
  it("lists the three newest published courses, newest first", () => {
    ageBaseCourse();
    addCourse("January", { createdAt: "2026-01-01T00:00:00.000Z" });
    addCourse("February", { createdAt: "2026-02-01T00:00:00.000Z" });
    addCourse("March", { createdAt: "2026-03-01T00:00:00.000Z" });
    addCourse("April", { createdAt: "2026-04-01T00:00:00.000Z" });

    const titles = landing().featuredCourses.map((course) => course.title);

    expect(titles).toEqual(["April", "March", "February"]);
  });

  it("breaks a tie on creation time by the newer id", () => {
    ageBaseCourse();
    const sameMoment = "2026-01-01T00:00:00.000Z";
    addCourse("First", { createdAt: sameMoment });
    addCourse("Second", { createdAt: sameMoment });

    const titles = landing().featuredCourses.map((course) => course.title);

    expect(titles).toEqual(["Second", "First", "Test Course"]);
  });

  it("leaves out drafts and archived courses", () => {
    ageBaseCourse();
    addCourse("Draft", {
      status: CourseStatus.Draft,
      createdAt: "2026-04-01T00:00:00.000Z",
    });
    addCourse("Archived", {
      status: CourseStatus.Archived,
      createdAt: "2026-04-02T00:00:00.000Z",
    });

    const titles = landing().featuredCourses.map((course) => course.title);

    expect(titles).toEqual(["Test Course"]);
  });

  it("is empty when nothing is published", () => {
    db.update(schema.courses).set({ status: CourseStatus.Draft }).run();

    expect(landing().featuredCourses).toEqual([]);
  });

  it("gives each course its instructor, category and cover", () => {
    const [course] = landing().featuredCourses;

    expect(course).toEqual({
      id: baseCourseId,
      title: "Test Course",
      slug: "test-course",
      description: "A test course",
      coverImageUrl: null,
      instructorName: "Test Instructor",
      categoryName: "Programming",
      lessonCount: 0,
    });
  });

  it("counts each course's lessons across all its modules", () => {
    ageBaseCourse();
    const other = addCourse("Other", {
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    addLessons(baseCourseId, 2);
    addLessons(baseCourseId, 3);
    addLessons(other.id, 4);

    const counts = Object.fromEntries(
      landing().featuredCourses.map((c) => [c.title, c.lessonCount])
    );

    expect(counts).toEqual({ Other: 4, "Test Course": 5 });
  });
});

describe("catalogue stats", () => {
  it("counts published courses, their lessons and their instructors", () => {
    const second = addInstructor("Second Instructor");
    const unpublished = addInstructor("Draft Only");
    const other = addCourse("Other", { instructor: second.id });
    const draft = addCourse("Draft", {
      instructor: unpublished.id,
      status: CourseStatus.Draft,
    });
    const archived = addCourse("Archived", {
      status: CourseStatus.Archived,
    });
    addLessons(baseCourseId, 2);
    addLessons(other.id, 3);
    addLessons(draft.id, 7);
    addLessons(archived.id, 11);

    expect(landing().stats).toEqual({
      courses: 2,
      lessons: 5,
      instructors: 2,
      categories: 1,
    });
  });

  it("counts every category, whether or not it has a course", () => {
    addCategory("Design");
    addCategory("Data");

    expect(landing().stats.categories).toBe(3);
  });

  it("is all zero on an empty catalogue", () => {
    const empty = createTestDb();

    expect(createLandingPage(empty).get()).toEqual({
      featuredCourses: [],
      stats: { courses: 0, lessons: 0, instructors: 0, categories: 0 },
    });
  });

  it("is not capped at the featured limit", () => {
    for (let i = 0; i < 5; i++) addCourse(`Course ${i}`);

    const result = landing();

    expect(result.featuredCourses).toHaveLength(3);
    expect(result.stats.courses).toBe(6);
  });
});
