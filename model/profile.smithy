$version: "2"

namespace sd.api

// The caller's own profile (group `profile`), outside the per-game actions.

/// The caller's display name, if they have set one.
@http(method: "POST", uri: "/GetProfile")
@tags(["profile"])
operation GetProfile {
    input := {}

    output := {
        name: String
    }
}

/// Sets the caller's display name. The rules of a name (3 to 20 letters, digits, spaces or hyphens,
/// unique ignoring case, not blocked) are the server's, so a name that breaks them is refused with
/// `name-invalid`, `name-blocked` or `name-taken`, not as malformed.
@http(method: "POST", uri: "/SetName")
@tags(["profile"])
operation SetName {
    input := {
        @required
        @length(max: 100)
        name: String
    }

    output := {
        @required
        name: String
    }
}
