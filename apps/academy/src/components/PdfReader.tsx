import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Download, Maximize, Minimize, Minus, Plus } from 'lucide-react';
import { getDocument, PDFWorker, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import Worker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { cn } from '@/lib/cn';
import { IconButton, Spinner } from '@/ui';
import type { PlayerHandle } from './useMedia';

const GAP = 16;
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** Phones refuse to draw canvases bigger than this. */
const MAX_PIXELS = 16_000_000;

/** One page, drawn when it's near the screen and cleared when it's far (long PDFs stay light). */
function Page({
  pdf,
  number,
  width,
  ratio,
}: {
  pdf: PDFDocumentProxy;
  number: number;
  width: number;
  ratio: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [height, setHeight] = useState(ratio);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), {
      root: box.current!.closest('[data-pdf-scroll]'),
      rootMargin: '1200px 0px',
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near || width <= 0) return;
    let task: RenderTask | null = null;
    let stopped = false;
    // A fresh canvas each time: a cancelled drawing may still hold the old one.
    const target = document.createElement('canvas');
    void (async () => {
      try {
        const page = await pdf.getPage(number);
        if (stopped) return;
        const size = page.getViewport({ scale: 1 });
        setHeight(size.height / size.width);
        const wanted = (width * Math.min(window.devicePixelRatio || 1, 2.5)) / size.width;
        const most = Math.sqrt(MAX_PIXELS / (size.width * size.height));
        const viewport = page.getViewport({ scale: Math.min(wanted, most) });
        target.width = Math.floor(viewport.width);
        target.height = Math.floor(viewport.height);
        target.className = 'block size-full';
        task = page.render({ canvas: target, viewport });
        await task.promise;
        if (!stopped) canvas.current?.replaceChildren(target);
      } catch {
        // Scrolled away or zoomed while drawing.
      }
    })();
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [near, pdf, number, width]);

  useEffect(() => {
    if (!near) canvas.current?.replaceChildren();
  }, [near]);

  return (
    <div
      ref={box}
      data-page={number}
      className="mx-auto overflow-hidden bg-white shadow-[0_1px_8px_rgba(0,0,0,0.18)]"
      style={{ width, height: width * height, marginBottom: GAP }}
    >
      <div ref={canvas} className="size-full" />
    </div>
  );
}

