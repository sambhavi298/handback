import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { api, ApiError } from "../api.ts";
import { showToast } from "../components/Toast.tsx";
import { Button, buttonClass, Field, FormError } from "../components/ui.tsx";
import { useSession } from "../hooks.ts";

type FieldSpec = { name: string; label: string; type: string; autoComplete: string; hint?: string; minLength?: number };

const name: FieldSpec = { name: "name", label: "Name", type: "text", autoComplete: "name" };
const email: FieldSpec = { name: "email", label: "Email", type: "email", autoComplete: "email" };
const password: FieldSpec = { name: "password", label: "Password", type: "password", autoComplete: "current-password" };
const newPassword: FieldSpec = { ...password, autoComplete: "new-password", minLength: 10, hint: "At least 10 characters." };

// All four pages are one short form, so they share this.
function AuthForm({ title, fields, button, send, children }: {
  title: string;
  fields: FieldSpec[];
  button: string;
  send: (values: Record<string, string>) => Promise<unknown>;
  children?: ReactNode;
}) {
  const form = useMutation({ mutationFn: send });
  const problems = form.error instanceof ApiError ? form.error.fields : {};
  return (
    <div className="mx-auto max-w-sm">
      <title>{`${title} | Handback`}</title>
      <h1 className="mb-6 text-3xl font-bold">{title}</h1>
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          form.mutate(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>);
        }}
      >
        {fields.map(({ label, hint, ...field }) => (
          <Field key={field.name} label={label} hint={hint} error={problems[field.name]}>
            {(props) => <input {...props} {...field} required />}
          </Field>
        ))}
        <FormError error={form.error} />
        <Button type="submit" disabled={form.isPending}>{form.isPending ? "One moment…" : button}</Button>
      </form>
      <div className="mt-6 grid gap-2">{children}</div>
    </div>
  );
}

const linkClass = "font-bold underline underline-offset-4";

// Only follow addresses inside this site. "//evil.com" also starts with a slash, so rule it out.
function useNext() {
  const next = useSearchParams()[0].get("next") ?? "/";
  return /^\/(?![/\\])/.test(next) ? next : "/";
}

function useEnter(path: string) {
  const client = useQueryClient();
  return async (values: Record<string, string>) => {
    await api(path, { method: "POST", body: values });
    await client.invalidateQueries({ queryKey: ["session"] });
  };
}

export function Login() {
  const { user } = useSession();
  const next = useNext();
  const enter = useEnter("/auth/login");
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthForm title="Log in" fields={[email, password]} button="Log in" send={enter}>
      <Link className={linkClass} to="/forgot">Forgot your password?</Link>
      <p>New here? <Link className={linkClass} to={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </AuthForm>
  );
}

export function Signup() {
  const { user } = useSession();
  const next = useNext();
  const enter = useEnter("/auth/signup");
  if (user) return <Navigate to={next} replace />;
  return (
    <AuthForm title="Create an account" fields={[name, email, newPassword]} button="Create account" send={enter}>
      <p>Already have one? <Link className={linkClass} to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
    </AuthForm>
  );
}

export function Forgot() {
  const [sent, setSent] = useState("");
  if (sent) return <p role="status" className="mx-auto max-w-sm py-16 text-center text-lg">{sent}</p>;
  return (
    <AuthForm
      title="Reset your password"
      fields={[email]}
      button="Email me a link"
      send={async (values) => setSent((await api<{ message: string }>("/auth/forgot", { method: "POST", body: values })).message)}
    />
  );
}

export function Reset() {
  const navigate = useNavigate();
  // The code sits after the # in the link. Browsers never send that part to any server.
  const [token] = useState(() => window.location.hash.slice(1));
  if (!token) {
    return (
      <div className="py-16 text-center">
        <p className="mb-6 text-lg">This reset link is not complete.</p>
        <Link to="/forgot" className={buttonClass()}>Get a new link</Link>
      </div>
    );
  }
  return (
    <AuthForm
      title="Choose a new password"
      fields={[{ ...newPassword, label: "New password" }]}
      button="Change password"
      send={async (values) => {
        const done = await api<{ message: string }>("/auth/reset", { method: "POST", body: { token, ...values } });
        showToast(done.message);
        navigate("/login");
      }}
    />
  );
}
