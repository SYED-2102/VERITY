import { useCallback, useEffect, useRef, useState } from "react";
import { FaceLandmarker, FilesetResolver } from "@mediapipe/tasks-vision";
import { api } from "../services/api.js";

const SAMPLE_WIDTH = 160;
const SAMPLE_HEIGHT = 120;
const BLUR_VARIANCE_THRESHOLD = 18;
const BLUR_TIMEOUT_SECONDS = 20;
const FACE_MISSING_TIMEOUT_SECONDS = 20;

function computeLaplacianVariance(video, canvas) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return Infinity;
  ctx.drawImage(video, 0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  const { data } = ctx.getImageData(0, 0, SAMPLE_WIDTH, SAMPLE_HEIGHT);

  const totalPixels = SAMPLE_WIDTH * SAMPLE_HEIGHT;
  const gray = new Float32Array(totalPixels);
  for (let i = 0, p = 0; p < totalPixels; i += 4, p += 1) {
    gray[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < SAMPLE_HEIGHT - 1; y += 1) {
    const row = y * SAMPLE_WIDTH;
    for (let x = 1; x < SAMPLE_WIDTH - 1; x += 1) {
      const idx = row + x;
      const lap =
        gray[idx - SAMPLE_WIDTH] +
        gray[idx + SAMPLE_WIDTH] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }

  if (count === 0) return Infinity;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

/**
 * Phase-II Client-Side Integrity & Proctoring Telemetry Hook
 * - Tracks browser tab switches (visibilitychange) and window focus loss (blur)
 * - Runs browser-native MediaPipe FaceLandmarker for face absence, multiple faces, and gaze/pose deviation
 * - Monitors continuous camera blur / muted or ended track (20s auto-exit)
 */
export function useIntegrityProctor(interviewId, active, { onCameraBlurTimeout, onFaceMissingTimeout } = {}) {
  const [alertCount, setAlertCount] = useState(0);
  const [cameraActive, setCameraActive] = useState(false);
  const [proctorStatus, setProctorStatus] = useState("Tab monitor active");
  const [blurSeconds, setBlurSeconds] = useState(0);
  const [cameraBlurred, setCameraBlurred] = useState(false);
  const [faceMissingSeconds, setFaceMissingSeconds] = useState(0);

  const queueRef = useRef([]);
  const videoNodeRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const pollIntervalRef = useRef(null);
  const canvasRef = useRef(null);
  const warmedUpRef = useRef(false);
  const blurSecondsRef = useRef(0);
  const blurLoggedRef = useRef(false);
  const lastBlurAlertAtRef = useRef(0);
  const timeoutTriggeredRef = useRef(false);
  const faceMissingSecondsRef = useRef(0);
  const faceMissingLoggedRef = useRef(false);
  const faceMissingTimeoutTriggeredRef = useRef(false);
  const onCameraBlurTimeoutRef = useRef(onCameraBlurTimeout);
  const onFaceMissingTimeoutRef = useRef(onFaceMissingTimeout);
  onCameraBlurTimeoutRef.current = onCameraBlurTimeout;
  onFaceMissingTimeoutRef.current = onFaceMissingTimeout;

  const videoRef = useCallback((node) => {
    videoNodeRef.current = node;
    if (node && streamRef.current && node.srcObject !== streamRef.current) {
      node.srcObject = streamRef.current;
      node.play?.().catch(() => {});
    }
  }, []);

  const flushViolations = useCallback(async () => {
    if (!interviewId || queueRef.current.length === 0) return;
    while (queueRef.current.length > 0) {
      const batch = queueRef.current.splice(0, 50);
      try {
        await api.logIntegrityEvents(interviewId, batch);
      } catch {
        break;
      }
    }
  }, [interviewId]);

  const enqueueEvent = useCallback((type, detail = "") => {
    queueRef.current.push({
      type,
      detail,
      details: detail,
      timestamp: new Date().toISOString()
    });
    setAlertCount((c) => c + 1);
  }, []);

  const recordViolation = useCallback(
    async (type, detail = "", { immediate = false } = {}) => {
      enqueueEvent(type, detail);
      if (immediate) {
        await flushViolations();
      }
    },
    [enqueueEvent, flushViolations]
  );

  useEffect(() => {
    if (!active || !interviewId) return;

    const handleVisibility = () => {
      if (document.hidden) {
        enqueueEvent("tab_switch", "Browser tab hidden during interview");
      }
    };

    const handleBlur = () => {
      enqueueEvent("window_blur", "Browser window lost focus");
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", handleBlur);

    const flushTimer = setInterval(() => {
      flushViolations();
    }, 5000);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", handleBlur);
      clearInterval(flushTimer);
      flushViolations();
    };
  }, [interviewId, active, enqueueEvent, flushViolations]);

  // 1-second continuous camera blur / muted-track monitor
  useEffect(() => {
    if (!active || !cameraActive || !interviewId) {
      blurSecondsRef.current = 0;
      blurLoggedRef.current = false;
      setBlurSeconds(0);
      setCameraBlurred(false);
      faceMissingSecondsRef.current = 0;
      faceMissingLoggedRef.current = false;
      faceMissingTimeoutTriggeredRef.current = false;
      setFaceMissingSeconds(0);
      return;
    }

    if (!canvasRef.current) {
      canvasRef.current = document.createElement("canvas");
    }
    canvasRef.current.width = SAMPLE_WIDTH;
    canvasRef.current.height = SAMPLE_HEIGHT;

    const blurTimer = setInterval(async () => {
      if (timeoutTriggeredRef.current) return;
      const video = videoNodeRef.current;
      if (!video) return;

      // Guardrail: do not start timer until webcam warm-up frames are ready
      if (!warmedUpRef.current) {
        if (video.readyState >= 2 && video.videoWidth > 0) {
          warmedUpRef.current = true;
        } else {
          return;
        }
      }

      const stream = streamRef.current || video.srcObject;
      const videoTrack = stream?.getVideoTracks?.()[0];
      const trackBlocked =
        !videoTrack || videoTrack.readyState === "ended" || videoTrack.muted;

      let isBlurred = false;
      let blurReason = "";

      if (trackBlocked) {
        isBlurred = true;
        blurReason = "Camera video track muted or ended";
      } else if (video.readyState >= 2 && video.videoWidth > 0) {
        const variance = computeLaplacianVariance(video, canvasRef.current);
        if (variance < BLUR_VARIANCE_THRESHOLD) {
          isBlurred = true;
          blurReason = `Camera feed blurred or obscured (sharpness=${variance.toFixed(1)})`;
        }
      }

      if (isBlurred) {
        const nextSec = blurSecondsRef.current + 1;
        blurSecondsRef.current = nextSec;
        setCameraBlurred(true);
        setBlurSeconds(nextSec);

        const now = Date.now();
        if (!blurLoggedRef.current || now - lastBlurAlertAtRef.current >= 8000) {
          blurLoggedRef.current = true;
          lastBlurAlertAtRef.current = now;
          enqueueEvent("camera_blur", blurReason);
        }

        if (nextSec >= BLUR_TIMEOUT_SECONDS) {
          timeoutTriggeredRef.current = true;
          clearInterval(blurTimer);
          enqueueEvent(
            "camera_blur_timeout",
            `Continuous camera blur/mute exceeded ${BLUR_TIMEOUT_SECONDS} seconds`
          );
          await flushViolations();
          onCameraBlurTimeoutRef.current?.();
        }
      } else if (blurSecondsRef.current > 0 || blurLoggedRef.current) {
        blurSecondsRef.current = 0;
        blurLoggedRef.current = false;
        lastBlurAlertAtRef.current = 0;
        setCameraBlurred(false);
        setBlurSeconds(0);
      }
    }, 1000);

    return () => clearInterval(blurTimer);
  }, [active, cameraActive, interviewId, enqueueEvent, flushViolations]);

  const startMediaPipeLoop = async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );
      const landmarker = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numFaces: 2
      });
      landmarkerRef.current = landmarker;
      setProctorStatus("MediaPipe gaze/face proctor active");

      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = setInterval(() => {
        const video = videoNodeRef.current;
        if (!video || video.readyState < 2 || !landmarkerRef.current) return;

        const results = landmarkerRef.current.detectForVideo(video, performance.now());
        const faces = results?.faceLandmarks || [];

        if (faces.length === 0) {
          // Track continuous face_missing duration
          const nextSec = faceMissingSecondsRef.current + 1;
          faceMissingSecondsRef.current = nextSec;
          setFaceMissingSeconds(nextSec);

          // Log single face_missing violation when face first disappears
          if (!faceMissingLoggedRef.current) {
            faceMissingLoggedRef.current = true;
            enqueueEvent("face_missing", "No face detected in camera frame");
          }

          // Auto-terminate after 20 continuous seconds of face_missing
          if (nextSec >= FACE_MISSING_TIMEOUT_SECONDS && !faceMissingTimeoutTriggeredRef.current) {
            faceMissingTimeoutTriggeredRef.current = true;
            clearInterval(pollIntervalRef.current);
            enqueueEvent(
              "face_missing_timeout",
              `No face detected in camera frame for over ${FACE_MISSING_TIMEOUT_SECONDS} seconds`
            );
            flushViolations();
            onFaceMissingTimeoutRef.current?.();
          }
        } else {
          // Face detected - reset continuous face_missing counter
          if (faceMissingSecondsRef.current > 0 || faceMissingLoggedRef.current) {
            faceMissingSecondsRef.current = 0;
            faceMissingLoggedRef.current = false;
            faceMissingTimeoutTriggeredRef.current = false;
            setFaceMissingSeconds(0);
          }

          if (faces.length > 1) {
            enqueueEvent("multiple_faces", `${faces.length} faces detected in camera frame`);
          } else {
            // Estimate horizontal head/gaze offset from nose tip (#1) relative to eye corners (#33, #263)
            const lm = faces[0];
            const nose = lm[1];
            const leftEye = lm[33];
            const rightEye = lm[263];
            if (nose && leftEye && rightEye) {
              const eyeMidX = (leftEye.x + rightEye.x) / 2;
              const eyeSpan = Math.abs(rightEye.x - leftEye.x) || 0.1;
              const yawRatio = Math.abs(nose.x - eyeMidX) / eyeSpan;
              if (yawRatio > 0.45) {
                enqueueEvent("gaze_away", "Significant head/gaze deviation detected");
              }
            }
          }
        }
      }, 1000); // Check every second for accurate face_missing duration tracking
    } catch {
      setProctorStatus("Webcam active (tab monitor active)");
    }
  };

  const enableCameraMonitor = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoNodeRef.current) {
        videoNodeRef.current.srcObject = stream;
        videoNodeRef.current.play?.().catch(() => {});
      }
      warmedUpRef.current = false;
      blurSecondsRef.current = 0;
      blurLoggedRef.current = false;
      timeoutTriggeredRef.current = false;
      faceMissingSecondsRef.current = 0;
      faceMissingLoggedRef.current = false;
      faceMissingTimeoutTriggeredRef.current = false;
      setBlurSeconds(0);
      setCameraBlurred(false);
      setFaceMissingSeconds(0);
      setCameraActive(true);
      startMediaPipeLoop();
      return true;
    } catch {
      setCameraActive(false);
      return false;
    }
  };

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      if (landmarkerRef.current?.close) landmarkerRef.current.close();
      const stream = streamRef.current || videoNodeRef.current?.srcObject;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return {
    alertCount,
    cameraActive,
    proctorStatus,
    enableCameraMonitor,
    videoRef,
    blurSeconds,
    cameraBlurred,
    faceMissingSeconds,
    flushViolations,
    recordViolation
  };
}
