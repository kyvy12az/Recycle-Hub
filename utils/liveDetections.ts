export type Detection = {
  class_id: number;
  label: string;
  confidence: number;
  box: { x1: number; y1: number; x2: number; y2: number };
};

export type VisibleDetection = Detection & { id: number };
export type PreviewCrop = { x: number; y: number };

export function projectDetection(item: VisibleDetection, crop: PreviewCrop): VisibleDetection[] {
  const project = (point: number, visible: number) =>
    Math.max(0, Math.min(1, (point - 0.5) / visible + 0.5));
  const box = {
    x1: project(item.box.x1, crop.x),
    y1: project(item.box.y1, crop.y),
    x2: project(item.box.x2, crop.x),
    y2: project(item.box.y2, crop.y),
  };
  return box.x2 > box.x1 && box.y2 > box.y1 ? [{ ...item, box }] : [];
}

function overlap(a: Detection["box"], b: Detection["box"]) {
  const intersection = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) *
    Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const union = (a.x2 - a.x1) * (a.y2 - a.y1) +
    (b.x2 - b.x1) * (b.y2 - b.y1) - intersection;
  return intersection > 0 ? intersection / union : 0;
}

type Track = {
  id: number;
  latest: Detection;
  displayed: Detection;
  pendingClass?: number;
  missed: number;
};

export function createDetectionTracker() {
  let tracks: Track[] = [];
  let nextId = 0;
  let lastFrame = 0;

  return {
    update(frame: number, detections: Detection[]): VisibleDetection[] | undefined {
      if (frame <= lastFrame) return undefined;
      lastFrame = frame;
      const matches = detections.flatMap((detection, index) => tracks.map(track => ({
        track, index, score: overlap(track.latest.box, detection.box),
      }))).filter(match => match.score >= 0.30).sort((a, b) => b.score - a.score);
      const assigned = new Map<number, Track>();
      const used = new Set<Track>();
      for (const { track, index, score } of matches) {
        if (used.has(track) || assigned.has(index)) continue;
        const ambiguous = matches.some(other =>
          ((other.track === track && other.index !== index) ||
            (other.track !== track && other.index === index)) &&
          Math.abs(other.score - score) < 0.08,
        );
        if (ambiguous) continue;
        used.add(track);
        assigned.set(index, track);
      }

      const visible = detections.map((detection, index) => {
        const track = assigned.get(index);
        if (!track) {
          return { id: nextId++, latest: detection, displayed: detection, missed: 0 };
        }
        const confirmed = detection.class_id === track.displayed.class_id ||
          detection.class_id === track.pendingClass;
        return {
          id: track.id,
          latest: detection,
          displayed: confirmed ? detection : track.displayed,
          pendingClass: confirmed ? undefined : detection.class_id,
          missed: 0,
        };
      });

      const brieflyMissing = tracks
        .filter(track => !used.has(track) && track.missed === 0)
        .map(track => ({ ...track, missed: 1, pendingClass: undefined }));
      tracks = [...visible, ...brieflyMissing];
      return visible.map(track => ({ ...track.displayed, id: track.id }));
    },
  };
}
