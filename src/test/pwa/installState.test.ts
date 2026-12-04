import { describe, expect, it } from "vitest";
import { installState, iosDevice, isIos, type InstallFacts } from "../../main/pwa/installState";

const none: InstallFacts = { ios: false, justInstalled: false, promptCaptured: false, standalone: false };

describe("install state", () => {
  it("is unavailable where nothing can install", () => {
    expect(installState(none)).toBe("unavailable");
  });
  it("is promptable once the browser's prompt is captured", () => {
    expect(installState({ ...none, promptCaptured: true })).toBe("promptable");
  });
  it("gives iPhone and iPad the instructions", () => {
    expect(installState({ ...none, ios: true })).toBe("ios-instructions");
  });
  it("is installed when running standalone or just installed, whatever else holds", () => {
    expect(installState({ ...none, ios: true, standalone: true })).toBe("installed");
    expect(installState({ ...none, justInstalled: true, promptCaptured: true })).toBe("installed");
  });
  it("tells iOS from other platforms, iPadOS included", () => {
    expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", "iPhone", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh)", "MacIntel", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh)", "MacIntel", 0)).toBe(false);
    expect(isIos("Mozilla/5.0 (Linux; Android 14)", "Linux armv8l", 5)).toBe(false);
  });
  it("names the device for the steps", () => {
    expect(iosDevice("Mozilla/5.0 (iPad)", "iPad")).toBe("ipad");
    expect(iosDevice("Mozilla/5.0 (Macintosh)", "MacIntel")).toBe("ipad");
    expect(iosDevice("Mozilla/5.0 (iPhone)", "iPhone")).toBe("iphone");
  });
});
