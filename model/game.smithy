$version: "2"

namespace sd.api

// The games, seats and turns (group `game`).

/// The answer of most seat and game actions: the game as the caller now sees it.
@mixin
structure GameReply {
    @required
    game: Game
}

/// Makes a game. It answers at once with the game SETTING_UP and its id; the server sets it up in the
/// background, and the client waits for the push or polls GetGame.
@http(method: "POST", uri: "/CreateGame")
@tags(["game"])
operation CreateGame {
    input := {
        /// The seat the host takes, if any.
        factionId: FactionId

        @required
        scenarioId: Text

        /// One of the offered turn timers (0, 10, 30, 1440 or 4320 minutes), checked by the server.
        @required
        timerMinutes: Integer
    }

    output := with [GameReply] {
        @required
        gameId: String

        @required
        status: GameStatus
    }
}

/// A game by its id, or by an invite code (the way a stranger finds it). With `knownVersion` equal to
/// the game's, the answer is only `{ unchanged, version }`. One of `gameId` and `inviteCode` is needed.
@http(method: "POST", uri: "/GetGame")
@tags(["game"])
operation GetGame {
    input := {
        /// For a caller with several seats: the one whose talk and diplomacy to show.
        factionId: FactionId

        gameId: GameId
        inviteCode: InviteCode
        knownVersion: Whole
    }

    output := {
        game: Game
        unchanged: Boolean
        version: Integer
    }
}

/// The caller's games, a page at a time.
@http(method: "POST", uri: "/ListGames")
@tags(["game"])
operation ListGames {
    input := {
        nextToken: PageToken
    }

    output := {
        @required
        games: Games

        nextToken: String
    }
}

/// The host starts a lobby (set up in the background, like a new game) or resumes a paused game.
@http(method: "POST", uri: "/StartGame")
@tags(["game"])
operation StartGame {
    input := {
        @required
        gameId: GameId
    }

    output := with [GameReply] {}
}

/// The host pauses the game.
@http(method: "POST", uri: "/StopGame")
@tags(["game"])
operation StopGame {
    input := {
        @required
        gameId: GameId
    }

    output := with [GameReply] {}
}

/// The host deletes the game.
@http(method: "POST", uri: "/DeleteGame")
@tags(["game"])
operation DeleteGame {
    input := {
        @required
        gameId: GameId
    }

    output := {
        @required
        gameId: String
    }
}

/// Takes a seat: an open one in a lobby, or (`move`) moves the caller from their seat to another.
@http(method: "POST", uri: "/AssociateSeat")
@tags(["game"])
operation AssociateSeat {
    input := with [SeatRef] {
        inviteCode: InviteCode

        /// Only `true` (checked by the server).
        move: Boolean
    }

    output := with [GameReply] {}
}

/// Leaves a seat.
@http(method: "POST", uri: "/DisassociateSeat")
@tags(["game"])
operation DisassociateSeat {
    input := with [SeatRef] {}
    output := with [GameReply] {}
}

/// Lobby: the caller is ready (or not).
@http(method: "POST", uri: "/ReadySeat")
@tags(["game"])
operation ReadySeat {
    input := {
        @required
        gameId: GameId

        @required
        ready: Boolean
    }

    output := with [GameReply] {}
}

/// Opens the caller's seat for the turn, or (`reopen`) takes an End Turn back.
@http(method: "POST", uri: "/StartSeat")
@tags(["game"])
operation StartSeat {
    input := with [TurnRef] {
        reopen: Boolean
        revision: Whole
    }

    output := with [GameReply] {}
}

/// Ends the caller's turn with the orders saved at `revision`.
@http(method: "POST", uri: "/StopSeat")
@tags(["game"])
operation StopSeat {
    input := with [TurnRef] {
        @required
        revision: Whole
    }

    output := with [GameReply] {}
}

/// Saves the seat's orders of the turn. A `stale-revision` refusal carries the orders the server holds (`saved`).
@http(method: "POST", uri: "/CreateOrders")
@tags(["game"])
operation CreateOrders {
    input := with [TurnRef] {
        @required
        orders: Orders

        @required
        revision: Whole
    }

    output := {
        @required
        orders: SavedOrders
    }
}

/// At most 600 orders, each the engine's own shape.
@length(max: 600)
list Orders {
    member: EngineShape
}

/// A turn: the one being planned, or one already played.
@http(method: "POST", uri: "/GetTurn")
@tags(["game"])
operation GetTurn {
    input := {
        @required
        gameId: GameId

        factionId: FactionId
        inviteCode: InviteCode

        @required
        turnNumber: Whole
    }

    output := {
        @required
        turn: Turn
    }
}

/// The turns already played, ten at a time.
@http(method: "POST", uri: "/ListTurns")
@tags(["game"])
operation ListTurns {
    input := {
        @required
        gameId: GameId

        factionId: FactionId
        nextToken: PageToken
    }

    output := {
        nextToken: String

        @required
        turns: Turns
    }
}

/// Asks the host for a computer's seat.
@http(method: "POST", uri: "/RequestSeat")
@tags(["game"])
operation RequestSeat {
    input := with [SeatRef] {
        inviteCode: InviteCode
    }

    output := with [GameReply] {}
}

/// The host grants (or, with `approve: false`, turns down) a request for a seat.
@http(method: "POST", uri: "/ApproveSeat")
@tags(["game"])
operation ApproveSeat {
    input := with [SeatRef] {
        approve: Boolean
    }

    output := with [GameReply] {}
}
