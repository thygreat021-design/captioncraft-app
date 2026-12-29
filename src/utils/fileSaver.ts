interface CaptionCraftNativeBridge {
  isNativeAndroid?: () => boolean;
  requestSaveLocation: (fileName: string, mimeType: string) => void;
  writeChunk: (base64Chunk: string) => boolean;
  finishSave: () => string;
  cancelSave: () => void;
}

declare global {
  interface Window {
    CaptionCraftNative?: CaptionCraftNativeBridge;
    __captionCraftSaveReady?: (ok: boolean, info: string) => void;
    showSaveFilePicker?: (opts?: {
      suggestedName?: string;
      types?: Array<{ description?: string; accept: Record<string, string[]> }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  }
}

export interface SaveFileResult {
  status: 'saved' | 'cancelled';
  message: string;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const sub = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(sub));
  }
  return btoa(binary);
}

/**
 * Saves a Blob by asking the user where to save:
 * - On Android app (Capacitor): opens native Android "Save As" folder/file picker (SAF)
 *   and streams 256KB base64 chunks straight to disk (low RAM, works on Android 8-16).
 * - On desktop Chromium: uses showSaveFilePicker when available.
 * - Fallback: classic <a download>.
 */
export async function saveBlobWithPicker(
  blob: Blob,
  filename: string,
  mimeType: string,
  onStatus?: (msg: string) => void
): Promise<SaveFileResult> {
  const nativeBridge = window.CaptionCraftNative;

  if (nativeBridge && typeof nativeBridge.requestSaveLocation === 'function') {
    onStatus?.('Choose where to save on your phone...');

    const picked = await new Promise<{ ok: boolean; info: string }>((resolve) => {
      window.__captionCraftSaveReady = (ok, info) => {
        window.__captionCraftSaveReady = undefined;
        resolve({ ok, info });
      };
      nativeBridge.requestSaveLocation(filename, mimeType || 'application/octet-stream');
    });

    if (!picked.ok) {
      if (picked.info === 'cancelled') {
        return { status: 'cancelled', message: 'Save cancelled.' };
      }
      throw new Error(picked.info || 'Could not open save location.');
    }

    onStatus?.('Saving file to selected folder...');

    const chunkSize = 256 * 1024; // 256KB chunks keep peak RAM tiny
    let offset = 0;

    try {
      while (offset < blob.size) {
        const slice = blob.slice(offset, Math.min(blob.size, offset + chunkSize));
        const buf = new Uint8Array(await slice.arrayBuffer());
        const b64 = uint8ToBase64(buf);
        const wrote = nativeBridge.writeChunk(b64);
        if (!wrote) {
          throw new Error('Failed while writing file chunk to storage.');
        }
        offset += slice.size;
      }

      nativeBridge.finishSave();
      return {
        status: 'saved',
        message: `Saved "${filename}" to the folder you chose!`,
      };
    } catch (err) {
      nativeBridge.cancelSave();
      throw err;
    }
  }

  // Desktop browser native Save As dialog when supported
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const ext = filename.includes('.') ? `.${filename.split('.').pop()}` : '';
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        types: ext
          ? [{ description: filename, accept: { [mimeType || 'application/octet-stream']: [ext] } }]
          : undefined,
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return {
        status: 'saved',
        message: `Saved "${filename}"!`,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled', message: 'Save cancelled.' };
      }
      // Fall through to browser download link
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return {
    status: 'saved',
    message: `Saved "${filename}"!`,
  };
}
