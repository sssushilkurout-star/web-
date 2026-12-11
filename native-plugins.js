import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

// Expose the native Capacitor bridge and GPS plugin to the existing Rider web UI.
window.Capacitor = Capacitor;
window.NKGeolocation = Geolocation;
window.dispatchEvent(new Event("nk-geolocation-ready"));
