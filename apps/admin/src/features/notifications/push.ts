import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api } from '@/lib/api-client';

type WindowWithCapacitor = Window & { Capacitor?: { isNativePlatform?: () => boolean } };

/** True only inside the Android app, where Capacitor adds itself to the page. */
const isNativeApp = () => (window as WindowWithCapacitor).Capacitor?.isNativePlatform?.() === true;

/** What a new lead push carries. `action` says which part of the notification was tapped. */
/**
 * kind is 'follow_up' for reminders, 'assignment' for a task a teammate gave you, 'growth' for
 * someone under 4 lac who wants Growth Starter (leadId is then their Under 4 lac entry); missing
 * for new leads.
 */
type LeadPush = { leadId?: string; title?: string; body?: string; action?: string; kind?: string };

// This phone's push token, so signing out can stop alerts for this account.
let currentToken: string | null = null;

/** Called before signing out, while the session can still authorise it. */
export async function stopPush() {
  if (!currentToken) return;
  const token = currentToken;
  currentToken = null;
  await api.post('/devices/unregister', { token }).catch(() => {});
}

/** The page a push opens. */
const pageFor = (leadId: string, kind?: string, action?: string) =>
  kind === 'growth'
    ? '/under-4-lac'
    : `/leads/${leadId}${action === 'disqualify' ? '?disqualify=1' : ''}`;

function playAlert(kind?: string) {
  // The system only plays the channel's sound when the app is in the background.
  const sound =
    kind === 'assignment' ? 'assignment' : kind === 'growth' ? 'growth-lead' : 'new-lead';
  void new Audio(`/sounds/${sound}.wav`).play().catch(() => {});
}

/** In the Android app: asks for permission, saves this phone, and handles incoming alerts. */
export function usePushNotifications(enabled: boolean) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled || !isNativeApp()) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    void (async () => {
      const { PushNotifications } = await import('@capacitor/push-notifications');
      if (cancelled) return;

      await PushNotifications.createChannel({
        id: 'new-leads',
        name: 'New leads',
        description: 'Plays a sound when someone books a call.',
        importance: 5,
        visibility: 1,
        sound: 'new_lead',
        vibration: true,
        lights: true,
        lightColor: '#5CE1FF',
      });
      await PushNotifications.createChannel({
        id: 'assignments',
        name: 'Assigned to you',
        description: 'Rings when a teammate hands you a lead or a task.',
        importance: 5,
        visibility: 1,
        sound: 'assignment',
        vibration: true,
        lights: true,
        lightColor: '#A78BFA',
      });
      await PushNotifications.createChannel({
        id: 'growth-leads',
        name: 'Under 4 lac',
        description: 'Plays when someone under 4 lac wants the Growth Starter plan.',
        importance: 5,
        visibility: 1,
        sound: 'growth_lead',
        vibration: true,
        lights: true,
        lightColor: '#FACC15',
      });

      const handles = await Promise.all([
        PushNotifications.addListener('registration', ({ value }) => {
          currentToken = value;
          void api.post('/devices', { token: value }).catch(() => {});
        }),
        PushNotifications.addListener('pushNotificationReceived', (notification) => {
          const { leadId, title, body, kind } = notification.data as LeadPush;
          // Only new bookings get a Requalify button.
          const isNewLead = !kind;
          playAlert(kind);
          void queryClient.invalidateQueries();
          toast(title ?? 'New lead', {
            description: body,
            duration: 10_000,
            action: leadId
              ? { label: 'Open', onClick: () => void navigate(pageFor(leadId, kind)) }
              : undefined,
            cancel:
              leadId && isNewLead
                ? {
                    label: 'Requalify',
                    onClick: () => void navigate(`/leads/${leadId}?disqualify=1`),
                  }
                : undefined,
          });
        }),
        PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
          const { leadId, action, kind } = notification.data as LeadPush;
          if (!leadId) return;
          // Disqualifying needs a reason, so the button opens the dialog rather than doing it.
          void navigate(pageFor(leadId, kind, action));
        }),
      ]);
      cleanup = () => handles.forEach((handle) => void handle.remove());
      if (cancelled) return cleanup();

      let { receive } = await PushNotifications.checkPermissions();
      if (receive === 'prompt' || receive === 'prompt-with-rationale') {
        ({ receive } = await PushNotifications.requestPermissions());
      }
      if (receive === 'granted' && !cancelled) await PushNotifications.register();
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [enabled, navigate, queryClient]);
}
