import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

export default function Navbar() {
  const { user, logout, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!user) return null;

  const handleDelete = async () => {
    try {
      await deleteAccount();
      navigate("/");
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <header
      style={{
        borderBottom: "1px solid var(--border)",
        background: "rgba(15, 23, 42, 0.9)",
        backdropFilter: "blur(8px)",
        position: "sticky",
        top: 0,
        zIndex: 30
      }}
    >
      <div
        className="container"
        style={{
          padding: "14px 20px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px"
        }}
      >
        <Link
          to={user.role === "recruiter" ? "/recruiter" : "/candidate"}
          style={{ fontSize: "20px", fontWeight: 800, color: "#60a5fa" }}
        >
          Verity
        </Link>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
            {user.name} · <strong style={{ color: "var(--text-primary)" }}>{user.role}</strong>
          </span>

          {!confirmDelete ? (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: "6px 10px", fontSize: "12px" }}
              onClick={() => setConfirmDelete(true)}
              title="Delete account"
            >
              <Trash2 size={14} /> Delete Account
            </button>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                className="btn btn-danger"
                style={{ padding: "6px 10px", fontSize: "12px" }}
                onClick={handleDelete}
              >
                Confirm Delete
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: "6px 10px", fontSize: "12px" }}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: "6px 12px", fontSize: "13px" }}
            onClick={() => {
              logout();
              navigate("/");
            }}
          >
            <LogOut size={14} /> Log out
          </button>
        </div>
      </div>
    </header>
  );
}
