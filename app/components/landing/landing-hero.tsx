import { Link } from "react-router";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Layers,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import type { CatalogueStats } from "~/modules/landing-page/types";

const PROMISES = [
  "Structured modules, one lesson at a time",
  "Quizzes that check what you just learned",
  "Progress saved as you go",
];

export function LandingHero({
  stats,
  signedIn,
}: {
  stats: CatalogueStats;
  signedIn: boolean;
}) {
  return (
    <section className="mx-auto grid max-w-6xl gap-12 px-6 py-20 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:py-28">
      <HeroCopy signedIn={signedIn} />
      <CataloguePanel stats={stats} />
    </section>
  );
}

function HeroCopy({ signedIn }: { signedIn: boolean }) {
  return (
    <div>
      <p className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
        <span className="size-1.5 rounded-full bg-primary" />
        Self-paced courses for developers
      </p>
      <h1 className="mt-6 text-5xl font-bold tracking-tight sm:text-6xl">
        Learn to code,
        <br />
        <span className="text-muted-foreground">at your own pace</span>
      </h1>
      <p className="mt-6 max-w-xl text-lg text-muted-foreground">
        Structured courses built by experienced instructors. Track your
        progress, take quizzes, and build real-world skills.
      </p>
      <div className="mt-10 flex flex-wrap items-center gap-3">
        <Button asChild size="lg">
          <Link to="/courses">
            Browse Courses
            <ArrowRight className="ml-2 size-4" />
          </Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          {signedIn ? (
            <Link to="/dashboard">Go to your dashboard</Link>
          ) : (
            <Link to="/signup">Create a free account</Link>
          )}
        </Button>
      </div>
    </div>
  );
}

function CataloguePanel({ stats }: { stats: CatalogueStats }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/40 p-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        The catalogue today
      </p>
      <dl className="mt-6 grid grid-cols-2 gap-6">
        <Stat icon={BookOpen} value={stats.courses} label="Courses" />
        <Stat icon={Layers} value={stats.lessons} label="Lessons" />
        <Stat icon={Users} value={stats.instructors} label="Instructors" />
        <Stat
          icon={GraduationCap}
          value={stats.categories}
          label="Categories"
        />
      </dl>
      <ul className="mt-8 space-y-3 border-t border-border pt-6 text-sm">
        {PROMISES.map((promise) => (
          <li key={promise} className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
            {promise}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Stat({
  icon: Icon,
  value,
  label,
}: {
  icon: LucideIcon;
  value: number;
  label: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
        <Icon className="size-5 text-primary" />
      </div>
      <div className="flex flex-col-reverse">
        <dt className="mt-1 text-sm text-muted-foreground">{label}</dt>
        <dd className="text-2xl font-bold leading-none">{value}</dd>
      </div>
    </div>
  );
}
