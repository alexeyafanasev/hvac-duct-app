"use client";

import { useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";

export default function LoginPage() {
  const [mode, setMode] = useState("checking"); // checking | setup | login
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function checkSetup() {
      try {
        const response = await fetch("/api/auth/bootstrap", {
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.error || "Could not check application setup.");
        }
        if (!cancelled) {
          setMode(data.needsSetup ? "setup" : "login");
        }
      } catch (err) {
        if (cancelled) return;
        setError(err.message);
        setMode("login");
      }
    }

    checkSetup();
    return () => {
      cancelled = true;
    };
  }, []);

  async function completeSignIn(emailValue, passwordValue) {
    const credential = await signInWithEmailAndPassword(
      auth,
      emailValue,
      passwordValue
    );

    try {
      const token = await credential.user.getIdToken();
      const response = await fetch("/api/auth/me", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.error ||
            `Access check failed (HTTP ${response.status}). Please restart the dev server and try again.`
        );
      }
    } catch (error) {
      await signOut(auth).catch(() => {});
      throw error;
    }

    window.location.href = "/";
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (isSubmitting) return;

    try {
      setError("");
      setIsSubmitting(true);
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !password) {
        throw new Error("Enter your email and password.");
      }
      await completeSignIn(normalizedEmail, password);
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSetup(event) {
    event.preventDefault();
    if (isSubmitting) return;

    try {
      setError("");
      const normalizedEmail = email.trim().toLowerCase();
      if (!normalizedEmail || !password) {
        throw new Error("Enter email and password.");
      }
      if (password.length < 6) {
        throw new Error("Password must be at least 6 characters.");
      }
      if (password !== confirmPassword) {
        throw new Error("Passwords do not match.");
      }

      setIsSubmitting(true);
      const response = await fetch("/api/auth/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: normalizedEmail,
          password,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || "Could not create administrator.");
      }

      await completeSignIn(normalizedEmail, password);
    } catch (err) {
      setError(getFriendlyError(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (mode === "checking") {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-gray-600">Checking authentication settings...</p>
      </main>
    );
  }

  const isSetup = mode === "setup";

  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-4">
        <div>
          <h1 className="text-2xl font-bold">
            {isSetup ? "Create Administrator" : "Login"}
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            {isSetup
              ? "No users exist yet. Create the first administrator account."
              : "Sign in with an account created by an administrator."}
          </p>
        </div>

        <form
          className="space-y-4"
          onSubmit={isSetup ? handleSetup : handleLogin}
        >
          {isSetup && (
            <input
              className="w-full border border-gray-300 p-2 rounded"
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="name"
            />
          )}

          <input
            className="w-full border border-gray-300 p-2 rounded"
            placeholder="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          <input
            className="w-full border border-gray-300 p-2 rounded"
            placeholder="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={isSetup ? "new-password" : "current-password"}
            required
          />

          {isSetup && (
            <input
              className="w-full border border-gray-300 p-2 rounded"
              placeholder="Confirm password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          )}

          {error && (
            <p className="text-red-500 text-sm whitespace-pre-line">{error}</p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full border border-gray-300 p-2 rounded disabled:opacity-50"
          >
            {isSubmitting
              ? isSetup
                ? "Creating..."
                : "Signing in..."
              : isSetup
              ? "Create Administrator"
              : "Log in"}
          </button>
        </form>
      </div>
    </main>
  );
}

function getFriendlyError(error) {
  const code = error?.code || "";
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found" ||
    code === "auth/invalid-email"
  ) {
    return "Invalid email or password.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Please try again later.";
  }
  if (code === "auth/user-disabled") {
    return "This account has been disabled.";
  }
  return error?.message || "Something went wrong.";
}
