import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import {
  ChevronDown,
  Maximize,
  MessageSquare,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { create } from "zustand";
import { toast } from "sonner";
import { fileUrl, thumbUrl } from "@/lib/api";
import { playbackClock as clock } from "@/lib/format";
import { prefs } from "@/lib/store";
import { Button } from "./ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import "./VideoPlayer.css";

const rates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const savedSpeed = prefs.get<number>("videoSpeed", 1);
const useSpeed = create<number>(() => (rates.includes(savedSpeed) ? savedSpeed : 1));

type Props = {
  id: string;
  media: RefObject<HTMLVideoElement | null>;
  detail?: boolean;
  autoPlay?: boolean;
  onComment?: (at: number) => void;
  onReady?: () => void;
  onRemember?: () => void;
  onSync?: () => void;
};

export function VideoPlayer({ id, media, detail, autoPlay, onComment, onReady, onRemember, onSync }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [buffer, setBuffer] = useState(0);
  const [hover, setHover] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [volume, setVolume] = useState(1);
  const [full, setFull] = useState(false);
  const [error, setError] = useState(false);
  const speed = useSpeed();

  useLayoutEffect(() => {
    const video = media.current!;
    video.defaultPlaybackRate = speed;
    video.playbackRate = speed;
  }, [media, speed]);

  useEffect(() => {
    const update = () => setFull(document.fullscreenElement === frame.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  function toggle() {
    const video = media.current!;
    if (!video.paused) return video.pause();
    if (video.error) video.load();
    void video.play().catch((e) => {
      if (e.name !== "AbortError") toast.error("Couldn’t play this video.");
    });
  }
  async function fullscreen() {
    const video = media.current as HTMLVideoElement & { webkitEnterFullscreen?: () => void };
    try {
      if (full) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await frame.current!.requestFullscreen();
      else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else toast("Fullscreen is unavailable here.");
    } catch {
      toast.error("Couldn’t change fullscreen mode.");
    }
  }
  function updateTime() {
    const video = media.current!;
    setTime(video.currentTime);
    const ranges = video.buffered;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= video.currentTime && video.currentTime <= ranges.end(i)) {
        setBuffer(ranges.end(i));
        return;
      }
    }
    setBuffer(0);
  }
  async function commentAt(at: number) {
    const video = media.current!;
    video.pause();
    if (video.currentTime !== at) video.currentTime = at;
    setHover(undefined);
    // The composer lives outside the fullscreen element.
    if (document.fullscreenElement === frame.current) await document.exitFullscreen();
    if (media.current === video) onComment?.(at);
  }
  const progress = duration ? (time / duration) * 100 : 0;
  const previewTime = hover ?? time;
  const playLabel = error ? "Retry video" : playing ? "Pause" : "Play";
  const fullLabel = full ? "Exit fullscreen" : "Fullscreen";
  const muteLabel = volume ? "Mute" : "Unmute";
  return (
    <div
      ref={frame}
      className="video-player"
      data-detail={detail}
      role="group"
      aria-label="Video player"
      onKeyDown={(e) => {
        if (e.ctrlKey || e.altKey || e.metaKey || (e.target as HTMLElement).closest("input,[role=menu]"))
          return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          media.current!.currentTime = Math.max(
            0,
            Math.min(duration, time + (e.key === "ArrowRight" ? 5 : -5)),
          );
        } else if ((e.key === " " || e.key === "Enter") && e.target === media.current) toggle();
        else if (e.key.toLowerCase() === "f") void fullscreen();
        else if (e.key.toLowerCase() === "m") media.current!.muted = !media.current!.muted;
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <video
        ref={media}
        playsInline
        autoPlay={autoPlay}
        loop={loop}
        preload="metadata"
        aria-label="Video"
        tabIndex={0}
        src={fileUrl(id)}
        poster={thumbUrl(id)}
        onClick={toggle}
        onDoubleClick={fullscreen}
        onLoadedMetadata={() => {
          setError(false);
          onReady?.();
          updateTime();
        }}
        onDurationChange={(e) =>
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
        }
        onTimeUpdate={() => {
          updateTime();
          onSync?.();
        }}
        onProgress={updateTime}
        onSeeked={() => {
          updateTime();
          onRemember?.();
          onSync?.();
        }}
        onPlay={() => {
          setPlaying(true);
          onSync?.();
        }}
        onPause={() => {
          setPlaying(false);
          onRemember?.();
          onSync?.();
        }}
        onRateChange={onSync}
        onVolumeChange={(e) => setVolume(e.currentTarget.muted ? 0 : e.currentTarget.volume)}
        onError={() => {
          setError(true);
          setPlaying(false);
        }}
      />
      <div className="video-controls">
        <Button variant="ghost" size="icon" aria-label={playLabel} title={playLabel} onClick={toggle}>
          {error ? <RotateCcw /> : playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </Button>
        <span className="video-time">{error ? "Unavailable" : clock(time)}</span>
        <div className="video-seek" onPointerLeave={() => setHover(undefined)}>
          <div className="video-track">
            <div
              className="video-buffer"
              style={{ width: (duration ? (buffer / duration) * 100 : 0) + "%" }}
            />
            <div className="video-played" style={{ width: progress + "%" }} />
          </div>
          {hover != null && duration > 0 && (
            <div className="video-hint" style={{ left: `clamp(60px, ${(hover / duration) * 100}%, 100% - 60px)` }}>
              {onComment ? (
                <button
                  type="button"
                  aria-label={`Comment at ${clock(previewTime, true)}`}
                  title="Comment at this time"
                  onClick={() => void commentAt(previewTime)}
                >
                  <MessageSquare className="size-3.5" /> {clock(previewTime, true)}
                </button>
              ) : (
                <span>{clock(previewTime, true)}</span>
              )}
            </div>
          )}
          <input
            type="range"
            aria-label="Seek"
            aria-valuetext={clock(time) + " of " + clock(duration)}
            min={0}
            max={duration || 1}
            disabled={!duration}
            step="any"
            value={time}
            onPointerMove={(e) => {
              if (e.pointerType === "touch") return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              // Snap to the actual paused frame when hovering the playhead.
              setHover(!playing && Math.abs(x - progress / 100) * rect.width < 6 ? time : x * duration);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                media.current!.currentTime = Math.max(
                  0,
                  Math.min(duration, time + (e.key === "ArrowRight" ? 1 : -1)),
                );
              }
            }}
            onChange={(e) => {
              const t = e.target.valueAsNumber;
              media.current!.currentTime = t;
              setTime(t);
            }}
          />
        </div>
        <span className="video-time video-duration text-muted-foreground">
          {duration ? clock(duration) : "–:––"}
        </span>
        {onComment && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Comment at current time"
            title={`Comment at ${clock(time)}`}
            disabled={!duration}
            onClick={() => void commentAt(media.current!.currentTime)}
          >
            <MessageSquare />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label={muteLabel}
          title={muteLabel}
          onClick={() => {
            const video = media.current!;
            if (!video.volume) video.volume = 1;
            video.muted = volume > 0;
          }}
        >
          {volume ? <Volume2 /> : <VolumeX />}
        </Button>
        <input
          className="video-volume"
          type="range"
          aria-label="Volume"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          style={{ backgroundSize: volume * 100 + "% 2px, 100% 2px" }}
          onChange={(e) => {
            media.current!.muted = false;
            media.current!.volume = e.target.valueAsNumber;
          }}
        />
        <Button
          variant="ghost"
          size="icon"
          title="Loop"
          aria-label="Loop"
          aria-pressed={loop}
          onClick={() => setLoop(!loop)}
        >
          <Repeat />
        </Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 px-1.5 font-mono text-xs"
              aria-label={`Playback speed, ${speed}×`}
              title="Playback speed"
            >
              {speed}× <ChevronDown className="size-3" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" container={full ? frame.current : undefined}>
            <DropdownMenuLabel>Playback speed</DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={String(speed)}
              onValueChange={(value) => {
                prefs.set("videoSpeed", Number(value));
                useSpeed.setState(Number(value));
              }}
            >
              {rates.map((rate) => (
                <DropdownMenuRadioItem key={rate} value={String(rate)}>
                  {rate}×
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon" title={fullLabel} aria-label={fullLabel} onClick={fullscreen}>
          {full ? <Minimize /> : <Maximize />}
        </Button>
      </div>
    </div>
  );
}
