import type { JSX } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { paths } from "../../state/routing";
import { Gate } from "./Gate";
import { GamesList } from "./GamesList";
import { JoinGame } from "./JoinGame";
import { Lobby } from "./Lobby";
import { ChangeName } from "./NameScreen";
import { NewGame } from "./NewGame";

function JoinRoute(): JSX.Element {
  const { code } = useParams();
  return <Gate joinCode={code}>{(remote) => <JoinGame remote={remote} />}</Gate>;
}

function LobbyRoute(): JSX.Element {
  const { gameId } = useParams();
  return <Gate gameId={gameId}>{(remote) => <Lobby remote={remote} />}</Gate>;
}

function NameRoute(): JSX.Element {
  const navigate = useNavigate();
  return (
    <Gate skipName>
      {(remote) => (
        <ChangeName
          onDone={() => {
            void navigate(paths.settings);
          }}
          remote={remote}
        />
      )}
    </Gate>
  );
}

/** The online screens, one chunk: sign in, your games, a new game, join with a code, the lobby. */
export function OnlineRoutes(): JSX.Element {
  return (
    <Routes>
      <Route element={<Gate>{(remote, name) => <GamesList name={name} remote={remote} />}</Gate>} index />
      <Route element={<NameRoute />} path="name" />
      <Route element={<Gate>{(remote) => <NewGame remote={remote} />}</Gate>} path="new" />
      <Route element={<JoinRoute />} path="join/:code?" />
      <Route element={<LobbyRoute />} path="game/:gameId" />
      <Route element={<Navigate replace to={paths.online} />} path="*" />
    </Routes>
  );
}

export default OnlineRoutes;
