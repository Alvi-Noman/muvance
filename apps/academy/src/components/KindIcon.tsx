import {
  AudioLines,
  FileDown,
  FileText,
  Link2,
  Newspaper,
  Play,
  type LucideProps,
} from 'lucide-react';
import type { AcademyLessonKind } from '@muvance/shared';

const icons = {
  video: Play,
  audio: AudioLines,
  pdf: FileText,
  file: FileDown,
  link: Link2,
  text: Newspaper,
};

export function KindIcon({ kind, ...props }: LucideProps & { kind: AcademyLessonKind }) {
  const Icon = icons[kind];
  return <Icon aria-hidden {...props} />;
}
