$version: "2"

namespace sd.api

// Refusals. One error per HTTP status; its `code` says which refusal, and the enum of each error is the
// code table the server answers by (`npm run api:gen` derives `refusalStatuses` from it). The body is
// the members below and nothing else: no `message`.

/// What a refusal may carry besides its code.
@mixin
structure RefusalDetail {
    /// The engine's own reason, for `bad-orders`, `bad-treaty` (and `draft-changed`, `party-committed`) and `bad-chat`.
    refusal: EngineShape

    /// Set when the same call may be tried again (`busy`).
    retryable: Boolean

    /// With `stale-revision`, to the seat's own holder: the orders the server holds.
    saved: SavedOrders
}

/// The body does not fit its action, or names a scenario or page this server does not have.
@error("client")
@httpError(400)
structure Malformed with [RefusalDetail] {
    @required
    code: MalformedCode
}

enum MalformedCode {
    MALFORMED = "malformed"
}

/// The caller may not do this: not the host, or not a seat the caller holds.
@error("client")
@httpError(403)
structure Forbidden with [RefusalDetail] {
    @required
    code: ForbiddenCode
}

enum ForbiddenCode {
    NOT_HOST = "not-host"
    NOT_YOUR_SEAT = "not-your-seat"
}

/// No such game for this caller, or no such action.
@error("client")
@httpError(404)
structure NotFound with [RefusalDetail] {
    @required
    code: NotFoundCode
}

enum NotFoundCode {
    UNKNOWN_ACTION = "unknown-action"
    UNKNOWN_GAME = "unknown-game"
}

/// The game is not in a state that allows this, or the rules refused it.
@error("client")
@httpError(409)
structure Conflict with [RefusalDetail] {
    @required
    code: ConflictCode
}

enum ConflictCode {
    // The lobby
    NOT_LOBBY = "not-lobby"
    NOT_READY = "not-ready"
    IN_LOBBY = "in-lobby"
    NOT_STARTED = "not-started"
    UNKNOWN_SEAT = "unknown-seat"
    SEAT_TAKEN = "seat-taken"
    REQUEST_PENDING = "request-pending"
    NO_REQUEST = "no-request"
    // Playing
    GAME_STOPPED = "game-stopped"
    GAME_ENDED = "game-ended"
    WRONG_TURN = "wrong-turn"
    WRONG_REVISION = "wrong-revision"
    STALE_REVISION = "stale-revision"
    BAD_ORDERS = "bad-orders"
    TURN_ENDED = "turn-ended"
    TOO_MANY_CHANGES = "too-many-changes"
    DEADLINE_PASSED = "deadline-passed"
    CANNOT_PAUSE = "cannot-pause"
    // Treaties and talk
    BAD_TREATY = "bad-treaty"
    DRAFT_CHANGED = "draft-changed"
    PARTY_COMMITTED = "party-committed"
    BAD_CHAT = "bad-chat"
    // Push subscriptions
    ENDPOINT_NOT_ALLOWED = "endpoint-not-allowed"
    TOO_MANY_SUBSCRIPTIONS = "too-many-subscriptions"
    UNAVAILABLE = "unavailable"
    // The game's background work
    SETTING_UP = "setting-up"
    GAME_STUCK = "game-stuck"
    VERSION_MISMATCH = "version-mismatch"
    // Display names
    NAME_INVALID = "name-invalid"
    NAME_BLOCKED = "name-blocked"
    NAME_TAKEN = "name-taken"
}

/// A per-seat cap on accepted commands this turn.
@error("client")
@httpError(429)
structure TooManyRequests with [RefusalDetail] {
    @required
    code: TooManyRequestsCode
}

enum TooManyRequestsCode {
    CHAT_LIMIT = "chat-limit"
    DRAFT_LIMIT = "draft-limit"
}

/// The server failed; what happened is in its log, never here.
@error("server")
@httpError(500)
structure InternalFailure with [RefusalDetail] {
    @required
    code: InternalFailureCode
}

enum InternalFailureCode {
    INTERNAL = "internal"
}

/// Saves kept losing races: try again (`retryable` is set).
@error("server")
@httpError(503)
@retryable
structure Busy with [RefusalDetail] {
    @required
    code: BusyCode
}

enum BusyCode {
    BUSY = "busy"
}
