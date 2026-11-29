import logo from '../common/logo.svg';
import { page } from '../common/api';
import { Button, Card, PageShell } from './kit';
import { usePageData } from './data';

interface AppInfo {
  name: string;
  version: string;
  chrome: string;
  electron: string;
  v8: string;
  node: string;
  userData: string;
  exe: string;
  packaged: boolean;
}

export function AboutPage() {
  const [info] = usePageData<AppInfo>('app.info', null);
  if (!info) return null;
  const rows: [string, string][] = [
    ['Version', info.version],
    ['Chromium engine', info.chrome],
    ['Electron', info.electron],
    ['V8', info.v8],
    ['Program', info.exe],
    ['Profile folder', info.userData],
  ];
  return (
    <PageShell title="Muvance" italic="Browser.">
      <Card className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <img src={logo} alt="" className="size-20 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px]">
            A fast Chromium-based browser by Muvance, with support for Chrome extensions.
          </p>
          <dl className="mt-5 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-[13px]">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="min-w-0 font-mono text-[12px] break-all">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 flex gap-2">
            <Button onClick={() => page.call('app.openProfileFolder')}>Open profile folder</Button>
            <Button variant="ghost" onClick={() => page.call('app.setDefaultBrowser')}>
              Make default browser
            </Button>
          </div>
        </div>
      </Card>
    </PageShell>
  );
}
