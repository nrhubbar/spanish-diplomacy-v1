/**
 * Loads every screen the app loads lazily, for tests that render the whole app. Their first load
 * transforms a large module graph, and a find (which waits about a second) must wait on the app,
 * not on how busy the machine is. Call it from `beforeAll`.
 */
export async function preloadLazyScreens(): Promise<void> {
  await Promise.all([
    import("../../main/screens/mapScreens"),
    import("../../main/screens/CreditsScreen"),
    import("../../main/screens/shell/MapCredits"),
    import("../../main/screens/online/OnlineLinks"),
    import("../../main/screens/online/OnlineRoutes"),
    import("../../main/screens/online/OnlineLayer"),
    import("../../main/screens/diplomacy/BreachDialog"),
    import("../../main/screens/diplomacy/chat/ChatPlace"),
    import("../../main/screens/shell/world/ManifestSlot"),
    import("../../main/screens/shell/world/DiplomacySlot"),
    import("../../main/tutorial/Tutorial")
  ]);
}
