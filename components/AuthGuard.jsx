"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { auth } from "@/lib/firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";

/** @type {import("react").Context<any>} */
const AuthContext = createContext({ user: null, profile: null });

export function useAuthUser() {
  return useContext(AuthContext);
}

export default function AuthGuard({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setHasMounted(true);

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (cancelled) return;

      if (!currentUser) {
        setUser(null);
        setProfile(null);
        window.location.replace("/login");
        return;
      }

      try {
        const token = await currentUser.getIdToken();
        const response = await fetch("/api/auth/me", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = await response.json().catch(() => ({}));
        if (cancelled) return;

        if (!response.ok) {
          await signOut(auth);
          if (cancelled) return;
          setUser(null);
          setProfile(null);
          window.location.replace("/login");
          return;
        }

        setProfile(data.user);
        setUser(currentUser);
        setCheckingAuth(false);
      } catch (error) {
        console.error("Error checking user access:", error);
        await signOut(auth).catch(() => {});
        if (cancelled) return;
        setUser(null);
        setProfile(null);
        window.location.replace("/login");
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  if (!hasMounted || checkingAuth) {
    return <div className="p-6">Loading...</div>;
  }

  if (!user) {
    return null;
  }

  return (
    <AuthContext.Provider value={{ user, profile }}>
      {children}
    </AuthContext.Provider>
  );
}
