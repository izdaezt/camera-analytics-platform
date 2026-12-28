"use client";

// Chọn ảnh khuôn mặt khi đăng ký: tải ảnh, chụp webcam, quay theo hướng dẫn hoặc trích từ video.
import { Camera, Check, ScanFace, Upload, Video, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { eachFrame } from "@/components/faces/video-frames";
import { Button, buttonVariants } from "@/components/ui/button";
import { enrollJpeg, IMAGE_TYPES, imageFileError, useWebcam } from "@/components/webcam";
import { useLocale, useT } from "@/i18n/client";
import { capture } from "@/i18n/messages/capture";
import { views } from "@/i18n/messages/views";
import { ENROLL_MAX_PHOTOS, type HeadPose, type Issue, matchPose, nextPose, pickFrames, type Pose, POSES, type Shot } from "@/lib/face-quality";

type Checked = { issue: Issue | null; pose: HeadPose | null };

const STUCK = 8; // số khung không lấy được trước khi hiện nút chụp thủ công
const VIDEO_FRAMES = 40;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Ô chọn tệp của trình duyệt ghi chữ theo ngôn ngữ máy: ẩn đi, nhãn đã dịch đóng vai nút.
function FileButton({ id, label, icon: Icon, onPick, ...props }: React.ComponentProps<"input"> & { id: string; label: string; icon: typeof Upload; onPick: (files: File[]) => void }) {
  return (
    <span className="relative inline-flex max-w-full">
      <input
        id={id}
        type="file"
        className="peer sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (picked.length) onPick(picked);
        }}
        {...props}
      />
      <label
        htmlFor={id}
        className={buttonVariants({ variant: "outline", className: "h-auto min-h-8 max-w-full shrink cursor-pointer py-1 whitespace-normal peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 peer-disabled:pointer-events-none peer-disabled:opacity-50 pointer-coarse:h-auto pointer-coarse:min-h-11" })}
      >
        <Icon aria-hidden />
        {label}
      </label>
    </span>
  );
}

