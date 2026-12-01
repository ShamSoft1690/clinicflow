import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";

if (Capacitor.isNativePlatform()) {
  window.__clinicflowPush = {
    async enable() {
      let permission = await PushNotifications.checkPermissions();
      if (permission.receive !== "granted") {
        permission = await PushNotifications.requestPermissions();
      }
      if (permission.receive === "granted") {
        await PushNotifications.register();
        return true;
      }
      return false;
    },
    async disable() { await PushNotifications.unregister(); }
  };

  PushNotifications.addListener("registration", token => {
    window.__clinicflowPushToken = token.value;
    window.dispatchEvent(new CustomEvent("clinicflow:push-token", { detail: { token: token.value, platform: Capacitor.getPlatform() } }));
  });
  PushNotifications.addListener("registrationError", error => {
    window.dispatchEvent(new CustomEvent("clinicflow:push-error", { detail: error }));
  });
  PushNotifications.addListener("pushNotificationReceived", notification => {
    window.dispatchEvent(new CustomEvent("clinicflow:push-received", { detail: notification }));
  });
  PushNotifications.addListener("pushNotificationActionPerformed", action => {
    const data = action.notification && action.notification.data || {};
    const link = data.url || data.link;
    if (link && typeof link === "string") {
      window.dispatchEvent(new CustomEvent("clinicflow:push-open", { detail: { url: link } }));
    }
  });
}
