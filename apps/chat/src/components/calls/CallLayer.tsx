import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  isTrackReference,
  RoomAudioRenderer,
  RoomContext,
  useIsMuted,
  useIsSpeaking,
  useLocalParticipant,
  useParticipants,
  useTracks,
  VideoTrack,
  type TrackReferenceOrPlaceholder,
} from '@livekit/components-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  DisconnectReason,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  type Participant,
} from 'livekit-client';
import {
  ChevronDown,
  Maximize2,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { ChatCallDto, ChatSpaceDto } from '@muvance/shared';
import { errorMessage } from '@/lib/api';
import { calls, useCallSession, type CallSession } from '@/lib/calls';
import { personOf, spaceTitle, useChat } from '@/lib/data';
import { callSounds, isAndroidApp, unlockAudio } from '@/lib/ringtone';
import { cn } from '@/lib/utils';
import { Avatar, Spinner, useToast } from '../ui';

const RING_SECONDS = 45;

/** The server address is this same site: Caddy (or Vite in development) passes /rtc to LiveKit. */
const liveKitUrl = () =>
  `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;

const isTouch = () => window.matchMedia('(hover: none)').matches;
const canShareScreen = () =>
  typeof navigator.mediaDevices?.getDisplayMedia === 'function' && !isTouch();

/**
 * Everything about calls on screen: the incoming call (with its ringtone), the call you're in
 * (full screen, or shrunk to a bar while you keep chatting), and answering from a notification.
 */
export function CallLayer() {
  const session = useCallSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const { spaceId } = useParams();

  // Browsers only play sound after a tap or click: the first one anywhere allows the ringtone.
  useEffect(() => {
    isAndroidApp(); // Remembers it, when opened by the Android app.
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Opened from a call notification: "Answer", or "Call back" on a missed call.
  useEffect(() => {
    const answer = params.get('answer');
    const back = params.get('call');
    if (!answer && !back) return;
    setParams({}, { replace: true });
    if (answer) {
      calls.answer(qc, answer).catch((error: unknown) => toast(errorMessage(error)));
    } else if (back === 'back' && spaceId) {
      calls.start(qc, spaceId, false).catch((error: unknown) => toast(errorMessage(error)));
    }
  }, [params, setParams, qc, toast, spaceId]);

  return (
    <>
      <IncomingCall />
      {session && <ActiveCall key={session.callId} session={session} />}
    </>
  );
}

/* Ringing ---------------------------------------------------------------------------------- */

function useNow(every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [every]);
  return now;
}

function IncomingCall() {
  const { me, spaces, people, calls: live } = useChat();
  const session = useCallSession();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const dnd = Boolean(me.dndUntil && new Date(me.dndUntil).getTime() > now);

  const ringing = live.find((c) => {
    if (c.startedBy === me.id || c.joinedIds.includes(me.id) || c.declinedIds.includes(me.id)) {
      return false;
    }
    if (session?.callId === c.id) return false;
    if (now - new Date(c.startedAt).getTime() > RING_SECONDS * 1000) return false;
    const space = spaces.find((s) => s.id === c.spaceId);
    if (!space || (space.kind === 'space' && space.muted)) return false;
    return !dnd;
  });

  const ringingId = ringing?.id;
  useEffect(() => {
    // In the Android app, the app rings (one ringtone, on the ringtone volume).
    if (!ringingId || isAndroidApp()) return;
    return callSounds.ring();
  }, [ringingId]);

  if (!ringing) return null;
  const space = spaces.find((s) => s.id === ringing.spaceId)!;
  const caller = personOf(people, ringing.startedBy);
  const where = space.kind === 'space' ? spaceTitle(space, me.id, people) : null;

  const answer = async () => {
    setBusy(true);
    try {
      await calls.answer(qc, ringing.id);
      navigate(`/c/${ringing.spaceId}`);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  const decline = () => {
    calls.decline(ringing).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-3 backdrop-blur-[2px] sm:items-center"
      role="alertdialog"
      aria-label={`Incoming call from ${caller.name}`}
    >
      <div className="animate-slide-in w-full max-w-sm overflow-hidden rounded-[28px] bg-[#111318] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-white shadow-2xl">
        <p className="text-sm font-medium text-white/60">
          {ringing.video ? 'Incoming video call' : 'Incoming voice call'}
        </p>
        <div className="relative mx-auto mt-6 size-28">
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/25" />
          <span className="absolute -inset-2 rounded-full ring-2 ring-emerald-400/40" />
          <Avatar person={caller} className="relative size-28 text-4xl" />
        </div>
        <h2 className="mt-6 truncate text-2xl font-semibold tracking-tight">{caller.name}</h2>
        {where && <p className="mt-1 truncate text-sm text-white/60">in {where}</p>}
        <div className="mt-8 flex items-center justify-center gap-16">
          <RoundButton label="Decline" onClick={decline} tone="red">
            <PhoneOff />
          </RoundButton>
          <RoundButton label="Answer" onClick={() => void answer()} tone="green" busy={busy}>
            {ringing.video ? <Video /> : <Phone />}
          </RoundButton>
        </div>
      </div>
    </div>
  );
}

function RoundButton({
  label,
  onClick,
  tone,
  busy,
  children,
}: {
  label: string;
  onClick: () => void;
  tone: 'red' | 'green';
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <span className="flex flex-col items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        aria-label={label}
        className={cn(
          'inline-flex size-16 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 [&_svg]:size-7',
          tone === 'red' ? 'bg-red-500 hover:bg-red-600' : 'bg-emerald-500 hover:bg-emerald-600',
          tone === 'green' && !busy && 'animate-wiggle',
        )}
      >
        {busy ? <Spinner className="size-6" /> : children}
      </button>
      <span className="text-xs text-white/70">{label}</span>
    </span>
  );
}

/* The call you're in ------------------------------------------------------------------------ */

function ActiveCall({ session }: { session: CallSession }) {
  const toast = useToast();
  const [room, setRoom] = useState<Room | null>(null);
  const [failed, setFailed] = useState('');

  useEffect(() => {
    const r = new Room({
      adaptiveStream: true,
      dynacast: true,
      disconnectOnPageLeave: true,
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      videoCaptureDefaults: { resolution: VideoPresets.h720.resolution, facingMode: 'user' },
      publishDefaults: {
        simulcast: true,
        videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        dtx: true,
        red: true,
      },
    });
    let active = true;
    let connected = false;
    const onDisconnected = (reason?: DisconnectReason) => {
      // Before connecting, a failure shows "Couldn't connect" (below) instead.
      if (!active || !connected) return;
      // Answered on another of your devices: the call carries on there.
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        toast('The call moved to your other device.');
        calls.closed(session.callId);
        return;
      }
      if (reason !== DisconnectReason.CLIENT_INITIATED) void calls.hangUp();
    };
    r.on(RoomEvent.Disconnected, onDisconnected);
    r.on(RoomEvent.ParticipantConnected, () => callSounds.joined());

    r.connect(liveKitUrl(), session.token)
      .then(async () => {
        if (!active) return;
        connected = true;
        setRoom(r);
        await r.localParticipant.setMicrophoneEnabled(true).catch(() => {
          toast('Allow the microphone so others can hear you.');
        });
        if (session.video) {
          await r.localParticipant.setCameraEnabled(true).catch(() => {
            toast('Allow the camera so others can see you.');
          });
        }
      })
      .catch((error: unknown) => {
        if (active) setFailed(errorMessage(error));
      });

    return () => {
      active = false;
      r.off(RoomEvent.Disconnected, onDisconnected);
      void r.disconnect();
    };
    // One connection per call (this component is keyed by the call).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (failed) {
    return (
      <Overlay minimized={false}>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <h2 className="text-2xl font-semibold">Couldn't connect the call</h2>
          <p className="max-w-sm text-white/70">
            Check your internet connection. Some office networks block calls.
          </p>
          <button
            type="button"
            onClick={() => void calls.hangUp()}
            className="rounded-full bg-white px-5 py-2.5 font-medium text-black"
          >
            Close
          </button>
        </div>
      </Overlay>
    );
  }

  if (!room) {
    return (
      <>
        <Overlay minimized={session.minimized}>
          <CallHeader session={session} seconds={null} />
          <div className="relative min-h-0 flex-1 px-2 sm:px-4">
            {session.calling ? (
              <CallingView spaceId={session.spaceId} />
            ) : (
              <div className="flex h-full items-center justify-center">
                <Spinner className="size-8 text-white/70" />
              </div>
            )}
          </div>
          <div className="flex justify-center pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <ControlButton label="Hang up" onClick={() => void calls.hangUp()} tone="red">
              <PhoneOff />
            </ControlButton>
          </div>
        </Overlay>
        {session.minimized && <CallBar session={session} seconds={null} />}
      </>
    );
  }

  return (
    <RoomContext.Provider value={room}>
      <CallScreen session={session} room={room} />
      <RoomAudioRenderer />
    </RoomContext.Provider>
  );
}

function Overlay({ minimized, children }: { minimized: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'fixed inset-0 z-50 flex flex-col bg-[#0c0d10] text-white',
        // Kept mounted (the call goes on) but out of the way.
        minimized && 'pointer-events-none invisible',
      )}
    >
      {children}
    </div>
  );
}

function useCallSpace(spaceId: string) {
  const { me, spaces, people } = useChat();
  const space = spaces.find((s) => s.id === spaceId) as ChatSpaceDto | undefined;
  const title = space ? spaceTitle(space, me.id, people) : 'Call';
  return { space, title, me, people };
}

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(h ? 2 : 1, '0');
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

function CallHeader({ session, seconds }: { session: CallSession; seconds: number | null }) {
  const { title } = useCallSpace(session.spaceId);
  return (
    <header className="flex items-center gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 sm:px-5">
      <button
        type="button"
        onClick={() => calls.minimize()}
        aria-label="Keep chatting (the call goes on)"
        title="Keep chatting"
        className="inline-flex size-10 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10"
      >
        <ChevronDown className="size-6" />
      </button>
      <div className="min-w-0 flex-1 text-center">
        <p className="truncate font-semibold">{title}</p>
        <p className="text-xs text-white/60 tabular-nums">
          {seconds === null ? (session.calling ? 'Calling…' : 'Connecting…') : formatTime(seconds)}
        </p>
      </div>
      <span className="size-10" />
    </header>
  );
}

function CallScreen({ session, room }: { session: CallSession; room: Room }) {
  const toast = useToast();
  const participants = useParticipants();
  const { localParticipant } = useLocalParticipant();
  const micMuted = useIsMuted({ participant: localParticipant, source: Track.Source.Microphone });
  const camOn = localParticipant.isCameraEnabled;
  const sharing = localParticipant.isScreenShareEnabled;
  const others = participants.filter((p) => !p.isLocal).length;
  // The clock starts when someone else is in the call.
  const [talkingSince, setTalkingSince] = useState<number | null>(() =>
    room.remoteParticipants.size > 0 ? Date.now() : null,
  );
  const [audioBlocked, setAudioBlocked] = useState(!room.canPlaybackAudio);
  const now = useNow();

  // While you're calling and nobody has picked up: the ringing-back tone, then "No answer".
  const calling = session.calling && others === 0;
  useEffect(() => {
    if (!calling) return;
    const stop = callSounds.ringback();
    const giveUp = window.setTimeout(() => {
      toast('No answer');
      void calls.hangUp();
    }, RING_SECONDS * 1000);
    return () => {
      stop();
      window.clearTimeout(giveUp);
    };
  }, [calling, toast]);

  useEffect(() => {
    const onStatus = () => setAudioBlocked(!room.canPlaybackAudio);
    const onJoin = () => setTalkingSince((t) => t ?? Date.now());
    room.on(RoomEvent.AudioPlaybackStatusChanged, onStatus);
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => {
      room.off(RoomEvent.AudioPlaybackStatusChanged, onStatus);
      room.off(RoomEvent.ParticipantConnected, onJoin);
    };
  }, [room]);

  const seconds = talkingSince === null ? null : Math.floor((now - talkingSince) / 1000);

  const toggle = async (what: 'mic' | 'cam' | 'screen') => {
    try {
      if (what === 'mic') await localParticipant.setMicrophoneEnabled(micMuted);
      if (what === 'cam') await localParticipant.setCameraEnabled(!camOn);
      if (what === 'screen')
        await localParticipant.setScreenShareEnabled(!sharing, { audio: true });
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name === 'NotAllowedError' && what === 'screen') return; // Cancelled the picker.
      toast(
        what === 'mic'
          ? 'Allow the microphone so others can hear you.'
          : what === 'cam'
            ? 'Allow the camera so others can see you.'
            : errorMessage(error),
      );
    }
  };

  const flip = async () => {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    if (!(track instanceof LocalVideoTrack)) return;
    const facing =
      track.mediaStreamTrack.getSettings().facingMode === 'environment' ? 'user' : 'environment';
    await track.restartTrack({ facingMode: facing }).catch(() => {});
  };

  return (
    <>
      <Overlay minimized={session.minimized}>
        <CallHeader session={session} seconds={seconds} />
        {audioBlocked && (
          <button
            type="button"
            onClick={() => void room.startAudio()}
            className="mx-auto mb-2 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-medium text-black"
          >
            <Volume2 className="size-4" /> Tap to hear the call
          </button>
        )}
        <div className="relative min-h-0 flex-1 px-2 sm:px-4">
          {calling ? <Calling session={session} /> : <Stage />}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 px-3 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:gap-4">
          <ControlButton
            label={micMuted ? 'Unmute' : 'Mute'}
            onClick={() => void toggle('mic')}
            active={micMuted}
          >
            {micMuted ? <MicOff /> : <Mic />}
          </ControlButton>
          <ControlButton
            label={camOn ? 'Turn camera off' : 'Turn camera on'}
            onClick={() => void toggle('cam')}
            active={!camOn}
          >
            {camOn ? <Video /> : <VideoOff />}
          </ControlButton>
          {camOn && isTouch() && (
            <ControlButton label="Switch camera" onClick={() => void flip()}>
              <SwitchCamera />
            </ControlButton>
          )}
          {canShareScreen() && (
            <ControlButton
              label={sharing ? 'Stop presenting' : 'Present your screen'}
              onClick={() => void toggle('screen')}
              active={sharing}
              activeTone="blue"
            >
              <MonitorUp />
            </ControlButton>
          )}
          <ControlButton label="Hang up" onClick={() => void calls.hangUp()} tone="red">
            <PhoneOff />
          </ControlButton>
        </div>
      </Overlay>
      {session.minimized && <CallBar session={session} seconds={seconds} />}
    </>
  );
}

function ControlButton({
  label,
  onClick,
  active,
  activeTone = 'light',
  tone,
  children,
}: {
  label: string;
  onClick: () => void;
  /** Muted, camera off, presenting: shown filled. */
  active?: boolean;
  activeTone?: 'light' | 'blue';
  tone?: 'red';
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'inline-flex size-14 items-center justify-center rounded-full transition active:scale-95 [&_svg]:size-6',
        tone === 'red'
          ? 'w-20 bg-red-500 text-white hover:bg-red-600'
          : active
            ? activeTone === 'blue'
              ? 'bg-accent text-white'
              : 'bg-white text-[#0c0d10]'
            : 'bg-white/12 text-white hover:bg-white/20',
      )}
    >
      {children}
    </button>
  );
}

/** While the other side rings: who you're calling, and your own camera if it's a video call. */
function Calling({ session }: { session: CallSession }) {
  const camera = useTracks([Track.Source.Camera]).find((t) => t.participant.isLocal);
  return (
    <CallingView spaceId={session.spaceId}>
      {camera && isTrackReference(camera) && (
        <VideoTrack
          trackRef={camera}
          className="absolute inset-0 size-full -scale-x-100 object-cover opacity-40"
        />
      )}
    </CallingView>
  );
}

/** Who you're calling (with your own camera behind, once it's on). */
function CallingView({ spaceId, children }: { spaceId: string; children?: ReactNode }) {
  const { space, title, me, people } = useCallSpace(spaceId);
  const others = (space?.members ?? []).filter((m) => m.userId !== me.id).slice(0, 4);
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden rounded-3xl">
      {children}
      <div className="relative flex -space-x-4">
        {others.map((m) => (
          <Avatar
            key={m.userId}
            person={personOf(people, m.userId)}
            className="size-28 text-4xl ring-4 ring-[#0c0d10]"
          />
        ))}
      </div>
      <p className="relative mt-6 text-2xl font-semibold">{title}</p>
      <p className="relative mt-1 animate-pulse text-white/60">Ringing…</p>
    </div>
  );
}

/** Everyone in the call: a grid of people, or a presentation with the people beside it. */
function Stage() {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  const screens = tracks.filter((t) => t.source === Track.Source.ScreenShare);
  const people = tracks.filter((t) => t.source === Track.Source.Camera);
  const presentation = screens[0];

  if (presentation) {
    return (
      <div className="flex h-full flex-col gap-2 lg:flex-row">
        <div className="min-h-0 flex-1">
          <Tile trackRef={presentation} />
        </div>
        <div className="flex shrink-0 gap-2 overflow-auto lg:w-56 lg:flex-col">
          {people.map((t) => (
            <Tile
              key={t.participant.identity}
              trackRef={t}
              className="aspect-video w-40 shrink-0 lg:w-full"
            />
          ))}
        </div>
      </div>
    );
  }
  return <Grid tracks={people} />;
}

function Grid({ tracks }: { tracks: TrackReferenceOrPlaceholder[] }) {
  const n = tracks.length;
  // Two people on a phone: stacked. Then a grid that grows; past 16 people it scrolls.
  const cols = n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
  const sorted = useMemo(
    () => [...tracks].sort((a, b) => Number(a.participant.isLocal) - Number(b.participant.isLocal)),
    [tracks],
  );
  return (
    <div
      className={cn(
        'grid h-full gap-2 overflow-y-auto',
        n === 2 ? 'grid-cols-1 sm:grid-cols-2' : '',
        n > 16 ? 'auto-rows-[minmax(140px,1fr)]' : 'auto-rows-fr',
      )}
      style={n === 2 ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {sorted.map((t) => (
        <Tile key={`${t.participant.identity}:${t.source}`} trackRef={t} />
      ))}
    </div>
  );
}

function Tile({
  trackRef,
  className,
}: {
  trackRef: TrackReferenceOrPlaceholder;
  className?: string;
}) {
  const { people, me } = useChat();
  const participant: Participant = trackRef.participant;
  const isScreen = trackRef.source === Track.Source.ScreenShare;
  const speaking = useIsSpeaking(participant);
  const micMuted = useIsMuted({ participant, source: Track.Source.Microphone });
  const videoMuted = useIsMuted(trackRef);
  const hasVideo = isTrackReference(trackRef) && !videoMuted;
  const person =
    participant.identity === me.id
      ? { ...me, online: true }
      : personOf(people, participant.identity);
  const name = participant.isLocal ? 'You' : person.name || participant.name || 'Guest';

  return (
    <div
      className={cn(
        'relative flex min-h-0 items-center justify-center overflow-hidden rounded-2xl bg-[#1b1d23] ring-2 transition',
        speaking && !isScreen ? 'ring-emerald-400' : 'ring-transparent',
        className ?? 'h-full w-full',
      )}
    >
      {hasVideo ? (
        <VideoTrack
          trackRef={trackRef}
          className={cn(
            'size-full',
            isScreen ? 'object-contain' : 'object-cover',
            participant.isLocal && !isScreen && '-scale-x-100',
          )}
        />
      ) : (
        <div className="flex flex-col items-center gap-3">
          <span className={cn('rounded-full', speaking && 'animate-pulse')}>
            <Avatar person={person} className="size-[clamp(3.5rem,14vmin,7rem)] text-3xl" />
          </span>
        </div>
      )}
      <span className="absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium backdrop-blur">
        {micMuted && !isScreen && <MicOff className="size-3.5 text-red-300" />}
        <span className="truncate">{isScreen ? `${name} (presenting)` : name}</span>
      </span>
    </div>
  );
}

/** The call, shrunk to a bar at the top so you can keep chatting. */
function CallBar({ session, seconds }: { session: CallSession; seconds: number | null }) {
  const { title } = useCallSpace(session.spaceId);
  return (
    <div className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-emerald-600 py-1 pr-1 pl-4 text-white shadow-lg">
      <button
        type="button"
        onClick={() => calls.restore()}
        className="flex min-w-0 items-center gap-2 py-1 text-sm font-medium"
      >
        <span className="size-2 animate-pulse rounded-full bg-white" />
        <span className="max-w-[40vw] truncate">{title}</span>
        <span className="tabular-nums opacity-90">
          {seconds === null ? (session.calling ? 'Calling…' : '…') : formatTime(seconds)}
        </span>
        <Maximize2 className="size-4 opacity-90" />
      </button>
      <button
        type="button"
        onClick={() => void calls.hangUp()}
        aria-label="Hang up"
        className="ml-1 inline-flex size-8 items-center justify-center rounded-full bg-red-500 hover:bg-red-600"
      >
        <PhoneOff className="size-4" />
      </button>
    </div>
  );
}

/* In a conversation ------------------------------------------------------------------------- */

/** The call going on in a conversation, if any. */
export function useSpaceCall(spaceId: string): ChatCallDto | undefined {
  const chat = useChat();
  return chat.calls.find((c) => c.spaceId === spaceId);
}

/** Starting a call from a conversation (a voice call, or with cameras on). */
export function useStartCall(spaceId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  const session = useCallSession();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const start = async (video: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    unlockAudio();
    try {
      await calls.start(qc, spaceId, video);
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return { start, disabled: busy || session?.spaceId === spaceId };
}

/**
 * The call buttons at the top of a conversation. Phones show only the voice call; a video call
 * (used less) is in the conversation's ⋮ menu there.
 */
export function CallButtons({ spaceId }: { spaceId: string }) {
  const { start, disabled } = useStartCall(spaceId);
  return (
    <>
      <HeaderIcon label="Voice call" onClick={() => void start(false)} disabled={disabled}>
        <Phone />
      </HeaderIcon>
      <HeaderIcon
        label="Video call"
        onClick={() => void start(true)}
        disabled={disabled}
        className="max-sm:hidden"
      >
        <Video />
      </HeaderIcon>
    </>
  );
}

function HeaderIcon({
  label,
  onClick,
  disabled,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-full text-ink/75 transition hover:bg-black/5 hover:text-ink disabled:opacity-40 [&_svg]:size-[18px]',
        className,
      )}
    >
      {children}
    </button>
  );
}

/** "Call in progress · Join", under the header of a conversation with a call going on. */
export function CallBanner({ spaceId }: { spaceId: string }) {
  const call = useSpaceCall(spaceId);
  const session = useCallSession();
  const qc = useQueryClient();
  const toast = useToast();
  const { people } = useChat();
  if (!call || session?.callId === call.id) return null;
  const starter = personOf(people, call.startedBy);
  return (
    <div className="flex items-center gap-3 border-b border-emerald-100 bg-emerald-50 px-4 py-2 text-sm text-emerald-900 sm:px-5">
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {call.video ? 'Video' : 'Voice'} call in progress · started by {starter.name}
      </span>
      <button
        type="button"
        onClick={() => {
          unlockAudio();
          calls.answer(qc, call.id).catch((error: unknown) => toast(errorMessage(error)));
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 font-medium text-white hover:bg-emerald-700"
      >
        {call.video ? <Video className="size-4" /> : <Phone className="size-4" />} Join
      </button>
    </div>
  );
}
