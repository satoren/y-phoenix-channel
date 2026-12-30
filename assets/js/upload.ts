// Images are uploaded so that the documents only hold their URL.

// Keep in sync with YPhoenix.Uploads and its limits in config/config.exs
const MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/svg+xml",
];

export type UploadedImage = { url: string; mimeType: string };

type UploadOptions = {
  /** Whether an image that is too large may lose pixels, not just quality */
  resize?: boolean;
};

export async function uploadImage(
  image: Blob,
  options: UploadOptions = {},
): Promise<UploadedImage> {
  const body = await fitImage(image, options.resize ?? true);
  const response = await fetch("/uploads", {
    method: "POST",
    headers: { "content-type": body.type },
    body,
  });
  if (!response.ok) {
    throw new Error(
      response.status === 507
        ? "There is no room left for images"
        : `The image could not be uploaded (${response.status})`,
    );
  }
  const { url } = await response.json();
  return { url, mimeType: body.type };
}

export function showUploadError(error: unknown) {
  console.error(error);
  window.alert(error instanceof Error ? error.message : String(error));
}

/** The URLs come from the document, so another user may have set them */
export function isUploadUrl(url: unknown): url is string {
  return typeof url === "string" && /^\/uploads\/[0-9a-f]{64}$/.test(url);
}

/** For the editors that need the data of an image and not just its URL */
export async function loadAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url} (${response.status})`);
  }
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

/** Compresses an image that the server would refuse */
async function fitImage(image: Blob, resize: boolean): Promise<Blob> {
  if (image.size <= MAX_BYTES && IMAGE_TYPES.includes(image.type)) {
    return image;
  }

  const element = new Image();
  const objectUrl = URL.createObjectURL(image);
  try {
    element.src = objectUrl;
    await element.decode().catch(() => {
      throw new Error("This file is not a supported image");
    });

    for (const quality of [0.85, 0.6]) {
      for (const maxSide of resize ? [2560, 1600] : [Infinity]) {
        const blob = await encode(element, maxSide, quality);
        if (blob && blob.size <= MAX_BYTES) {
          return blob;
        }
      }
    }
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  throw new Error("The image is too large");
}

async function encode(
  image: HTMLImageElement,
  maxSide: number,
  quality: number,
): Promise<Blob | null> {
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);

  const toBlob = (type: string) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality),
    );
  // Browsers that cannot write WebP return a PNG
  const webp = await toBlob("image/webp");
  return webp?.type === "image/webp" ? webp : toBlob("image/jpeg");
}
