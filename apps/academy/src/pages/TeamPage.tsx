import { useState } from 'react';
import { Link } from 'react-router';
import type { AcademyTeamDto } from '@muvance/shared';
import { colorOf } from '@/components/Cover';
import { ago, count } from '@/lib/format';
import { useTeam } from '@/lib/queries';
import { Avatar, Button, Empty, Spinner } from '@/ui';

type Person = AcademyTeamDto['people'][number];

/** Managers: who is on what, and how far. */
export function TeamPage() {
  const query = useTeam();
  const [courseId, setCourseId] = useState('');
  const team = query.data;
  if (!team)
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        {query.isError ? (
          <Empty title="This didn’t load" text="Check your internet connection, then try again.">
            <Button onClick={() => void query.refetch()}>Try again</Button>
          </Empty>
        ) : (
          <Spinner className="size-6 text-muted" />
        )}
      </main>
    );

  const courses = courseId ? team.courses.filter((c) => c.id === courseId) : team.courses;
  const total = courses.reduce((n, c) => n + c.lessonCount, 0);
  const doneOf = (p: Person) => courses.reduce((n, c) => n + (p.done[c.id] ?? 0), 0);
  const people = [...team.people].sort(
    (a, b) => doneOf(b) - doneOf(a) || a.name.localeCompare(b.name),
  );

  return (
    <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 pb-20 sm:px-6">
      <title>Team · Muvance Academy</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.03em]">Team</h1>
          <p className="mt-2 text-sm text-muted">
            How far everyone is in the published courses. Notes stay private.
          </p>
        </div>
        {team.courses.length > 1 && (
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            aria-label="Course"
            className="h-10 max-w-full rounded-xl bg-surface px-3 text-sm font-medium ring-1 ring-line ring-inset"
          >
            <option value="">All courses</option>
            {team.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {!team.courses.length ? (
        <div className="mt-8">
          <Empty
            title="No published courses yet"
            text="Publish a course, and everyone’s progress in it shows up here."
          >
            <Link to="/studio" className="text-sm font-medium text-accent-ink underline">
              Open the Studio
            </Link>
          </Empty>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line rounded-2xl bg-surface ring-1 ring-line">
          {people.map((p) => {
            const done = doneOf(p);
            const started = courses.filter((c) => p.done[c.id] !== undefined);
            return (
              <li
                key={p.id}
                className="grid items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-5 md:grid-cols-[240px_minmax(0,1fr)_130px]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={p.name} url={p.avatarUrl} className="size-9" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{p.name}</div>
                    <div className="text-[13px] text-muted">
                      {p.lastAt ? `Active ${ago(p.lastAt)}` : 'Hasn’t started'}
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  {started.map((c) => {
                    const n = p.done[c.id]!;
                    return (
                      <div key={c.id} className="flex items-center gap-3 text-[13px]">
                        <span className="w-40 shrink-0 truncate lg:w-56" title={c.title}>
                          {c.title}
                        </span>
                        <span className="h-1.5 min-w-0 flex-1 -skew-x-[22deg] overflow-hidden bg-ink/10">
                          <span
                            className="block h-full"
                            style={{
                              width: `${c.lessonCount ? (n / c.lessonCount) * 100 : 0}%`,
                              backgroundColor: colorOf(c.color),
                            }}
                          />
                        </span>
                        <span className="w-12 shrink-0 text-right text-muted tabular-nums">
                          {n}/{c.lessonCount}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="text-[13px] text-muted md:text-right">
                  <span className="font-medium text-ink tabular-nums">{done}</span> of{' '}
                  {count(total, 'lesson')}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
