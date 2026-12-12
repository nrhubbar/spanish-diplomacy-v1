$version: "2"

namespace sd.api

/// A faction's id, as the scenario names it.
@length(min: 1, max: 120)
string FactionId

/// A game's id (`g-` and hex).
@length(min: 1, max: 120)
string GameId

/// Any other plain id or name in a request: a channel, a draft, an agreement, a message, a scenario.
@length(min: 1, max: 120)
string Text

/// A count or number in a request: a turn, a revision, a version.
@range(min: 0, max: 1000000)
integer Whole

/// The code a stranger joins a game with.
@length(min: 1, max: 32)
string InviteCode

/// Where the next page of a list starts, as the last page said.
@length(min: 1, max: 400)
string PageToken

/// A retry carries the id its first try had, so the server does the thing once.
@pattern("^[A-Za-z0-9_-]{1,64}$")
string RequestId

/// Epoch milliseconds, or a span of milliseconds.
long Millis

/// One of the engine's own shapes (an order, a treaty body, a board, a report), judged by the engine.
document EngineShape

list EngineShapes {
    member: EngineShape
}

list FactionIds {
    member: FactionId
}

list Strings {
    member: String
}

/// The seat that acts: a game and one of its factions.
@mixin
structure SeatRef {
    @required
    factionId: FactionId

    @required
    gameId: GameId
}

/// What every treaty and talk action names: the game, the seat acting and the turn.
@mixin
structure TurnRef with [SeatRef] {
    @required
    turnNumber: Whole
}

/// A draft treaty of the turn.
@mixin
structure DraftRef with [TurnRef] {
    @required
    draftId: Text
}
