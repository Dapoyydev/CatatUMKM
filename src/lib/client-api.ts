import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { dispatchLocalApi } from "@/lib/local-router";
import type { FreshnessLevel } from "@/types";

export async function apiJson<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  return dispatchLocalApi<T>(url, init);
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x2000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode(...chunk));
  }
  return btoa(parts.join(""));
}

export async function saveOrShareFile(options: {
  filename: string;
  content: string | Uint8Array;
  mimeType: string;
  dialogTitle: string;
}): Promise<void> {
  const { filename, content, mimeType, dialogTitle } = options;

  if (Capacitor.isNativePlatform()) {
    const writeRes =
      typeof content === "string"
        ? await Filesystem.writeFile({
            path: filename,
            data: content,
            directory: Directory.Cache,
            encoding: Encoding.UTF8,
          })
        : await Filesystem.writeFile({
            path: filename,
            data: uint8ToBase64(content),
            directory: Directory.Cache,
          });

    await Share.share({
      title: filename,
      url: writeRes.uri,
      dialogTitle,
    });
    return;
  }

  const blobPart: BlobPart =
    typeof content === "string" ? content : new Uint8Array(content);
  const blob = new Blob([blobPart], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function freshnessBadgeClass(level: FreshnessLevel): string {
  if (level === "MERAH") {
    return "bg-rose-600 text-white border-rose-700";
  }
  if (level === "KUNING") {
    return "bg-amber-400 text-slate-950 border-amber-500";
  }
  return "bg-emerald-600 text-white border-emerald-700";
}

export function freshnessDotClass(level: FreshnessLevel): string {
  if (level === "MERAH") return "bg-rose-600";
  if (level === "KUNING") return "bg-amber-400";
  return "bg-emerald-600";
}
