import { Coffee, House, Link2, LogOut, Play, ShieldCheck, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ACCOUNTS_URL } from '../lib/config';
import { cleanUrl, isWeb } from '../lib/url';
import { api, loadStatus, useLive } from './api';
import logo from './logo.svg';

const open = async (url: string) => {
  await chrome.tabs.create({ url });
  window.close();
};

function Item({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-[13.5px] hover:bg-hover"
    >
      <Icon className="size-4 text-hud" aria-hidden />
      {label}
    </button>
  );
}

/** The toolbar button: who is signed in, breaks, and a few shortcuts. */
export function PopupPage() {
  const [status, refresh] = useLive(loadStatus);
  const [page, setPage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const onBreak = status?.monitor.onBreak ?? false;
  useEffect(() => {
    if (!onBreak) return;
    const timer = setInterval(refresh, 10_000); // Break minutes tick over while this is open.
    return () => clearInterval(timer);
  }, [onBreak, refresh]);
  useEffect(() => {
    void chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => setPage(isWeb(tab?.url) ? tab.url : null));
  }, []);

  if (!status) return <div className="h-40 w-72" />;
  const { me, monitor } = status;

  return (
    <div className="w-72 p-3">
      <div className="flex items-center gap-3 px-2 pt-1 pb-3">
        <img src={logo} alt="" className="size-9 rounded-lg" />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold">{me?.name || 'Muvance'}</p>
          <p className="truncate text-[12px] text-muted">{me?.email ?? 'Not signed in'}</p>
        </div>
      </div>

      {!status.unlocked ? (
        <button
          type="button"
          onClick={() => void open(chrome.runtime.getURL('signin.html'))}
          className="hud-button h-11 w-full rounded-lg text-[14px] font-semibold"
        >
          Sign in
        </button>
      ) : (
        <>
          {(monitor.tracking || onBreak) && (
            <div className="mb-2 rounded-lg border border-line bg-surface p-3">
              <button
                type="button"
                onClick={() => void api.toggleBreak().then(refresh, refresh)}
                className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg text-[13.5px] font-semibold ${
                  onBreak ? 'hud-button' : 'border border-line text-amber hover:bg-hover'
                }`}
              >
                {onBreak ? (
                  <Play className="size-4" aria-hidden />
                ) : (
                  <Coffee className="size-4" aria-hidden />
                )}
                {onBreak ? 'Back to work' : 'Take a break'}
              </button>
              <p className="mt-2 text-center text-[12px] text-muted">
                {Math.floor(monitor.breakUsedSeconds / 60)} of {monitor.breakMinutes} break minutes
                used today
              </p>
            </div>
          )}
          {page && (
            <Item
              icon={Link2}
              label={copied ? 'Copied' : 'Copy clean link to this page'}
              onClick={() =>
                void navigator.clipboard.writeText(cleanUrl(page)).then(() => setCopied(true))
              }
            />
          )}
          <Item
            icon={House}
            label="Home"
            onClick={() => void open(chrome.runtime.getURL('newtab.html'))}
          />
          <Item icon={ShieldCheck} label="My account" onClick={() => void open(ACCOUNTS_URL)} />
          <Item
            icon={LogOut}
            label="Sign out"
            onClick={() => void api.signOut().finally(() => window.close())}
          />
        </>
      )}
    </div>
  );
}
