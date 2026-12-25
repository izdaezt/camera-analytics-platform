// Trích khung từ file video ngay trong trình duyệt; video không rời máy.
const wait = (target: HTMLVideoElement, event: string, ms = 10_000) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("video quá hạn")), ms);
    const ok = () => done();
    const bad = () => done(new Error("video lỗi"));
    function done(error?: Error) {
      clearTimeout(timer);
      target.removeEventListener(event, ok);
      target.removeEventListener("error", bad);
      if (error) reject(error);
      else resolve();
    }
    target.addEventListener(event, ok);
    target.addEventListener("error", bad);
  });

/** Gọi use() lần lượt trên tối đa `max` khung cách đều; trả về false từ use() thì dừng. */
export async function eachFrame(file: File, max: number, use: (video: HTMLVideoElement, index: number, total: number) => Promise<boolean>) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  const url = URL.createObjectURL(file);
  try {
    const loaded = wait(video, "loadeddata");
    video.src = url;
    await loaded;
    // WebM do trình duyệt ghi không có thời lượng: tua tới cuối để trình duyệt tự tính.
    if (!Number.isFinite(video.duration)) {
      const seeked = wait(video, "seeked");
      video.currentTime = 1e9;
      await seeked;
    }
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth) throw new Error("video lỗi");
    const total = Math.min(max, Math.max(1, Math.ceil(duration / 0.2)));
    for (let i = 0; i < total; i++) {
      const seeked = wait(video, "seeked");
      video.currentTime = ((i + 0.5) / total) * duration;
      await seeked;
      if (!(await use(video, i, total))) return;
    }
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}
