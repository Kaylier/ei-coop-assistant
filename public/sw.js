/*
 * Service worker of the boost timer (see src/scripts/boost-timer.ts).
 */

// Tapping a notification brings the site forward (or opens it if it was closed)
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) =>
            windows[0] ? windows[0].focus() : self.clients.openWindow('/boosting-set'))
    );
});
