$version: "2"

namespace sd.api

// A device's web push subscription (group `push`), not about any game.

/// A push service's address: long enough for every real one. The server checks the host.
@length(min: 1, max: 1000)
string PushEndpoint

@length(min: 1, max: 200)
@pattern("^[A-Za-z0-9_-]+$")
string PushKey

structure PushKeys {
    @required
    auth: PushKey

    @required
    p256dh: PushKey
}

@http(method: "POST", uri: "/CreatePushSubscription")
@tags(["push"])
operation CreatePushSubscription {
    input := {
        @required
        endpoint: PushEndpoint

        @required
        keys: PushKeys
    }

    output := {
        @required
        ok: Boolean
    }
}

@http(method: "POST", uri: "/DeletePushSubscription")
@tags(["push"])
@idempotent
operation DeletePushSubscription {
    input := {
        @required
        endpoint: PushEndpoint
    }

    output := {
        @required
        ok: Boolean
    }
}
