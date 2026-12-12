$version: "2"

namespace sd.api

use aws.protocols#restJson1

/// The game's HTTP API. Every action is `POST /{Action}` with a JSON body and the player's token in
/// `authorization` (the gateway checks it; the caller is always the token's, never a body field).
/// A refusal answers with its status and `{ code, refusal?, retryable?, saved? }` (errors.smithy).
/// Each operation's `@tags` holds its one group: `game`, `treaty`, `talk`, `advice`, `push` or `profile`.
@restJson1
@title("Spanish Diplomacy game API")
service SpanishDiplomacy {
    version: "2026-12-12"
    operations: [
        AbandonDraft
        AdviseTreaty
        AmendDraft
        ApproveSeat
        AssociateSeat
        ChatAsk
        ChatClearReport
        ChatMute
        ChatOpenGroup
        ChatReport
        ChatSay
        CreateDraft
        CreateGame
        CreateOrders
        CreatePushSubscription
        DeleteGame
        DeletePushSubscription
        DisassociateSeat
        EndAgreement
        GetGame
        GetProfile
        GetTurn
        ListGames
        ListTurns
        MarkDraft
        ReadySeat
        RequestSeat
        SetName
        SetWarCase
        StartGame
        StartSeat
        StopGame
        StopSeat
    ]
    errors: [
        Malformed
        Forbidden
        NotFound
        Conflict
        TooManyRequests
        InternalFailure
        Busy
        smithy.framework#ValidationException
    ]
}
