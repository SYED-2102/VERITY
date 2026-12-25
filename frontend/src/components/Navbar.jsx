import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut, Trash2 } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import Brand from "./Brand.jsx";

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
    <header className="workspace-bar">
      <div className="container">
        <Link to={user.role === "recruiter" ? "/recruiter" : "/candidate"}>
          <Brand />
        </Link>

        <div className="workspace-actions">
          <span>
            {user.name} · <strong style={{ color: "var(--text-primary)" }}>{user.role}</strong>
          </span>

          {!confirmDelete ? (
            <button
              type="button"
              className="btn btn-secondary delete-action"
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
