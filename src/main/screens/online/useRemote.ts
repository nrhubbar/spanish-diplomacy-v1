import { useEffect, useState } from "react";
import type { Remote } from "../../remote";
import { useOnline } from "./OnlineContext";

/** What loading the online client has come to: not yet, nothing to load, or the client. */
export type RemoteState =
  { readonly status: "loading" } | { readonly status: "none" } | { readonly remote: Remote; readonly status: "ready" };

/** Loads the online client once the component shows. A build with none says so ("none"), and the screen offers nothing online. */
export function useRemote(): RemoteState {
  const { load } = useOnline();
  const [state, setState] = useState<RemoteState>({ status: "loading" });
  useEffect(() => {
    let current = true;
    load().then(
      (remote) => {
        if (current) setState(remote === undefined ? { status: "none" } : { remote, status: "ready" });
      },
      () => {
        if (current) setState({ status: "none" });
      }
    );
    return () => {
      current = false;
    };
  }, [load]);
  return state;
}
