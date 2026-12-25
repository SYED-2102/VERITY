import React, { useEffect, useRef, useState } from "react";

export default function GoogleSignInButton({ onSuccess, text = "signin_with" }) {
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
  const containerRef = useRef(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!clientId) return;

    let timer = null;
    let isMounted = true;
    let sizeObserver;

    const handleScriptLoad = () => {
      if (!isMounted) return;
      if (
        typeof window.google?.accounts?.id?.initialize === "function" &&
        typeof window.google?.accounts?.id?.renderButton === "function"
      ) {
        try {
          window.google.accounts.id.initialize({
            client_id: clientId,
            callback: (res) => {
              if (res?.credential && typeof onSuccess === "function") {
                onSuccess(res.credential);
              }
            }
          });
          const container = containerRef.current;
          if (container) {
            // The Google iframe keeps its original pixel width after a rotation.
            // Redraw just the button when its available space changes.
            let renderedWidth = 0;
            const fitButton = () => {
              const width = Math.min(360, container.clientWidth);
              if (!isMounted || !width || width === renderedWidth) return;
              renderedWidth = width;
              container.replaceChildren();
              window.google.accounts.id.renderButton(container, {
                theme: "filled_black",
                logo_alignment: "center",
                size: "large",
                width: String(width),
                text
              });
            };
            fitButton();
            if (window.ResizeObserver) {
              sizeObserver = new ResizeObserver(fitButton);
              sizeObserver.observe(container);
            }
          }
          setLoaded(true);
        } catch (err) {
          setErrorMsg("Google Sign-In failed to initialize.");
        }
      } else {
        setErrorMsg("Google Sign-In script loaded but SDK is unavailable.");
      }
    };

    const existingScript = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');

    if (window.google?.accounts?.id) {
      handleScriptLoad();
    } else if (existingScript) {
      existingScript.addEventListener("load", handleScriptLoad);
    } else {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = handleScriptLoad;
      script.onerror = () => {
        if (isMounted) {
          setErrorMsg("Google Sign-In script blocked or unavailable. Disable ad-blockers or retry.");
        }
      };
      document.head.appendChild(script);
    }

    timer = setTimeout(() => {
      if (isMounted && !window.google?.accounts?.id && !loaded) {
        setErrorMsg("Google Sign-In script blocked or unavailable. Disable ad-blockers or retry.");
      }
    }, 10000);

    return () => {
      isMounted = false;
      sizeObserver?.disconnect();
      if (timer) clearTimeout(timer);
      if (existingScript) {
        existingScript.removeEventListener("load", handleScriptLoad);
      }
    };
  }, [clientId, onSuccess, text]);

  if (!clientId) {
    return (
      <div style={{ fontSize: "12px", color: "var(--text-secondary)", textAlign: "center" }}>
        Google Sign-In unavailable: VITE_GOOGLE_CLIENT_ID not set
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div style={{ fontSize: "12px", color: "#fca5a5", textAlign: "center" }}>
        {errorMsg}
      </div>
    );
  }

  return <div ref={containerRef} className="google-button" />;
}