export function PdfReader({
  src,
  downloadHref,
  start,
  onPage,
  onFinished,
  handle,
}: {
  src: string;
  downloadHref: string;
  start: number;
  onPage: (page: number) => void;
  /** Once, on reaching the last page. */
  onFinished: () => void;
  handle: Ref<PlayerHandle>;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<{ doc: PDFDocumentProxy; ratio: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [page, setPage] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const callbacks = useRef({ onPage, onFinished });
  const current = useRef({ page: 1, started: false, finished: false });
  useEffect(() => {
    callbacks.current = { onPage, onFinished };
  });

  useEffect(() => {
    let stopped = false;
    const port = new Worker();
    const worker = PDFWorker.create({ port });
    const task = getDocument({
      url: src,
      worker,
      withCredentials: true,
      cMapUrl: '/pdfjs/cmaps/',
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
    });
    task.onProgress = ({ loaded: got, total }: { loaded: number; total: number }) => {
      if (!stopped && total) setLoaded(got / total);
    };
    task.promise
      .then(async (doc) => {
        const size = (await doc.getPage(1)).getViewport({ scale: 1 });
        if (!stopped) setPdf({ doc, ratio: size.height / size.width });
      })
      .catch(() => {
        if (!stopped) setFailed(true);
      });
    return () => {
      stopped = true;
      void task.destroy().finally(() => {
        worker.destroy();
        port.terminate();
      });
    };
  }, [src]);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(scroller.current!);
    const onChange = () => setFullscreen(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      observer.disconnect();
      document.removeEventListener('fullscreenchange', onChange);
    };
  }, []);

  const goTo = useCallback((number: number) => {
    const box = scroller.current;
    const target = box?.querySelector<HTMLElement>(`[data-page="${number}"]`);
    if (box && target) box.scrollTop = target.offsetTop - GAP;
  }, []);
  useImperativeHandle(handle, () => ({ time: () => current.current.page, seek: goTo }), [goTo]);

  const pageWidth = Math.floor(Math.max(0, Math.min(width - 2 * GAP, 900)) * zoom);

  // Open where you left off; keep the same page in view when zooming.
  useEffect(() => {
    if (!pdf || !pageWidth) return;
    const now = current.current;
    goTo(now.started ? now.page : Math.max(1, Math.min(start, pdf.doc.numPages)));
    now.started = true;
  }, [pdf, pageWidth, goTo, start]);

  const onScroll = () => {
    const box = scroller.current;
    const now = current.current;
    if (!box || !pdf || !now.started) return;
    const middle = box.scrollTop + box.clientHeight * 0.45;
    let at = 1;
    for (const el of box.querySelectorAll<HTMLElement>('[data-page]')) {
      if (el.offsetTop > middle) break;
      at = Number(el.dataset.page);
    }
    const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 24;
    if (atEnd) at = pdf.doc.numPages;
    if (at !== now.page) {
      now.page = at;
      setPage(at);
      callbacks.current.onPage(at);
    }
    if (atEnd && !now.finished) {
      now.finished = true;
      callbacks.current.onFinished();
    }
  };

  const zoomBy = (step: number) =>
    setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + step))]!);

  return (
    <div
      ref={frame}
      data-testid="pdf-reader"
      className={cn(
        'flex h-[calc(100dvh-11rem)] min-h-[420px] flex-col overflow-hidden bg-sunken ring-1 ring-line sm:rounded-2xl',
        fullscreen && 'h-full sm:rounded-none',
      )}
    >
      <div className="flex items-center gap-1 border-b border-line bg-surface px-2 py-1.5">
        <span className="px-2 text-[13px] text-muted tabular-nums">
          {pdf ? (
            <>
              Page <span className="font-medium text-ink">{page}</span> of {pdf.doc.numPages}
            </>
          ) : (
            'PDF'
          )}
        </span>
        <span className="flex-1" />
        <IconButton label="Zoom out" onClick={() => zoomBy(-1)} disabled={zoom === ZOOMS[0]}>
          <Minus />
        </IconButton>
        <button
          type="button"
          onClick={() => setZoom(1)}
          title="Fit the width"
          className="w-12 text-center text-[13px] text-muted tabular-nums hover:text-ink"
        >
          {Math.round(zoom * 100)}%
        </button>
        <IconButton label="Zoom in" onClick={() => zoomBy(1)} disabled={zoom === ZOOMS.at(-1)}>
          <Plus />
        </IconButton>
        <a
          href={downloadHref}
          aria-label="Download"
          title="Download"
          className="inline-flex size-9 items-center justify-center rounded-xl text-muted hover:bg-sunken hover:text-ink"
        >
          <Download className="size-[18px]" />
        </a>
        {document.fullscreenEnabled && (
          <IconButton
            label={fullscreen ? 'Leave full screen' : 'Full screen'}
            onClick={() =>
              void (fullscreen ? document.exitFullscreen() : frame.current?.requestFullscreen())
            }
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </IconButton>
        )}
      </div>
      <div
        ref={scroller}
        data-pdf-scroll
        tabIndex={0}
        aria-label="PDF pages"
        onScroll={onScroll}
        className="scrollbar-thin relative min-h-0 flex-1 overflow-auto pt-4 -outline-offset-2"
      >
        {pdf ? (
          Array.from({ length: pdf.doc.numPages }, (_, i) => (
            <Page key={i} pdf={pdf.doc} number={i + 1} width={pageWidth} ratio={pdf.ratio} />
          ))
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted">
            {failed ? (
              'This PDF couldn’t be opened here. Download it to read it instead.'
            ) : (
              <>
                <Spinner className="size-6" />
                {loaded > 0 && loaded < 1 && `${Math.round(loaded * 100)}%`}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
