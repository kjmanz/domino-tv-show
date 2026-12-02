function formatTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}${m}${d}-${hh}${mm}${ss}`;
}

function triggerDownload(url: string, filename: string, revokeObjectUrl = false): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  if (revokeObjectUrl) {
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1500);
  }
}

/**
 * Captures a PNG screenshot from a WebGL/2D canvas and triggers a browser download.
 */
export function captureCanvasPng(
  canvas: HTMLCanvasElement,
  filenamePrefix = 'domino-shot'
): void {
  const filename = `${filenamePrefix}-${formatTimestamp()}.png`;

  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        triggerDownload(url, filename, true);
        return;
      }
      const dataUrl = canvas.toDataURL('image/png');
      triggerDownload(dataUrl, filename, false);
    }, 'image/png');
    return;
  }

  const dataUrl = canvas.toDataURL('image/png');
  triggerDownload(dataUrl, filename, false);
}

const PREFERRED_VIDEO_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
] as const;

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return undefined;

  for (const mime of PREFERRED_VIDEO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return undefined;
}

/**
 * Records a live canvas (and optional Web Audio MediaStream) into a downloadable WebM video.
 */
export class CanvasVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private ownedTracks: MediaStreamTrack[] = [];
  private chunks: Blob[] = [];
  private recording = false;
  private startedAtMs = 0;

  public start(
    canvas: HTMLCanvasElement,
    audioStream?: MediaStream | null
  ): boolean {
    if (this.recording) return false;
    if (
      typeof MediaRecorder === 'undefined' ||
      typeof canvas.captureStream !== 'function'
    ) {
      return false;
    }

    try {
      const videoStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

      // Clone audio tracks so stopping them on end does not kill the live AudioEngine tap
      if (audioStream) {
        for (const audioTrack of audioStream.getAudioTracks()) {
          tracks.push(audioTrack.clone());
        }
      }

      const combinedStream = new MediaStream(tracks);
      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);

      this.chunks = [];
      this.ownedTracks = tracks;
      this.recorder = recorder;
      this.startedAtMs = performance.now();
      this.recording = true;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      recorder.start(250);
      return true;
    } catch {
      this.cleanupTracks();
      this.recorder = null;
      this.chunks = [];
      this.recording = false;
      this.startedAtMs = 0;
      return false;
    }
  }

  public stop(): Promise<Blob | null> {
    const recorder = this.recorder;
    if (!recorder || !this.recording) {
      return Promise.resolve(null);
    }

    this.recording = false;
    this.startedAtMs = 0;

    return new Promise<Blob | null>((resolve) => {
      const finalize = () => {
        const mimeType = recorder.mimeType || 'video/webm';
        const blob =
          this.chunks.length > 0
            ? new Blob(this.chunks, { type: mimeType })
            : null;

        this.chunks = [];
        this.recorder = null;
        this.cleanupTracks();

        if (blob && blob.size > 0) {
          const url = URL.createObjectURL(blob);
          triggerDownload(url, `domino-show-${formatTimestamp()}.webm`, true);
        }

        resolve(blob);
      };

      if (recorder.state === 'inactive') {
        finalize();
        return;
      }

      recorder.onstop = finalize;
      recorder.onerror = () => {
        finalize();
      };

      try {
        recorder.stop();
      } catch {
        finalize();
      }
    });
  }

  public isRecording(): boolean {
    return this.recording;
  }

  public getElapsedMs(): number {
    if (!this.recording) return 0;
    return Math.max(0, performance.now() - this.startedAtMs);
  }

  private cleanupTracks(): void {
    for (const track of this.ownedTracks) {
      try {
        track.stop();
      } catch {
        // Ignore track stop errors
      }
    }
    this.ownedTracks = [];
  }
}
