// 우마노트 서비스 워커. 공지 푸시 알림만 다룬다(페이지 캐시는 하지 않는다)
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "우마노트", {
      body: data.body || "새 공지가 올라왔습니다.",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag,
      data: { url: data.url || "/notices" },
    }),
  );
});

function safeUrl(raw) {
  if (typeof raw !== "string" || !raw) return "/notices";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:") return parsed.href;
  } catch {}
  return "/notices";
}

// 알림을 누르면 그 공지 글을 연다
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = safeUrl(event.notification.data?.url);
  event.waitUntil(self.clients.openWindow(url));
});