export function FaceCapture({ files, onChange, minPhotos, legend, uploadLabel, inputId, token, onBusy }: {
  files: File[];
  onChange: (files: File[]) => void;
  minPhotos: number;
  legend: string;
  uploadLabel: string;
  inputId: string;
  token?: string; // trang tự đăng ký; quản trị dùng phiên đăng nhập
  onBusy?: (busy: boolean) => void;
}) {
  const t = useT(views);
  const c = useT(capture);
  const locale = useLocale();
  const video = useRef<HTMLVideoElement>(null);
  const webcam = useWebcam(video);
  const [guided, setGuided] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [issue, setIssue] = useState<Issue | null>(null);
  const [misses, setMisses] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(files);
  const taken = useRef<Shot[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    latest.current = files;
  }, [files]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => onBusy?.(busy), [busy, onBusy]);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const active = webcam.state === "on" || webcam.state === "starting";
  const full = files.length >= ENROLL_MAX_PHOTOS;
  const wanted = nextPose(shots);
  const complete = !wanted && files.length >= minPhotos;
  const running = guided && webcam.state === "on" && !complete && !full;

  const add = useCallback(
    (more: File[]) => {
      latest.current = [...latest.current, ...more].slice(0, ENROLL_MAX_PHOTOS);
      onChange(latest.current);
    },
    [onChange],
  );

  const check = useCallback(
    async (photo: File): Promise<Checked> => {
      const form = new FormData();
      form.set("image", photo);
      if (token) form.set("token", token);
      const response = await fetch("/api/enrollments/check", { method: "POST", body: form });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body) throw Object.assign(new Error(body?.error ?? c("checkFailed")), { status: response.status });
      return body as Checked;
    },
    [token, c],
  );

  const keep = useCallback(
    (photo: File, pose: HeadPose, label: Pose | null) => {
      taken.current = [...taken.current, { ...pose, pose: label }];
      setShots(taken.current);
      setMisses(0);
      add([photo]);
    },
    [add],
  );

  // Một khung của lượt quay theo hướng dẫn. manual: người dùng tự bấm, chỉ cần đạt chất lượng.
  const takeFrame = useCallback(
    async (manual: boolean) => {
      if (!video.current?.videoWidth) return;
      const photo = await enrollJpeg(video.current);
      const seen = await check(photo);
      if (!alive.current) return;
      setError("");
      setIssue(seen.issue);
      const target = nextPose(taken.current);
      if (seen.issue || (!seen.pose && !manual)) return setMisses((n) => n + 1);
      const pose = seen.pose ?? { yaw: 0, pitch: 0.5 };
      const match = manual ? target : matchPose(pose, taken.current, target);
      // Đủ năm tư thế mà chưa đủ số ảnh thì khung đạt nào cũng lấy.
      if (match || manual || !target) keep(photo, pose, match);
      else setMisses((n) => n + 1);
    },
    [check, keep],
  );

  useEffect(() => {
    if (!running) return;
    let stopped = false;
    void (async () => {
      while (!stopped) {
        try {
          await takeFrame(false);
        } catch (e) {
          if (stopped) return;
          setError((e as Error).message);
          const code = (e as { status?: number }).status;
          if (code === 401 || code === 403 || code === 409 || code === 410 || code === 429) return setGuided(false);
          await sleep(2000);
        }
        await sleep(500);
      }
    })();
    return () => {
      stopped = true;
    };
  }, [running, takeFrame]);

  const stopCamera = webcam.stop;
  useEffect(() => {
    if (guided && (complete || full)) stopCamera();
  }, [guided, complete, full, stopCamera]);

  function record() {
    taken.current = [];
    setShots([]);
    setIssue(null);
    setMisses(0);
    setError("");
    setStatus("");
    setGuided(true);
    void webcam.start();
  }

  async function addPhotos(picked: File[]) {
    setError("");
    const bad = picked.map((file) => imageFileError(file, locale)).find(Boolean);
    if (bad) return setError(bad);
    if (latest.current.length + picked.length > ENROLL_MAX_PHOTOS) setError(c("full", { max: ENROLL_MAX_PHOTOS }));
    setBusy(true);
    try {
      // Thu nhỏ ngay ở trình duyệt: thân request lên server có giới hạn 4 MB.
      const small: File[] = [];
      for (const file of picked.slice(0, ENROLL_MAX_PHOTOS - latest.current.length)) {
        const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
        try {
          small.push(await enrollJpeg(bitmap));
        } finally {
          bitmap.close();
        }
      }
      add(small);
    } catch {
      setError(t("photo.unreadable"));
    } finally {
      setBusy(false);
    }
  }

  async function addVideo(file: File) {
    webcam.stop();
    setGuided(false);
    setError("");
    setStatus("");
    setBusy(true);
    const good: { photo: File; pose: HeadPose }[] = [];
    const rejected = new Map<Issue, number>();
    try {
      await eachFrame(file, VIDEO_FRAMES, async (source, index, total) => {
        setStatus(c("videoProgress", { i: index + 1, n: total }));
        const photo = await enrollJpeg(source);
        const seen = await check(photo);
        if (seen.issue) rejected.set(seen.issue, (rejected.get(seen.issue) ?? 0) + 1);
        else good.push({ photo, pose: seen.pose ?? { yaw: 0, pitch: 0.5 } });
        return alive.current;
      });
      if (!alive.current) return;
      const room = ENROLL_MAX_PHOTOS - latest.current.length;
      const picked = pickFrames(good.map((g) => g.pose), Math.min(room, Math.max(minPhotos, POSES.length)));
      const photos = picked.indexes.slice(0, room).map((i) => good[i].photo);
      add(photos);
      const missing = POSES.filter((p) => !picked.poses.includes(p)).map((p) => c(`pose_${p}`));
      const worst = [...rejected].sort((a, b) => b[1] - a[1])[0]?.[0];
      setStatus(
        [
          latest.current.length >= minPhotos ? c("videoDone", { n: photos.length }) : c("videoShort", { n: photos.length }),
          latest.current.length < minPhotos && worst ? c(`issue_${worst}`) : "",
          missing.length ? c("videoMissing", { poses: missing.join(", ") }) : "",
        ].filter(Boolean).join(" "),
      );
    } catch (e) {
      setStatus("");
      setError((e as { status?: number }).status ? (e as Error).message : c("videoBad"));
    } finally {
      setBusy(false);
    }
  }

  const stop = () => {
    webcam.stop();
    setGuided(false);
  };

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <p className={`text-sm ${files.length >= minPhotos ? "text-success" : "text-muted-foreground"}`}>{c("count", { n: files.length, min: minPhotos })}</p>
      {/* Lời hướng dẫn nằm trên khung hình để luôn thấy trên điện thoại. */}
      {guided && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
          <p role="status" className="text-base font-semibold">
            {complete ? c("done") : c(wanted ? `do_${wanted}` : "do_more")}
          </p>
          <ul className="flex flex-wrap gap-1.5" aria-label={c("steps")}>
            {POSES.map((pose) => {
              const ok = shots.some((s) => s.pose === pose);
              return (
                <li
                  key={pose}
                  aria-current={pose === wanted ? "step" : undefined}
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${ok ? "border-success/40 text-success" : pose === wanted ? "border-primary font-medium" : "text-muted-foreground"}`}
                >
                  {ok && <Check className="size-3" aria-hidden />}
                  {c(`pose_${pose}`)}
                  {ok && <span className="sr-only">: {c("captured")}</span>}
                </li>
              );
            })}
          </ul>
          {!complete && issue && <p className="text-sm text-warning">{c(`issue_${issue}`)}</p>}
        </div>
      )}
      <video ref={video} muted playsInline className={active ? "max-h-[50dvh] w-full -scale-x-100 rounded-lg bg-black" : "hidden"} />

      {active ? (
        <div className="flex flex-wrap gap-2">
          {guided ? (
            misses >= STUCK && (
              <Button type="button" disabled={webcam.state !== "on" || full} onClick={() => void takeFrame(true).catch((e: Error) => setError(e.message))}>
                <Camera aria-hidden />
                {c("manual")}
              </Button>
            )
          ) : (
            <Button
              type="button"
              disabled={webcam.state !== "on" || busy || full}
              onClick={async () => {
                if (video.current?.videoWidth) add([await enrollJpeg(video.current)]);
              }}
            >
              <Camera aria-hidden />
              {t("photo.capture")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={stop}>{t("photo.stop")}</Button>
        </div>
      ) : (
        <Button type="button" size="lg" className="w-full sm:w-auto" disabled={busy || full} onClick={record}>
          <ScanFace aria-hidden />
          {c("record")}
        </Button>
      )}
      {/* Không mở được camera thì mở sẵn các cách còn lại. */}
      <details open={webcam.error ? true : undefined}>
        <summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-medium text-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:py-3">
          {c("other")}
        </summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {!active && (
            <Button type="button" variant="outline" disabled={busy || full} onClick={() => { setGuided(false); void webcam.start(); }}>
              <Camera aria-hidden />
              {t("photo.fromWebcam")}
            </Button>
          )}
          <FileButton id={inputId} label={uploadLabel} icon={Upload} accept={IMAGE_TYPES.join(",")} multiple disabled={busy || full} onPick={(picked) => void addPhotos(picked)} />
          <FileButton id={`${inputId}-video`} label={c("video")} icon={Video} accept="video/*" disabled={busy || full} aria-describedby={`${inputId}-video-hint`} onPick={([picked]) => void addVideo(picked)} />
        </div>
        <p id={`${inputId}-video-hint`} className="mt-2 text-xs text-muted-foreground">{c("videoHint")}</p>
      </details>
      {(error || webcam.error) && <p role="alert" className="text-sm text-danger">{error || webcam.error}</p>}
      {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      {busy && !status && <p role="status" className="text-sm text-muted-foreground">{c("preparing")}</p>}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-3" aria-label={t("photo.selected")}>
          {files.map((file, i) => (
            <li key={urls[i]} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[i]} alt={t("photo.alt", { n: i + 1 })} className="size-20 rounded-lg border object-cover" />
              <Button
                type="button"
                size="icon-xs"
                variant="secondary"
                className="absolute -top-2 -right-2"
                aria-label={t("photo.remove", { n: i + 1 })}
                onClick={() => onChange(files.filter((_, j) => j !== i))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
