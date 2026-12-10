import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { academyColors, type AcademyCourseDto, type AcademyCourseInput } from '@muvance/shared';
import { Cover } from '@/components/Cover';
import { api, errorMessage } from '@/lib/api-client';
import { totalSeconds } from '@/lib/course';
import { ago, count, duration } from '@/lib/format';
import { useCourses } from '@/lib/queries';
import { newId } from '@/lib/useCourseDraft';
import { Button, Empty, Spinner } from '@/ui';

export function StudioPage() {
  const query = useCourses();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const courses = [...(query.data ?? [])].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const create = async () => {
    setCreating(true);
    try {
      const course = await api.post<AcademyCourseDto>('/academy/courses', {
        title: 'Untitled course',
        summary: '',
        description: '',
        category: '',
        // A new colour each time, so courses without a picture look different.
        color: academyColors[courses.length % academyColors.length]!,
        coverId: null,
        sections: [{ id: newId(), title: 'Lessons', lessons: [] }],
      } satisfies AcademyCourseInput);
      void client.invalidateQueries({ queryKey: ['courses'] });
      void navigate(`/studio/${course.id}`, { state: { fresh: true } });
    } catch (error) {
      toast.error(errorMessage(error));
      setCreating(false);
    }
  };

  const button = (
    <Button variant="accent" disabled={creating} onClick={() => void create()}>
      {creating ? <Spinner /> : <Plus />} New course
    </Button>
  );

  return (
    <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 pb-20 sm:px-6">
      <title>Studio · Muvance Academy</title>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-[-0.03em]">Studio</h1>
          <p className="mt-2 text-sm text-muted">
            Make courses for the team. Only owners and admins see this page and drafts.
          </p>
        </div>
        {courses.length > 0 && button}
      </div>
      {query.isPending ? (
        <div className="flex justify-center py-24">
          <Spinner className="size-6 text-muted" />
        </div>
      ) : !courses.length ? (
        <div className="mt-8">
          <Empty
            title="Make your first course"
            text="Drop in videos, PDFs, audio or any other file, and each one becomes a lesson. Nobody else sees it until you publish."
          >
            {button}
          </Empty>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line overflow-hidden rounded-2xl bg-surface ring-1 ring-line">
          {courses.map((c) => {
            const seconds = totalSeconds(c.lessons);
            return (
              <li key={c.id}>
                <Link
                  to={`/studio/${c.id}`}
                  className="flex items-center gap-4 p-3 -outline-offset-2 transition hover:bg-sunken/60 sm:gap-5 sm:p-4"
                >
                  <Cover
                    id={c.id}
                    color={c.color}
                    coverId={c.coverId}
                    className="aspect-video w-24 shrink-0 rounded-xl sm:w-36"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-base font-semibold tracking-tight">
                      {c.title}
                    </span>
                    <span className="mt-1 block text-[13px] text-muted">
                      {count(c.lessons.length, 'lesson')}
                      {seconds ? `, ${duration(seconds)}` : ''}
                      <span className="max-sm:hidden">. Edited {ago(c.updatedAt)}</span>
                    </span>
                  </span>
                  <StatusBadge published={c.status === 'published'} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

export function StatusBadge({ published }: { published: boolean }) {
  return (
    <span
      className={
        published
          ? 'shrink-0 rounded-full bg-good-soft px-2.5 py-1 text-xs font-semibold text-good'
          : 'shrink-0 rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-muted'
      }
    >
      {published ? 'Published' : 'Draft'}
    </span>
  );
}
