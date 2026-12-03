import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { LocalNotifications } from "@capacitor/local-notifications";

if (Capacitor.isNativePlatform()) {
  const platform = Capacitor.getPlatform();
  window.__clinicflowPush = {
    async permissionState() { const p = await PushNotifications.checkPermissions(); return p.receive; },
    async enable() {
      const localPermission = await LocalNotifications.checkPermissions();
      if (localPermission.display !== "granted") await LocalNotifications.requestPermissions();
      let permission = await PushNotifications.checkPermissions();
      if (permission.receive !== "granted") permission = await PushNotifications.requestPermissions();
      if (permission.receive === "granted") {
        if (platform === "android") { await PushNotifications.createChannel({ id: "clinicflow-notices", name: "ClinicFlow reminders", description: "Appointments, follow-ups and important clinic updates", importance: 5, sound: "default", vibration: true }); await PushNotifications.createChannel({ id: "clinicflow-critical", name: "Important clinic alerts", description: "Important operational alerts", importance: 5, sound: "default", vibration: true }); }
        await PushNotifications.register();
        return true;
      }
      return false;
    },
    async disable() { await PushNotifications.unregister(); },
    async localNotify(title, body, url) {
      const p = await LocalNotifications.checkPermissions();
      if (p.display !== "granted") return;
      await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Date.now()%2147483647), title, body, schedule: { at: new Date(Date.now()+500) }, channelId: "clinicflow-notices", smallIcon: "ic_stat_clinicflow", largeIcon: "ic_launcher", extra: { url: url||"/" } }] });
    },
    async schedule(id,title,body,at,url) {
      const p = await LocalNotifications.checkPermissions();
      if (p.display !== "granted") return false;
      const nid = Math.abs(Array.from(String(id)).reduce((n,c)=>((n*31+c.charCodeAt(0))|0),7))%2147483647;
      await LocalNotifications.schedule({ notifications: [{ id: nid||1, title, body, schedule: { at: new Date(at) }, channelId: "clinicflow-notices", extra: { url: url||"/" } }] });
      return true;
    }
  };
  PushNotifications.addListener("registration", token => {
    window.__clinicflowPushToken = token.value;
    window.__clinicflowPushPlatform = platform;
    window.dispatchEvent(new CustomEvent("clinicflow:push-token", { detail: { token: token.value, platform } }));
  });
  PushNotifications.addListener("registrationError", error => window.dispatchEvent(new CustomEvent("clinicflow:push-error", { detail: error })));
  PushNotifications.addListener("pushNotificationReceived", notification => window.dispatchEvent(new CustomEvent("clinicflow:push-received", { detail: notification })));
  PushNotifications.addListener("pushNotificationActionPerformed", action => {
    const data = action.notification && action.notification.data || {};
    if (data.url || data.link) window.dispatchEvent(new CustomEvent("clinicflow:push-open", { detail: { url: data.url || data.link } }));
  });
  LocalNotifications.addListener("localNotificationActionPerformed", action => {
    const data = action.notification && action.notification.extra || {};
    if (data.url) window.dispatchEvent(new CustomEvent("clinicflow:push-open", { detail: { url: data.url } }));
  });
}
