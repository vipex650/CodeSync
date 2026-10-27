import { useEffect, useState } from "react";

export function useAuth({ onSessionRestored } = {}) {
  const [authUser, setAuthUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const restoreSession = async () => {
      const token = localStorage.getItem("codesync-token");

      // No real login token exists
      if (!token) {
        setAuthLoading(false);
        return;
      }

      try {
        const response = await fetch("http://localhost:5000/api/auth/me", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          localStorage.removeItem("codesync-token");
          localStorage.removeItem("codesync-user");
          setAuthUser(null);
          setAuthLoading(false);
          return;
        }

        const data = await response.json();

        setAuthUser(data.user);
        onSessionRestored?.();
        localStorage.setItem("codesync-user", JSON.stringify(data.user));
      } catch (error) {
        console.error("Session restore error:", error);
      } finally {
        setAuthLoading(false);
      }
    };

    restoreSession();
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("codesync-token");
    localStorage.removeItem("codesync-user");
    localStorage.removeItem("codesync-demo-session");
    setAuthUser(null);
  };

  return { authUser, setAuthUser, authLoading, handleLogout };
}
