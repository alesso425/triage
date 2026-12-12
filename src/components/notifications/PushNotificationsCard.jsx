import { useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { VAPID_PUBLIC_KEY } from "@/lib/push-config";
import { getPushNotificationStatus, removePushSubscription, savePushSubscription } from "@/lib/server-fns";

function applicationServerKey(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function deviceTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
}

async function saveSubscription(subscription) {
  const data = subscription.toJSON();
  if (!data.endpoint || !data.keys?.p256dh || !data.keys?.auth) {
    throw new Error("The browser returned an incomplete push subscription.");
  }
  await savePushSubscription({
    data: {
      endpoint: data.endpoint,
      keys: data.keys,
      timezone: deviceTimezone(),
    },
  });
}

export default function PushNotificationsCard() {
  const [registration, setRegistration] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [otherCount, setOtherCount] = useState(0);
  const [unsupported, setUnsupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (
      !window.isSecureContext ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      setUnsupported(true);
      return;
    }

    let active = true;
    Promise.all([
      navigator.serviceWorker.register("/push-service-worker.js"),
      getPushNotificationStatus(),
    ])
      .then(async ([serviceWorker, status]) => {
        const subscription = await serviceWorker.pushManager.getSubscription();
        if (subscription) await saveSubscription(subscription);
        if (!active) return;
        setRegistration(serviceWorker);
        setEnabled(Boolean(subscription));
        setOtherCount(status.count || 0);
      })
      .catch((problem) => {
        if (active) setError(problem?.message || "Couldn’t prepare push notifications.");
      });

    return () => {
      active = false;
    };
  }, []);

  const enable = async () => {
    if (!registration || busy) return;
    setBusy(true);
    setError("");
    try {
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") {
        throw new Error("Allow notifications in your browser or device settings to enable Triage reminders.");
      }
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: applicationServerKey(VAPID_PUBLIC_KEY),
        });
      }
      await saveSubscription(subscription);
      setEnabled(true);
      setOtherCount((count) => count + 1);
    } catch (problem) {
      setError(problem?.message || "Couldn’t enable push notifications.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    if (!registration || busy) return;
    setBusy(true);
    setError("");
    try {
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription({ data: { endpoint: subscription.endpoint } });
        await subscription.unsubscribe();
      }
      setEnabled(false);
      setOtherCount((count) => Math.max(0, count - 1));
    } catch (problem) {
      setError(problem?.message || "Couldn’t turn off push notifications.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 rounded-2xl border border-border/70 bg-card px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          {enabled ? (
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#3F5B4A]" strokeWidth={1.75} />
          ) : (
            <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
          )}
          <div>
            <p className="text-sm font-medium">Push notifications</p>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              Get daytime and enabled bedtime Triage reminders on this installation. Each device
              needs permission and its own opt-in.
            </p>
            {unsupported ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                Push isn’t supported here. On iPhone or iPad, install Triage to the Home Screen
                before enabling notifications.
              </p>
            ) : null}
            {otherCount > 1 ? (
              <p className="mt-2 text-[11px] text-muted-foreground">
                {otherCount} installations are registered for this Triage workspace.
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="mt-2 text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </div>
        </div>
        {!unsupported ? (
          <button
            type="button"
            onClick={enabled ? disable : enable}
            disabled={!registration || busy}
            className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-4 text-xs text-background transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {busy ? "Saving" : enabled ? "Turn off here" : "Enable on this device"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
