import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { PushNotifications } from "@capacitor/push-notifications";

// Expose the native Capacitor bridge and GPS plugin to the existing Rider web UI.
window.Capacitor = Capacitor;
window.NKGeolocation = Geolocation;
window.NKPushNotifications = PushNotifications;
window.dispatchEvent(new Event("nk-geolocation-ready"));
