self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    message = { body: event.data?.text() || "" };
  }

  event.waitUntil(
    self.registration.showNotification(message.title || "Triage", {
      body: message.body || "Your inbox is ready for a check-in.",
      icon: "/triage-icon.svg",
      badge: "/triage-icon.svg",
      tag: message.tag || "triage-reminder",
      data: { url: message.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const requested = new URL(event.notification.data?.url || "/", self.location.origin);
      const target = requested.origin === self.location.origin ? requested.href : self.location.origin;
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          await client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })()
  );
});
