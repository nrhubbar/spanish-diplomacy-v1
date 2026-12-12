$version: "2"

namespace sd.api

// Drafts and agreements (group `treaty`), and a computer's opinion of a draft (group `advice`).

/// What a treaty action answers: the caller's own view of its diplomacy, the draft it made or named, and the game's version.
@mixin
structure TreatyReply {
    diplomacy: EngineShape
    draftId: String

    @required
    version: Integer
}

@http(method: "POST", uri: "/CreateDraft")
@tags(["treaty"])
operation CreateDraft {
    input := with [TurnRef] {
        /// The engine's draft body.
        body: EngineShape

        requestId: RequestId
    }

    output := with [TreatyReply] {}
}

@http(method: "POST", uri: "/AmendDraft")
@tags(["treaty"])
operation AmendDraft {
    input := with [DraftRef] {
        body: EngineShape

        @required
        revision: Whole
    }

    output := with [TreatyReply] {}
}

@http(method: "POST", uri: "/MarkDraft")
@tags(["treaty"])
operation MarkDraft {
    input := with [DraftRef] {
        @required
        mark: DraftMark

        @required
        revision: Whole
    }

    output := with [TreatyReply] {}
}

enum DraftMark {
    SIGNED = "signed"
    REFUSED = "refused"
    ABANDONED = "abandoned"
}

@http(method: "POST", uri: "/AbandonDraft")
@tags(["treaty"])
operation AbandonDraft {
    input := with [DraftRef] {}
    output := with [TreatyReply] {}
}

/// Ends an agreement with notice or at once (`undo`, only `true`: takes a notice back).
@http(method: "POST", uri: "/EndAgreement")
@tags(["treaty"])
operation EndAgreement {
    input := with [TurnRef] {
        @required
        agreementId: Text

        @required
        how: EndHow

        /// Only `true` (checked by the server).
        undo: Boolean
    }

    output := with [TreatyReply] {}
}

enum EndHow {
    NOTICE = "notice"
    NOW = "now"
}

/// Begins, drops or takes back a request for a case for war against a faction (a game with the
/// consent rule): queued, and carried out at the turn's income step. `drop` and `undo` are only `true`
/// (checked by the server).
@http(method: "POST", uri: "/SetWarCase")
@tags(["treaty"])
operation SetWarCase {
    input := with [TurnRef] {
        /// The faction the case is against.
        @required
        against: FactionId

        /// Only `true`: give the case up.
        drop: Boolean

        /// Only `true`: take back this turn's queued request.
        undo: Boolean
    }

    output := with [TreatyReply] {}
}

/// What each computer party would say to a draft. Read-only.
@http(method: "POST", uri: "/AdviseTreaty")
@tags(["advice"])
operation AdviseTreaty {
    input := with [TurnRef] {
        body: EngineShape
    }

    output := {
        /// One per computer party: the AI's own advice shape.
        @required
        advice: EngineShapes

        @required
        version: Integer
    }
}
