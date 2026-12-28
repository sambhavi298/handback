import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { api, messageOf, type Role, type Session } from "../api.ts";
import { useSession } from "../hooks.ts";
import { showToast, ToastArea } from "./Toast.tsx";
import { Bone, buttonClass } from "./ui.tsx";

const rank: Record<Role, number> = { member: 1, staff: 2, admin: 3 };

const icons = {
  browse: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500 21 21",
  post: "M12 5v14M5 12h14",
  mine: "M6 3h12v18l-6-5-6 5z",
  desk: "M4 6h16M4 12h16M4 18h10",
  admin: "M12 3l8 4v5c0 5-3.500 8-8 9-4.500-1-8-4-8-9V7z",
};

export function Layout() {
  const { user, isLoading } = useSession();
  const client = useQueryClient();
  const navigate = useNavigate();

  async function logOut() {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (error) {
      return showToast(messageOf(error));
    }
    // Forget everything this person could see before anyone else uses the device.
    client.clear();
    client.setQueryData<Session>(["session"], { user: null, savedIds: [] });
    navigate("/");
  }

  const links = [
    { to: "/", text: "Browse", icon: icons.browse, show: true },
    { to: "/post", text: "Post", icon: icons.post, show: true, phoneOnly: true },
    { to: "/activity", text: "My activity", icon: icons.mine, show: !!user },
    { to: "/desk", text: "Desk", icon: icons.desk, show: !!user && rank[user.role] >= 2 },
    { to: "/admin", text: "Admin", icon: icons.admin, show: user?.role === "admin" },
  ].filter((link) => link.show);

  return (
    <div className="flex min-h-dvh flex-col pb-20 md:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-ticket focus:p-3">Skip to content</a>
      <header className="bg-green text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link to="/" className="flex items-center gap-2 font-title text-xl font-bold">
            <img src="/icon.svg" alt="" width="32" height="32" />
            Handback
          </Link>
          <nav aria-label="Main" className="hidden gap-1 md:flex">
            {links.filter((link) => !link.phoneOnly).map((link) => (
              <NavLink key={link.to} to={link.to} end={link.to === "/"} className="flex min-h-11 items-center rounded-lg px-3 hover:bg-green-deep aria-[current=page]:bg-green-deep aria-[current=page]:font-bold">
                {link.text}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isLoading ? (
              <Bone className="h-11 w-24 bg-green-deep" />
            ) : user ? (
              <>
                <span className="hidden max-w-32 truncate text-mist lg:inline">{user.name}</span>
                <button type="button" onClick={logOut} className="min-h-11 rounded-lg px-3 hover:bg-green-deep">Log out</button>
              </>
            ) : (
              <Link to="/login" className="flex min-h-11 items-center rounded-lg px-3 hover:bg-green-deep">Log in</Link>
            )}
            <Link to="/post" className={`${buttonClass("ticket")} max-md:hidden!`}>Post a found item</Link>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8"><Outlet /></main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
        {links.map((link) => (
          <NavLink key={link.to} to={link.to} end={link.to === "/"} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs text-soft aria-[current=page]:font-bold aria-[current=page]:text-green">
            <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={link.icon} /></svg>
            {link.text}
          </NavLink>
        ))}
      </nav>
      <ToastArea />
      <ScrollRestoration />
    </div>
  );
}

// Only decides what to show. The server checks the role again on every request.
export function Needs({ role, children }: { role: Role; children: ReactNode }) {
  const { user, isLoading } = useSession();
  const location = useLocation();
  if (isLoading) return <Bone className="h-64" />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (rank[user.role] < rank[role]) return <p className="py-16 text-center text-lg">Your account cannot open this page.</p>;
  return children;
}
