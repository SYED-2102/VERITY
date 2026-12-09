import React from "react";
import ReactDOM from "react-dom/client";
import { GoogleOAuthProvider } from "@react-oauth/google";
import App from "./App.jsx";
import "./index.css";

const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            textAlign: "center"
          }}
        >
          <div style={{ fontSize: "28px", fontWeight: 800, color: "#ef4444", marginBottom: "16px" }}>
            Application Error
          </div>
          <div style={{ color: "#fca5a5", marginBottom: "16px", maxWidth: "500px" }}>
            Something went wrong while loading the application.
          </div>
          <pre style={{ color: "#94a3b8", fontSize: "12px", textAlign: "left", maxWidth: "600px", overflow: "auto" }}>
            {this.state.error?.toString() ?? "Unknown error"}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const Root = () => (
  <ErrorBoundary>
    {googleClientId.length > 0 ? (
      <GoogleOAuthProvider clientId={googleClientId}>
        <App />
      </GoogleOAuthProvider>
    ) : (
      <App />
    )}
  </ErrorBoundary>
);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
