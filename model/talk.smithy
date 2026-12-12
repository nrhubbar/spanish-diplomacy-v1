$version: "2"

namespace sd.api

// Talk (group `talk`). The seat is named in the body but must be one the caller holds.

/// What a talk action answers: the seat's own talk as it now reads, the group an opening made or named, and the game's version.
@mixin
structure ChatReply {
    channel: String

    @required
    chat: ChatView

    @required
    version: Integer
}

@http(method: "POST", uri: "/ChatSay")
@tags(["talk"])
operation ChatSay {
    input := with [TurnRef] {
        @required
        channel: Text

        requestId: RequestId

        @required
        text: ChatText

        to: FactionId
    }

    output := with [ChatReply] {}
}

@length(max: 1000)
string ChatText

/// A question from the fixed list.
@http(method: "POST", uri: "/ChatAsk")
@tags(["talk"])
operation ChatAsk {
    input := with [TurnRef] {
        @required
        channel: Text

        @required
        intent: ChatIntent

        requestId: RequestId
        subject: FactionId
        to: FactionId
    }

    output := with [ChatReply] {}
}

/// The engine's chat intents (`chatIntents`).
enum ChatIntent {
    ATTACK = "attack"
    PACT = "pact"
    FEAR = "fear"
    WANT = "want"
    KEEP = "keep"
    WHY = "why"
    FRIEND = "friend"
    TAKE = "take"
    JOIN = "join"
}

@http(method: "POST", uri: "/ChatOpenGroup")
@tags(["talk"])
operation ChatOpenGroup {
    input := with [TurnRef] {
        @required
        members: GroupMembers
    }

    output := with [ChatReply] {}
}

/// Two to 24 factions (`submissionLimits.members`).
@length(min: 2, max: 24)
list GroupMembers {
    member: FactionId
}

/// Mutes a faction for the seat (`undo`, only `true`: unmutes).
@http(method: "POST", uri: "/ChatMute")
@tags(["talk"])
operation ChatMute {
    input := with [TurnRef] {
        @required
        target: FactionId

        /// Only `true` (checked by the server).
        undo: Boolean
    }

    output := with [ChatReply] {}
}

@http(method: "POST", uri: "/ChatReport")
@tags(["talk"])
operation ChatReport {
    input := with [TurnRef] {
        @required
        channel: Text

        @required
        id: Text

        @required
        reason: ReportReason
    }

    output := with [ChatReply] {}
}

/// The engine's report reasons (`reportReasons`).
enum ReportReason {
    ABUSE = "abuse"
    SPAM = "spam"
    THREAT = "threat"
    OTHER = "other"
}

/// The host clears a report by its handle.
@http(method: "POST", uri: "/ChatClearReport")
@tags(["talk"])
operation ChatClearReport {
    input := {
        @required
        gameId: GameId

        @required
        handle: ReportHandle
    }

    output := {
        @required
        reports: HostReports

        @required
        version: Integer
    }
}

@pattern("^[0-9a-f]{32}$")
string ReportHandle
