import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { ApiError } from "./api.ts";
import { Layout, Needs } from "./components/Layout.tsx";
import { Activity } from "./pages/Activity.tsx";
import { Admin } from "./pages/Admin.tsx";
import { Forgot, Login, Reset, Signup } from "./pages/Auth.tsx";
import { Browse } from "./pages/Browse.tsx";
import { Desk } from "./pages/Desk.tsx";
import { ItemPage } from "./pages/ItemPage.tsx";
import { PostItem } from "./pages/PostItem.tsx";
import "./styles.css";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // Try once more after a network or server problem, but not after a clear "no".
      retry: (count, error) => count < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Browse /> },
      { path: "/items/:id", element: <ItemPage /> },
      { path: "/login", element: <Login /> },
      { path: "/signup", element: <Signup /> },
      { path: "/forgot", element: <Forgot /> },
      { path: "/reset", element: <Reset /> },
      { path: "/post", element: <Needs role="member"><PostItem /></Needs> },
      { path: "/post/:id", element: <Needs role="member"><PostItem /></Needs> },
      { path: "/activity/:tab?", element: <Needs role="member"><Activity /></Needs> },
      { path: "/desk/:tab?", element: <Needs role="staff"><Desk /></Needs> },
      { path: "/admin/:tab?", element: <Needs role="admin"><Admin /></Needs> },
      { path: "*", element: <p className="py-16 text-center text-lg">There is no page at this address.</p> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
