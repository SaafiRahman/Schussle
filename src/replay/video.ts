// Turns the stage into a video file. Not a live recording: each frame is drawn and handed to the
// browser's own encoder in turn, so none is lost however slow the computer or long the cast.
import { OVERLAY } from '../config.ts';

const CODECS = ['avc1.64002A', 'avc1.4D402A', 'avc1.42002A']; // H.264, best first
const KEY_EVERY = 2; // seconds between full frames

export const canRender = (): boolean => typeof VideoEncoder !== 'undefined';

/** Draw `seconds` of video and return it as an MP4. null = cancelled. */
export async function renderVideo(
  canvas: HTMLCanvasElement, seconds: number, draw: (time: number, step: number) => void,
  progress: (done: number) => void, cancelled: () => boolean,
): Promise<Blob | null> {
  const { width, height, fps } = OVERLAY;
  const base = { width, height, bitrate: OVERLAY.bitrate, framerate: fps, avc: { format: 'avc' as const } };
  let config: VideoEncoderConfig | null = null;
  // Software first: graphics cards write full-range colours without saying so inside the video, and
  // then players (and TikTok) show everything too bright.
  for (const hardwareAcceleration of ['prefer-software', 'no-preference'] as const) {
    for (const codec of CODECS) {
      const c = { ...base, codec, hardwareAcceleration };
      if (!config && (await VideoEncoder.isConfigSupported(c)).supported) config = c;
    }
  }
  if (!config) throw new Error('no H.264 encoder');

  const parts: Uint8Array<ArrayBuffer>[] = [], keys: number[] = [];
  let setup: Uint8Array | null = null, failed: unknown = null, at = -1, fullRange = false;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const d = meta?.decoderConfig?.description;
      if (meta?.decoderConfig?.colorSpace?.fullRange) fullRange = true;
      if (d && !setup) setup = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice();
      if (chunk.timestamp <= at) failed ??= new Error('frames out of order'); // the file below can't hold those
      at = chunk.timestamp;
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      parts.push(data);
      if (chunk.type === 'key') keys.push(parts.length);
    },
    error: (e) => (failed ??= e),
  });
  try {
    encoder.configure(config);
    const frames = Math.round(seconds * fps);
    for (let i = 0; i < frames; i++) {
      draw(i / fps, 1 / fps);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % (KEY_EVERY * fps) === 0 });
      frame.close();
      if (i % 10 === 9) {
        progress(i / frames);
        await new Promise((r) => setTimeout(r)); // lets the page update, and Cancel work
      }
      while (encoder.encodeQueueSize > 4 && !failed) await new Promise((r) => setTimeout(r, 2));
      if (failed) throw failed;
      if (cancelled()) return null;
    }
    await encoder.flush();
    if (failed) throw failed;
    if (cancelled()) return null;
    if (!setup || parts.length !== frames) throw new Error(`${parts.length} of ${frames} frames came out`);
    return mp4(parts, keys, setup, fullRange);
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
}

// --- The MP4 file: a list of boxes, each its length, a 4-letter name and what's in it.
type Piece = number[] | Uint8Array<ArrayBufferLike>;
const u16 = (...n: number[]) => n.flatMap((v) => [(v >>> 8) & 255, v & 255]);
const u32 = (...n: number[]) => n.flatMap((v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
const str = (s: string) => [...s].map((c) => c.charCodeAt(0));
function box(name: string, ...pieces: Piece[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(8 + pieces.reduce((n, p) => n + p.length, 0));
  out.set(u32(out.length));
  out.set(str(name), 4);
  let at = 8;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function mp4(frames: Uint8Array<ArrayBuffer>[], keys: number[], setup: Uint8Array, fullRange: boolean): Blob {
  const { width, height, fps } = OVERLAY;
  const n = frames.length, scale = fps * 1000, each = 1000, length = n * each;
  const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const zeros = (k: number) => new Array<number>(k).fill(0);
  const ftyp = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41'));
  const bytes = frames.reduce((s, f) => s + f.length, 0);
  const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), zeros(32), u16(24, 0xffff), box('avcC', setup),
    box('colr', str('nclx'), u16(1, 13, 1), [fullRange ? 128 : 0])); // how to read the colours: BT.709, sRGB
  const stbl = box('stbl',
    box('stsd', u32(0, 1), avc1),
    box('stts', u32(0, 1, n, each)),
    box('stss', u32(0, keys.length, ...keys)),
    box('stsc', u32(0, 1, 1, n, 1)), // all frames in one run …
    box('stsz', u32(0, 0, n), u32(...frames.map((f) => f.length))),
    box('stco', u32(0, 1, ftyp.length + 8))); // … right at the start of mdat
  const minf = box('minf', box('vmhd', u32(1, 0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))), stbl);
  const mdia = box('mdia',
    box('mdhd', u32(0, 0, 0, scale, length), u16(0x55c4, 0)),
    box('hdlr', u32(0, 0), str('vide'), zeros(12), str('Video\0')), minf);
  const trak = box('trak',
    box('tkhd', u32(3, 0, 0, 1, 0, length, 0, 0), u16(0, 0, 0, 0), matrix, u32(width * 65536, height * 65536)), mdia);
  const moov = box('moov',
    box('mvhd', u32(0, 0, 0, scale, length, 0x10000), u16(0x100, 0), zeros(8), matrix, zeros(24), u32(2)), trak);
  return new Blob([ftyp, new Uint8Array([...u32(bytes + 8), ...str('mdat')]), ...frames, moov], { type: 'video/mp4' });
}
