import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { PushNotifications } from "@capacitor/push-notifications";
import { LocalNotifications } from "@capacitor/local-notifications";

const NativeRingtone = registerPlugin("ClinicFlowRingtone");
const NativeBiometric = registerPlugin("ClinicFlowBiometric");
const SOUND_KEY = "clinicflow_sound_uri_v1";
const CHANNEL_KEY = "clinicflow_sound_channel_v1";
let selectedSound = "";
let selectedChannel = "clinicflow-notices";
const hash = value => Array.from(String(value || "default")).reduce((n,c)=>((n*31+c.charCodeAt(0))>>>0),7).toString(36);

async function prepareSoundChannel() {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return selectedChannel;
  try {
    const current = await NativeRingtone.current();
    selectedSound = current.soundUri || "";
    const saved = localStorage.getItem(CHANNEL_KEY);
    selectedChannel = saved || ("clinicflow-sound-" + hash(selectedSound || "default"));
    await NativeRingtone.createChannel({
      channelId: selectedChannel,
      name: "ClinicFlow notifications",
      soundUri: selectedSound
    });
  } catch (error) {
    console.warn("Could not configure custom notification sound:", error);
    selectedChannel = "clinicflow-notices";
  }
  return selectedChannel;
}

if (Capacitor.isNativePlatform()) {
  // Keep Android Back inside ClinicFlow; the web app decides the previous screen.
  App.addListener("backButton", () => {
    if (typeof window.__clinicflowBack === "function") window.__clinicflowBack();
  });
  const platform = Capacitor.getPlatform();
  window.__clinicflowBrowser = Browser;
  App.addListener("appUrlOpen", ({ url }) => {
    if (url && url.startsWith("com.shamsoft.clinicflow://login-callback")) {
      window.dispatchEvent(new CustomEvent("clinicflow:oauth-callback", { detail: { url } }));
      Browser.close().catch(() => {});
    }
  });
  App.getLaunchUrl().then(result => {
    const url = result?.url || "";
    if (url.startsWith("com.shamsoft.clinicflow://login-callback")) window.dispatchEvent(new CustomEvent("clinicflow:oauth-callback", { detail: { url } }));
  }).catch(() => {});
  window.__clinicflowBiometric = platform === "android" ? {
    async availability() { return await NativeBiometric.availability(); },
    async enabled() { return (await NativeBiometric.availability()).enabled === true; },
    async enable() {
      const status = await NativeBiometric.availability();
      if (!status.available) throw new Error(status.reason || "Biometric authentication is unavailable.");
      await NativeBiometric.authenticate();
      await NativeBiometric.setEnabled({ enabled: true });
      return true;
    },
    async authenticate() { return await NativeBiometric.authenticate(); },
    async saveRefreshToken(refreshToken) { return await NativeBiometric.saveRefreshToken({ refreshToken }); },
    async getRefreshToken() { return await NativeBiometric.getRefreshToken(); },
    async clearRefreshToken() { return await NativeBiometric.clearRefreshToken(); },
    async disable() { await NativeBiometric.setEnabled({ enabled: false }); return true; }
  } : null;
  window.__clinicflowPush = {
    async permissionState() { const p = await PushNotifications.checkPermissions(); return p.receive; },
    async pickSound() {
      if (platform !== "android") throw new Error("The native ringtone picker is available on Android.");
      const result = await NativeRingtone.pick();
      if (result.cancelled) return result;
      selectedSound = result.soundUri || "";
      selectedChannel = "clinicflow-sound-" + hash(selectedSound || "default");
      localStorage.setItem(SOUND_KEY, selectedSound);
      localStorage.setItem(CHANNEL_KEY, selectedChannel);
      await NativeRingtone.createChannel({ channelId: selectedChannel, name: "ClinicFlow notifications", soundUri: selectedSound });
      return { ...result, channelId: selectedChannel };
    },
    async soundSettings() {
      const result = await NativeRingtone.current();
      return { ...result, channelId: selectedChannel };
    },
    async enable() {
      const localPermission = await LocalNotifications.checkPermissions();
      if (localPermission.display !== "granted") await LocalNotifications.requestPermissions();
      let permission = await PushNotifications.checkPermissions();
      if (permission.receive !== "granted") permission = await PushNotifications.requestPermissions();
      if (permission.receive === "granted") {
        if (platform === "android") {
          await prepareSoundChannel();
          await PushNotifications.createChannel({ id: "clinicflow-critical", name: "Important clinic alerts", description: "Important operational alerts", importance: 5, sound: "default", vibration: true });
        }
        await PushNotifications.register();
        return true;
      }
      return false;
    },
    async disable() { await PushNotifications.unregister(); },
    async localNotify(title, body, url) {
      const p = await LocalNotifications.checkPermissions();
      if (p.display !== "granted") return;
      const channelId = await prepareSoundChannel();
      await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Date.now()%2147483647), title, body, schedule: { at: new Date(Date.now()+500) }, channelId, smallIcon: "ic_stat_clinicflow", largeIcon: "ic_launcher", extra: { url: url||"/" } }] });
    },
    async schedule(id,title,body,at,url) {
      const p = await LocalNotifications.checkPermissions();
      if (p.display !== "granted") return false;
      const channelId = await prepareSoundChannel();
      const nid = Math.abs(Array.from(String(id)).reduce((n,c)=>((n*31+c.charCodeAt(0))|0),7))%2147483647;
      await LocalNotifications.schedule({ notifications: [{ id: nid||1, title, body, schedule: { at: new Date(at) }, channelId, extra: { url: url||"/" } }] });
      return true;
    }
  };
  PushNotifications.addListener("registration", token => {
    window.__clinicflowPushToken = token.value;
    window.__clinicflowPushPlatform = platform;
    window.__clinicflowPushChannel = selectedChannel;
    window.dispatchEvent(new CustomEvent("clinicflow:push-token", { detail: { token: token.value, platform, channelId: selectedChannel } }));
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
  prepareSoundChannel();
}
