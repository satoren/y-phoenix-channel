import React, { useEffect, useState } from "react";
import type { PhoenixChannelProvider } from "y-phoenix-channel";

type Status = "connecting" | "connected" | "disconnected";
type User = { id: number; name: string; color: string };

const STATUS_LABELS: Record<Status, string> = {
  connecting: "Connecting…",
  connected: "Connected",
  disconnected: "Offline",
};
const MAX_AVATARS = 5;

/** Shows the state of the connection and who else has the document open */
export function Presence({ provider }: { provider: PhoenixChannelProvider }) {
  const [status, setStatus] = useState<Status>("connecting");
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    const onStatus = (event: { status: Status }) => setStatus(event.status);
    const { awareness } = provider;
    const onAwareness = () => {
      const next: User[] = [];
      awareness.getStates().forEach((state, id) => {
        if (typeof state.name === "string") {
          next.push({ id, name: state.name, color: String(state.color) });
        }
      });
      // The local user comes first
      next.sort(
        (a, b) =>
          Number(b.id === awareness.clientID) -
            Number(a.id === awareness.clientID) || a.id - b.id,
      );
      // Every move of a cursor ends up here
      setUsers((prev) =>
        JSON.stringify(prev) === JSON.stringify(next) ? prev : next,
      );
    };

    provider.on("status", onStatus);
    awareness.on("change", onAwareness);
    onAwareness();
    return () => {
      provider.off("status", onStatus);
      awareness.off("change", onAwareness);
    };
  }, [provider]);

  return (
    <div className="presence">
      <ul className="avatars" aria-label="Users in this document">
        {users.slice(0, MAX_AVATARS).map(({ id, name, color }) => {
          const label =
            id === provider.awareness.clientID ? `${name} (you)` : name;
          return (
            <li key={id} title={label} style={{ backgroundColor: color }}>
              <span aria-hidden="true">{name.charAt(0).toUpperCase()}</span>
              <span className="visually-hidden">{label}</span>
            </li>
          );
        })}
        {users.length > MAX_AVATARS && (
          <li className="more">+{users.length - MAX_AVATARS}</li>
        )}
      </ul>
      <span className={`status status-${status}`} role="status">
        {STATUS_LABELS[status]}
      </span>
    </div>
  );
}
