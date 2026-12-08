/* Optional Firebase Cloud Messaging / Web Push service worker for background church alerts */
self.addEventListener('push', function (event) {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Church Announcement', body: event.data.text() } };
  }
  const title = (payload.notification && payload.notification.title) || 'Ecclesia Register';
  const options = {
    body: (payload.notification && payload.notification.body) || 'A new church announcement is available.',
    data: payload.data || {},
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/'));
});
