import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Geolocation } from "@capacitor/geolocation";
import { PushNotifications } from "@capacitor/push-notifications";
import { StatusBar, Style } from "@capacitor/status-bar";

// Keep the existing Rider web UI inside a native-feeling Android shell.
window.Capacitor = Capacitor;
window.NKApp = App;
window.NKGeolocation = Geolocation;
window.NKPushNotifications = PushNotifications;
window.NKStatusBar = StatusBar;

if (Capacitor.isNativePlatform()) {
  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  StatusBar.setBackgroundColor({ color: "#071b2b" }).catch(() => {});
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
}

window.dispatchEvent(new Event("nk-geolocation-ready"));
