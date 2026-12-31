// Looks for a generator's own marks inside an image file. Returns a reason, or null.
// Content Credentials are read, not cryptographically verified.
const dec = new TextDecoder('latin1');
export function readMetadata(bytes) {
  const s = dec.decode(bytes);
  if (/[tT]rainedAlgorithmicMedia/.test(s)) return 'Marked as AI in its Content Credentials';
  const png = bytes[0] === 0x89 && bytes[1] === 0x50;
  const head = png ? pngText(bytes) : s.slice(0, 200000);
  if (/\bSteps: \d+[\s\S]{0,400}\b(?:Sampler|CFG scale|Seed): /.test(head) ||
      /"class_type"\s*:\s*"(?:KSampler|CheckpointLoader)/.test(head) ||
      /invokeai_metadata|sd-metadata/.test(head) ||
      /\bSoftware\0(?:NovelAI)/.test(head)) return 'Image generator settings found in the file';
  // EXIF stores this comment as UTF-16, so drop the zero bytes and look again.
  if (!png && /S\0t\0e\0p\0s\0:\0/.test(head) && /Steps: \d+[\s\S]{0,400}(?:Sampler|CFG scale|Seed): /.test(head.replace(/\0/g, ''))) return 'Image generator settings found in the file';
  return null;
}
function pngText(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let out = '';                    // capped, so a crafted file cannot stall the search
  for (let p = 8; p + 12 <= b.length && out.length < 600000;) {
    const len = v.getUint32(p), type = dec.decode(b.subarray(p + 4, p + 8));
    if (type === 'tEXt' || type === 'iTXt' || type === 'eXIf') out += dec.decode(b.subarray(p + 8, p + 8 + Math.min(len, 200000))) + '\n';
    p += 12 + len;
  }
  return out;
}
