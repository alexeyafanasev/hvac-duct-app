"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AuthGuard, { useAuthUser } from "@/components/AuthGuard";

export default function AdminUsersPage() {
  return (
    <AuthGuard>
      <AdminUsersContent />
    </AuthGuard>
  );
}

function AdminUsersContent() {
  const { user, profile } = useAuthUser();
  const [users, setUsers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("user");
  const [isCreating, setIsCreating] = useState(false);

  const isAdmin = profile?.role === "admin";

  const getToken = useCallback(async () => {
    if (!user) throw new Error("Not authenticated.");
    return user.getIdToken();
  }, [user]);

  const apiRequest = useCallback(
    async (path, options = {}) => {
      const token = await getToken();
      const response = await fetch(path, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...(options.headers || {}),
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
      }
      return data;
    },
    [getToken]
  );

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      setError("");
      const data = await apiRequest("/api/admin/users");
      setUsers(data.users || []);
    } catch (err) {
      setError(err.message || "Failed to load users.");
    } finally {
      setIsLoading(false);
    }
  }, [apiRequest, isAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(event) {
    event.preventDefault();
    if (isCreating) return;

    try {
      setError("");
      setNotice("");
      if (!newEmail.trim() || !newPassword) {
        throw new Error("Enter email and password.");
      }
      if (newPassword.length < 6) {
        throw new Error("Password must be at least 6 characters.");
      }
      setIsCreating(true);
      await apiRequest("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim().toLowerCase(),
          password: newPassword,
          role: newRole,
        }),
      });
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("user");
      setNotice("User created.");
      await loadUsers();
    } catch (err) {
      setError(err.message || "Failed to create user.");
    } finally {
      setIsCreating(false);
    }
  }

  if (!isAdmin) {
    return (
      <main className="w-full max-w-screen-sm mx-auto px-4 py-4 text-gray-900">
        <p className="text-red-600 font-medium">
          Access denied. Administrator rights are required.
        </p>
        <Link href="/" className="text-blue-600 hover:underline mt-4 inline-block">
          ← Back to Projects
        </Link>
      </main>
    );
  }

  return (
    <main className="w-full max-w-screen-md mx-auto px-4 py-4 text-gray-900">
      <Link
        href="/"
        className="text-blue-600 font-medium hover:underline text-sm"
      >
        ← Back to Projects
      </Link>

      <h1 className="text-3xl font-bold mt-3 mb-1">Users</h1>
      <p className="text-sm text-gray-600 mb-6">
        Only users in this list can sign in. Passwords are stored in Firebase
        Authentication.
      </p>

      <form
        onSubmit={handleCreateUser}
        className="border border-gray-300 rounded-xl p-4 mb-6 space-y-3"
      >
        <h2 className="text-lg font-semibold">Add User</h2>

        <div className="grid sm:grid-cols-2 gap-3">
          <input
            className="w-full border border-gray-300 p-2 rounded"
            placeholder="Name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <input
            className="w-full border border-gray-300 p-2 rounded"
            placeholder="Email"
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            required
          />
          <input
            className="w-full border border-gray-300 p-2 rounded"
            placeholder="Password (min 6 chars)"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            minLength={6}
            required
            autoComplete="new-password"
          />
          <select
            className="w-full border border-gray-300 p-2 rounded bg-white"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
          >
            <option value="user">User</option>
            <option value="admin">Administrator</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={isCreating}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50 text-sm font-medium"
        >
          {isCreating ? "Creating..." : "Create User"}
        </button>
      </form>

      {error && (
        <p className="text-sm text-red-600 mb-4 whitespace-pre-line">{error}</p>
      )}
      {notice && <p className="text-sm text-green-700 mb-4">{notice}</p>}

      {isLoading ? (
        <p className="text-gray-600">Loading users...</p>
      ) : users.length === 0 ? (
        <p className="text-gray-600">No users found.</p>
      ) : (
        <div className="space-y-3">
          {users.map((account) => (
            <UserCard
              key={account.id}
              account={account}
              isSelf={account.id === user?.uid}
              apiRequest={apiRequest}
              onChanged={loadUsers}
              onError={setError}
              onNotice={setNotice}
            />
          ))}
        </div>
      )}
    </main>
  );
}

function UserCard({
  account,
  isSelf,
  apiRequest,
  onChanged,
  onError,
  onNotice,
}) {
  const [name, setName] = useState(account.name || "");
  const [role, setRole] = useState(account.role);
  const [active, setActive] = useState(account.active);
  const [password, setPassword] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setName(account.name || "");
    setRole(account.role);
    setActive(account.active);
  }, [account]);

  async function handleSave(event) {
    event.preventDefault();
    if (isSaving) return;

    try {
      onError("");
      onNotice("");
      if (password && password.length < 6) {
        throw new Error("Password must be at least 6 characters.");
      }
      setIsSaving(true);
      const payload = {
        name: name.trim(),
        role,
        active,
      };
      if (password) payload.password = password;
      await apiRequest(`/api/admin/users/${account.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setPassword("");
      onNotice(
        password
          ? `Saved changes and updated password for ${account.email}.`
          : `Saved changes for ${account.email}.`
      );
      await onChanged();
    } catch (err) {
      onError(err.message || "Failed to update user.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (isDeleting) return;
    const confirmed = window.confirm(
      `Delete user ${account.email}? They will no longer be able to sign in.`
    );
    if (!confirmed) return;

    try {
      onError("");
      onNotice("");
      setIsDeleting(true);
      await apiRequest(`/api/admin/users/${account.id}`, {
        method: "DELETE",
      });
      onNotice(`Deleted ${account.email}.`);
      await onChanged();
    } catch (err) {
      onError(err.message || "Failed to delete user.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="border border-gray-300 rounded-xl p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="font-semibold break-all">{account.email}</p>
          <p className="text-xs text-gray-500">
            {isSelf ? "You" : account.role === "admin" ? "Administrator" : "User"}
            {!account.active ? " · Disabled" : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDelete}
          disabled={isSelf || isDeleting}
          className="text-sm border border-red-300 text-red-700 px-3 py-1.5 rounded-lg disabled:opacity-40"
          title={isSelf ? "You cannot delete your own account" : undefined}
        >
          {isDeleting ? "Deleting..." : "Delete"}
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Name
          </label>
          <input
            className="w-full border border-gray-300 p-2 rounded"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            New Password
          </label>
          <input
            className="w-full border border-gray-300 p-2 rounded"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Leave blank to keep current"
            autoComplete="new-password"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">
            Role
          </label>
          <select
            className="w-full border border-gray-300 p-2 rounded bg-white disabled:bg-gray-100"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            disabled={isSelf}
          >
            <option value="user">User</option>
            <option value="admin">Administrator</option>
          </select>
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm text-gray-800 pb-2">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              disabled={isSelf}
              className="h-4 w-4 rounded border-gray-300"
            />
            Active (allowed to sign in)
          </label>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSaving}
        className="bg-blue-600 text-white px-4 py-2 rounded-lg disabled:opacity-50 text-sm font-medium"
      >
        {isSaving ? "Saving..." : "Save Changes"}
      </button>
    </form>
  );
}
