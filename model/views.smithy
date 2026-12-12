$version: "2"

namespace sd.api

// What the API answers with. Each view is the server's, built field by field (src/server/http/view.ts):
// a field not named here never reaches a client, which reads replies through these shapes only.

/// A game as the caller sees it.
structure Game {
    /// GetGame only, and only for a caller who holds one seat: that seat's talk.
    chat: ChatView

    /// GetGame only, for the host, and only while a report waits: every report of the game, for review.
    chatReports: HostReports

    /// When the turn being planned must end.
    deadline: Millis

    /// GetGame only, and only for a caller who holds one seat (not in a lobby): that seat's diplomacy.
    diplomacy: EngineShape

    @required
    gameId: String

    /// The caller is the host.
    @required
    host: Boolean

    /// The host's display name, when they have chosen one.
    hostName: String

    /// Shown to the host and to seat holders only.
    inviteCode: String

    /// Why a STOPPED game stopped: `host`, `idle`, `needs-version` or `too-large`.
    reason: String

    @required
    scenarioId: String

    @required
    seats: Seats

    @required
    status: GameStatus

    @required
    timerMinutes: Integer

    @required
    turnNumber: Integer

    @required
    version: Integer
}

list Games {
    member: Game
}

/// A game's place in its life. SETTING_UP: just made, its first turn not ready yet. STUCK: the server could not go on with it.
enum GameStatus {
    ENDED
    LOBBY
    PLAYING
    SETTING_UP
    STOPPED
    STUCK
}

/// One faction's seat.
structure Seat {
    @required
    factionId: String

    @required
    holder: SeatHolder

    /// The person holding it is the host.
    host: Boolean

    @required
    mine: Boolean

    /// The display name of the person holding it, when they have chosen one.
    name: String

    /// A person holds it and has not ended their turn.
    @required
    planning: Boolean

    /// Lobby: the person holding it pressed Ready.
    ready: Boolean

    /// Mine: the server would take my End Turn back now.
    reopenable: Boolean

    /// Someone asked the host for this computer seat.
    requested: Boolean
}

list Seats {
    member: Seat
}

enum SeatHolder {
    COMPUTER
    OPEN
    PERSON
}

/// One seat's own talk: its channels (with their messages), its mutes and its reports, as the engine shapes them.
structure ChatView {
    @required
    channels: EngineShapes

    @required
    mutes: EngineShapes

    @required
    reports: EngineShapes
}

/// A report as the host reads it: an opaque handle and its turn always; the rest only for a channel the host's own seat can read.
structure HostReport {
    by: String
    channel: String

    @required
    handle: String

    id: String
    reason: String

    @required
    turn: Integer
}

list HostReports {
    member: HostReport
}

/// A turn as the caller may see it: the one being planned (board, own orders, clock, report) or one already resolved (outcomes).
structure Turn {
    board: EngineShape
    clock: SeatClock
    orders: TurnOrders
    outcomes: EngineShapes
    planning: Boolean
    ready: Strings
    report: EngineShape

    @required
    turnNumber: Integer
}

list Turns {
    member: Turn
}

/// A seat's chess clock.
structure SeatClock {
    @required
    budgetMs: Millis

    /// Absent before it starts and while paused.
    runningSince: Millis

    @required
    spentMs: Millis
}

/// The caller's own orders of the turn being planned.
structure TurnOrders {
    @required
    orders: EngineShapes

    @required
    revision: Integer
}

/// A seat's saved orders, as the server holds them.
structure SavedOrders {
    @required
    ended: Boolean

    @required
    orders: EngineShapes

    @required
    revision: Integer
}
