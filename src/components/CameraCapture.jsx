import React, { useEffect, useRef, useState } from 'react';
import { Camera, FlipHorizontal, Upload, X, RotateCcw, Maximize2, Minimize2 } from 'lucide-react';

function resizeDataUrl(sourceCanvasOrImg, width, height, maxDim = 1024) {
  let targetW = width;
  let targetH = height;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      targetW = maxDim;
      targetH = Math.round((height / width) * maxDim);
    } else {
      targetH = maxDim;
      targetW = Math.round((width / height) * maxDim);
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(sourceCanvasOrImg, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', 0.86);
}

export default function CameraCapture({
  onCapture,
  disabled,
  capturedImage,
  onClear,
  challengePrompt,
  secondsLeft,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraError, setCameraError] = useState('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
    setIsFullscreen(false);
  };

  const startCamera = async (mode = facingMode) => {
    setCameraError('');
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera not available in this browser. Use Upload Photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      // Default to fullscreen on phones so the camera fills the screen!
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      setIsFullscreen(isMobile);
      setCameraActive(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError('Camera permission denied or unavailable. Tap Upload Photo to snap from your device.');
      setCameraActive(false);
      setIsFullscreen(false);
    }
  };

  // Re-attach stream if toggling fullscreen mode
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [isFullscreen, cameraActive]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  // Lock background scroll while fullscreen camera is open
  useEffect(() => {
    if (!isFullscreen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  const handleFlip = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    if (cameraActive) startCamera(nextMode);
  };

  const handleShutter = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const dataUrl = resizeDataUrl(video, video.videoWidth, video.videoHeight, 1024);
    stopCamera();
    onCapture(dataUrl);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const dataUrl = resizeDataUrl(img, img.width, img.height, 1024);
        stopCamera();
        onCapture(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  if (capturedImage) {
    return (
      <div className="relative overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-950 shadow-sm">
        <img
          src={capturedImage}
          alt="Captured scavenger hunt object"
          className="h-[50vh] max-h-[460px] w-full object-contain sm:h-96"
        />
        {!disabled && (
          <button
            type="button"
            onClick={() => {
              onClear();
              startCamera(facingMode);
            }}
            className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-4 py-2 text-xs font-bold text-zinc-900 shadow-lg transition hover:bg-white active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Retake
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        className={
          cameraActive && isFullscreen
            ? 'fixed inset-0 z-50 flex flex-col bg-black'
            : 'relative flex min-h-[58vh] w-full items-center justify-center overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-950 sm:min-h-[400px]'
        }
      >
        <video
          ref={videoRef}
          playsInline
          muted
          className={`${cameraActive ? 'block' : 'hidden'} ${
            isFullscreen ? 'h-full w-full flex-1 object-cover' : 'h-full w-full min-h-[58vh] object-cover sm:min-h-[400px]'
          }`}
        />

        {!cameraActive && (
          <div className="flex flex-col items-center justify-center gap-5 px-6 py-10 text-center text-white">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-[#FF5A36]/20 text-[#FF5A36] ring-1 ring-[#FF5A36]/40">
              <Camera className="h-10 w-10" />
            </div>
            <div className="max-w-xs">
              <p className="font-display text-xl font-bold">Ready to snap the object?</p>
              <p className="mt-1.5 text-sm text-zinc-400">
                Opens full-screen on your phone so you can frame objects clearly.
              </p>
            </div>
            <div className="flex w-full max-w-xs flex-col gap-2.5 sm:max-w-none sm:w-auto sm:flex-row">
              <button
                type="button"
                disabled={disabled}
                onClick={() => startCamera(facingMode)}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#FF5A36] px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-[#e84b29] active:scale-[0.98] disabled:opacity-50"
              >
                <Camera className="h-5 w-5" />
                Open Full Camera
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-6 py-3.5 text-sm font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/20 active:scale-[0.98] disabled:opacity-50"
              >
                <Upload className="h-4 w-4" />
                Upload Photo
              </button>
            </div>
          </div>
        )}

        {cameraActive && (
          <>
            {/* Top HUD */}
            <div className="absolute left-3 right-3 top-3 flex items-start justify-between gap-2 z-10">
              <button
                type="button"
                onClick={stopCamera}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75"
                aria-label="Close camera"
              >
                <X className="h-5 w-5" />
              </button>

              {isFullscreen && challengePrompt && (
                <div className="mx-1 max-w-[65%] rounded-2xl bg-black/55 px-3.5 py-2 text-center backdrop-blur-md ring-1 ring-white/15">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF7A5C]">
                    Find {typeof secondsLeft === 'number' ? `· ${secondsLeft}s` : ''}
                  </p>
                  <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                    {challengePrompt}
                  </p>
                </div>
              )}

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFullscreen((v) => !v)}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75"
                  aria-label="Toggle fullscreen camera"
                >
                  {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={handleFlip}
                  className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:bg-black/75"
                  aria-label="Flip camera"
                >
                  <FlipHorizontal className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Viewfinder Frame */}
            <div className="pointer-events-none absolute inset-x-6 bottom-28 top-24 rounded-3xl border-2 border-dashed border-white/45 sm:inset-10 sm:bottom-24 sm:top-20" />

            {/* Bottom Shutter Bar */}
            <div className="absolute bottom-6 left-0 right-0 flex items-center justify-center gap-6 px-6 z-10 pb-[env(safe-area-inset-bottom)]">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md ring-1 ring-white/25 transition hover:bg-black/75"
                aria-label="Upload photo"
              >
                <Upload className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={handleShutter}
                disabled={disabled}
                className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-[#FF5A36] text-white shadow-2xl transition hover:scale-105 active:scale-95 disabled:opacity-50"
                aria-label="Capture photo"
              >
                <Camera className="h-8 w-8" />
              </button>

              <button
                type="button"
                onClick={handleFlip}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md ring-1 ring-white/25 transition hover:bg-black/75"
                aria-label="Switch camera"
              >
                <FlipHorizontal className="h-5 w-5" />
              </button>
            </div>
          </>
        )}
      </div>

      {cameraError && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
          {cameraError}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
