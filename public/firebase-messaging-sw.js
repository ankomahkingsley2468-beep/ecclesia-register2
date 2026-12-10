/* Background Firebase Cloud Messaging & Web Push Service Worker for Ecclesia Register */
const SW_META_CACHE = 'ecclesia-sw-meta-v1';
const ACTIVE_CHURCH_URL = '/__sw_active_church__';
let memoryActiveChurchId = '';

async function persistActiveChurchId(churchId) {
  memoryActiveChurchId = churchId || '';
  try {
    const cache = await caches.open(SW_META_CACHE);
    await cache.put(ACTIVE_CHURCH_URL, new Response(memoryActiveChurchId));
  } catch {
    // Ignore cache storage unavailability
  }
}

async function readActiveChurchId() {
  if (memoryActiveChurchId) return memoryActiveChurchId;
  try {
    const cache = await caches.open(SW_META_CACHE);
    const res = await cache.match(ACTIVE_CHURCH_URL);
    if (res) {
      memoryActiveChurchId = (await res.text()).trim();
    }
  } catch {
    // Ignore
  }
  return memoryActiveChurchId;
}

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SET_ACTIVE_CHURCH') {
    event.waitUntil(persistActiveChurchId(event.data.churchId || ''));
  }
});

self.addEventListener('push', function (event) {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'Church Announcement', body: event.data.text() } };
  }

  const data = payload.data || {};
  const payloadChurchId = data.churchId || '';
  const announcementId = data.announcementId || '';
  const priority = data.priority || 'normal';

  event.waitUntil(
    (async function () {
      const activeChurchId = await readActiveChurchId();
      // Strict multi-church isolation: ignore push notifications from any other church
      if (activeChurchId && payloadChurchId && activeChurchId !== payloadChurchId) {
        return;
      }

      const notif = payload.notification || {};
      const title = notif.title || (data.churchName ? data.churchName + ': ' + (data.title || 'Announcement') : 'Ecclesia Register');
      const body = notif.body || data.body || 'A new church announcement is available.';
      const tag = announcementId ? 'ecclesia_ann_' + announcementId : 'ecclesia_notice';

      await self.registration.showNotification(title, {
        body: body,
        tag: tag,
        requireInteraction: priority === 'emergency',
        data: data,
      });

      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientsList) {
        client.postMessage({
          type: 'FCM_BACKGROUND_ANNOUNCEMENT',
          data: data,
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const annId = data.announcementId ? '&announcementId=' + encodeURIComponent(data.announcementId) : '';
  const targetUrl = new URL('?section=announcements' + annId, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (const client of clientList) {
        client.postMessage({
          type: 'OPEN_ANNOUNCEMENT',
          data: data,
        });
        if ('focus' in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

