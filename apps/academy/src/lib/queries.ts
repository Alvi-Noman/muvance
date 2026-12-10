import { useCallback } from 'react';
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AcademyCourseCardDto,
  AcademyCourseDto,
  AcademyNoteDto,
  AcademyProgressInput,
  AcademyTeamDto,
  MeDto,
} from '@muvance/shared';
import { api, ApiClientError } from './api-client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (times, error) =>
        times < 2 && !(error instanceof ApiClientError && error.status < 500),
    },
  },
});

export const useMe = () =>
  useQuery({ queryKey: ['me'], queryFn: () => api.get<MeDto>('/auth/me'), staleTime: 5 * 60_000 });

export function useIsManager() {
  return useMe().data?.permissions.includes('team:manage') ?? false;
}

export const useCourses = () =>
  useQuery({
    queryKey: ['courses'],
    queryFn: () => api.get<AcademyCourseCardDto[]>('/academy/courses'),
  });

export const useCourse = (id: string) =>
  useQuery({
    queryKey: ['course', id],
    queryFn: () => api.get<AcademyCourseDto>(`/academy/courses/${id}`),
  });

export const useNotes = (courseId: string) =>
  useQuery({
    queryKey: ['notes', courseId],
    queryFn: () => api.get<AcademyNoteDto[]>(`/academy/courses/${courseId}/notes`),
  });

export const useTeam = () =>
  useQuery({ queryKey: ['team'], queryFn: () => api.get<AcademyTeamDto>('/academy/team') });

/** Saves how far you are, showing it at once. Answers whether it was stored. */
export function useSaveProgress(courseId: string) {
  const client = useQueryClient();
  return useCallback(
    async (change: Omit<AcademyProgressInput, 'courseId'>) => {
      const key = ['course', courseId];
      client.setQueryData<AcademyCourseDto>(key, (course) => {
        if (!course) return course;
        const before = course.progress[change.lessonId];
        return {
          ...course,
          progress: {
            ...course.progress,
            [change.lessonId]: {
              position: change.position ?? before?.position ?? 0,
              completed: change.completed ?? before?.completed ?? false,
              updatedAt: new Date().toISOString(),
            },
          },
        };
      });
      try {
        // keepalive: still sent when the tab is being closed.
        const res = await fetch(api.url('/academy/progress'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ courseId, ...change }),
          credentials: 'include',
          keepalive: true,
        });
        void client.invalidateQueries({ queryKey: ['courses'] });
        if (!res.ok && change.completed !== undefined)
          void client.invalidateQueries({ queryKey: key });
        return res.ok;
      } catch {
        return false;
      }
    },
    [client, courseId],
  );
}

export const fileUrl = (id: string) => api.url(`/academy/files/${id}`);
export const downloadUrl = (id: string) => `${fileUrl(id)}?download`;

function isLocal() {
  return ['localhost', '127.0.0.1'].includes(window.location.hostname);
}

/** The Muvance accounts app, which brings people back to the page they were on. */
export function accountsUrl(path = '/', back = window.location.href) {
  const base = isLocal()
    ? 'http://localhost:5178'
    : `${window.location.protocol}//accounts.${window.location.hostname.split('.').slice(-2).join('.')}`;
  const url = new URL(path, base);
  url.searchParams.set('continue', back);
  return url.toString();
}
