/**
 * Reading a Patient's Medical ID QR code with the phone's camera.
 *
 * Uses the browser's own `BarcodeDetector` (Chrome on Android, and other
 * Chromium browsers), so no decoder is shipped. Where it is missing (e.g.
 * Safari on iPhone) `supported()` is false and the Doctor types the ID.
 */
export type Camera = {
  supported(): boolean;
  /**
   * Show the back camera in `video` and call `onCode` with each QR code it
   * reads. Returns a function that turns the camera off.
   */
  open(video: HTMLVideoElement, onCode: (code: string) => void): () => void;
};

type DetectedBarcode = { rawValue: string };
type BarcodeDetectorLike = {
  detect(source: HTMLVideoElement): Promise<DetectedBarcode[]>;
};
type BarcodeDetectorClass = new (options: {
  formats: string[];
}) => BarcodeDetectorLike;

function detectorClass(): BarcodeDetectorClass | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorClass })
    .BarcodeDetector;
}

const SCAN_EVERY_MS = 250;

export const browserCamera: Camera = {
  supported: () =>
    detectorClass() !== undefined &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia,
  open(video, onCode) {
    const Detector = detectorClass();
    if (!Detector) return () => {};
    const detector = new Detector({ formats: ["qr_code"] });
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;

    const stop = () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };

    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        stream = s;
        if (stopped) return stop();
        video.srcObject = s;
        await video.play();
        timer = setInterval(async () => {
          if (video.readyState < 2) return;
          try {
            for (const code of await detector.detect(video)) {
              onCode(code.rawValue);
            }
          } catch {
            // A frame that can't be read; try the next one.
          }
        }, SCAN_EVERY_MS);
      })
      .catch(stop);

    return stop;
  },
};

const MEDICAL_ID = /^MS-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

/** The Medical ID in `text` (typed or scanned), tidied, or null if it isn't one. */
export function asMedicalId(text: string): string | null {
  const tidy = text.trim().toUpperCase();
  return MEDICAL_ID.test(tidy) ? tidy : null;
}
