import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../common/styles.css';
import { AboutPage } from './AboutPage';
import { BookmarksPage } from './BookmarksPage';
import { DownloadsPage } from './DownloadsPage';
import { ErrorPage } from './ErrorPage';
import { ExtensionsPage } from './ExtensionsPage';
import { HistoryPage } from './HistoryPage';
import { NewTabPage } from './NewTabPage';
import { SettingsPage } from './SettingsPage';

const PAGES = {
  newtab: { title: 'New tab', Component: NewTabPage },
  settings: { title: 'Settings', Component: SettingsPage },
  history: { title: 'History', Component: HistoryPage },
  bookmarks: { title: 'Bookmarks', Component: BookmarksPage },
  downloads: { title: 'Downloads', Component: DownloadsPage },
  extensions: { title: 'Extensions', Component: ExtensionsPage },
  about: { title: 'About Muvance Browser', Component: AboutPage },
  error: { title: 'Page not available', Component: ErrorPage },
} as const;

const entry = PAGES[location.hostname as keyof typeof PAGES] ?? PAGES.error;
document.title = entry.title;
const { Component } = entry;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Component />
  </StrictMode>,
);
