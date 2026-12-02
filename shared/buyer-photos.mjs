export const buyerPhotoPrefix = "data:image/jpeg;base64,";
export const maxBuyerPhotos = 60;
export const maxBuyerPhotoChars = 200_000;
const maxJpegChars = 32_000; // 24,000 decoded bytes
export const buyerPhotoLimit = "Use a smaller collection or turn off Include product photos. All thumbnails must fit the photo limit.";

export function buyerPhotoRefs(photos) {
  const refs = [...new Set(photos)];
  if (!refs.length || refs.some(ref => !/^\/api\/photos\/[0-9a-f]{64}$/.test(ref)))
    throw Error("Every verified size needs a saved product photo. Add the missing photos or turn off Include product photos.");
  if (refs.length > maxBuyerPhotos) throw Error(buyerPhotoLimit);
  return refs;
}

// Check canonical base64 and JPEG framing. Drop application and comment
// segments so metadata such as EXIF is never copied into the snapshot.
export function sanitizeBuyerJpeg(value) {
  if (typeof value !== "string" || value.length > maxJpegChars || value.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const bytes = atob(value);
  if (btoa(bytes) !== value || !bytes.startsWith("\xff\xd8")) return null;
  const byte = index => bytes.charCodeAt(index);
  const word = index => byte(index) * 256 + byte(index + 1);
  const parts = [bytes.slice(0, 2)];
  let frame = false;
  let scans = 0;
  let pos = 2;
  while (pos < bytes.length && byte(pos) === 0xff) {
    const marker = byte(pos + 1);
    if (marker === 0xd9) {
      return frame && scans && pos + 2 === bytes.length
        ? btoa(parts.join("") + "\xff\xd9") : null;
    }
    const length = word(pos + 2);
    const end = pos + 2 + length;
    if (!(length >= 2 && end <= bytes.length)) return null;
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      pos = end;
      continue;
    }
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (frame || length < 11 || byte(pos + 4) !== 8 ||
          length !== 8 + 3 * byte(pos + 9) ||
          ![word(pos + 5), word(pos + 7)].every(size => size >= 1 && size <= 320)) return null;
      frame = true;
    } else if (![0xc4, 0xdb, 0xdd, 0xda].includes(marker)) return null;
    if (marker === 0xda && (!frame || length < 8 || length !== 6 + 2 * byte(pos + 4))) return null;
    parts.push(bytes.slice(pos, end));
    pos = end;
    if (marker !== 0xda) continue;
    scans++;
    // Entropy data escapes FF as FF00 and may contain restart markers.
    for (;;) {
      pos = bytes.indexOf("\xff", pos);
      if (pos < 0) return null;
      const next = byte(pos + 1);
      if (next !== 0 && !(next >= 0xd0 && next <= 0xd7)) break;
      pos += 2;
    }
    if (pos === end) return null;
    parts.push(bytes.slice(end, pos));
  }
  return null;
}
