import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { platformApi } from "./api";
import { ApiError } from "../core/api";
import type { Me } from "./types";
import { LoginPage } from "./LoginPage";
import { dropAllDrafts } from "../core/drafts";
import { forgetUndo } from "../core/undo";
import { SessionProvider } from "../core/session";
import { isReadOnlyHere, lockEditing } from "./permissions";
import { SCREEN, useMaxWidth } from "../core/screen";
import { Boot } from "../core/ui";

const MeContext = createContext<Me | null>(null);

/**
 * The signed-in person. Only usable inside <AuthGate>, which shows the sign-in page otherwise. On a phone, when an admin turned
 * editing off, it is the person without the right to change anything: every page shows the site read-only (docs/impostazioni.md).
 */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe() outside of <AuthGate>");
  const locked = isReadOnlyHere(me, useMaxWidth(SCREEN.phone));
  return useMemo(() => (locked ? lockEditing(me) : me), [me, locked]);
}

/** Forgets the signed-in person: the gate then shows the sign-in page. */
export const forgetUser = (queryClient: QueryClient) => {
  dropAllDrafts(); // what was written and not saved does not stay in this browser after the logout
  forgetUndo(); // nor what Ctrl+Z could undo
  queryClient.setQueryData(["me"], null);
};

/**
 * Wraps the whole app. It asks the server who is signed in; nobody means the sign-in page, so
 * a session that expires (or is revoked) in the middle of work ends up there too.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const me = useQuery({ queryKey: ["me"], queryFn: platformApi.me });
  if (me.isPending) return <Boot />;
  // an answer of the server (a deactivated account) is worded by the server; no answer is "cannot be reached"
  if (me.error instanceof ApiError) return <p className="empty">{me.error.message}. Ask an admin if this is a mistake.</p>;
  if (me.isError) return <p className="empty">The server cannot be reached. Try again in a moment.</p>;
  if (me.data === null) return <LoginPage />;
  return (
    <MeContext value={me.data}>
      <CoreSession userId={me.data.id}>{children}</CoreSession>
    </MeContext>
  );
}

/** Tells the core who is signed in (the drafts are theirs) and how an expired session ends (`core/session.ts`). */
function CoreSession({ userId, children }: { userId: number; children: ReactNode }) {
  const queryClient = useQueryClient();
  const session = useMemo(() => ({ userId, expired: () => forgetUser(queryClient) }), [userId, queryClient]);
  return <SessionProvider value={session}>{children}</SessionProvider>;
}
