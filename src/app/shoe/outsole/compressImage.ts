const MAX_ANALYZE_IMAGE_EDGE = 1400;
const TARGET_ANALYZE_IMAGE_BYTES = 1.4 * 1024 * 1024;

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("이미지를 불러오지 못했습니다."));
    };
    image.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("이미지 압축에 실패했습니다."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality,
    );
  });
}

export async function compressImageForAnalyze(file: File) {
  if (
    file.type === "image/jpeg" &&
    file.size <= TARGET_ANALYZE_IMAGE_BYTES
  ) {
    return file;
  }

  const image = await loadImage(file);
  const ratio = Math.min(
    1,
    MAX_ANALYZE_IMAGE_EDGE / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * ratio));
  const height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) throw new Error("이미지를 처리하지 못했습니다.");

  canvas.width = width;
  canvas.height = height;
  context.drawImage(image, 0, 0, width, height);

  const qualities = [0.82, 0.74, 0.66, 0.58];
  let bestBlob = await canvasToBlob(canvas, qualities[0]);

  for (const quality of qualities.slice(1)) {
    if (bestBlob.size <= TARGET_ANALYZE_IMAGE_BYTES) break;
    bestBlob = await canvasToBlob(canvas, quality);
  }

  const safeName = file.name.replace(/\.[^.]+$/, "") || "outsole";

  return new File([bestBlob], `${safeName}.jpg`, {
    lastModified: Date.now(),
    type: "image/jpeg",
  });
}
