// Guessing when a photograph was taken from the clues a family leaves behind: camera metadata,
// file names written by phones and cameras, and folder names written by people.
// Every guess says where it came from, so the interface can be honest about it.

import { fromExif, isValid, fold } from './edtf.js';

const THIS_YEAR = new Date().getFullYear();
const plausible = (y) => y >= 1839 && y <= THIS_YEAR + 1; // photography was invented in 1839

const SCANNER = /epson|canoscan|canon\s*scan|plustek|scanjet|hp\s*scan|perfection|scansnap|fujitsu|brother|xerox|scanner|photoscan|reflecta|wolverine|kodak\s*scan|doxie|opticfilm/i;

/** Was this file produced by a scanner (so its EXIF date is the scan date, not the photo date)? */
export function isScanner(make, model, software) {
  return SCANNER.test(`${make || ''} ${model || ''} ${software || ''}`);
}

// Phone and camera naming conventions that encode the capture time.
const FILE_PATTERNS = [
  // IMG_20120814_093011, PXL_20210305_101010123, VID_..., 20120814_093011, Screenshot_20190814-...
  /(?:^|[^\d])((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[_\-T ]?(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?!\d)/,
  // WhatsApp Image 2019-08-14 at 09.30.11 · 2012-08-14 09.30.11 · 2012-08-14_09-30-11
  /(?:^|[^\d])((?:19|20)\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:[ _](?:at )?\d{2}[.\-:]\d{2})/i,
  // IMG-20190814-WA0001 (WhatsApp on Android)
  /(?:^|[^\d])((?:19|20)\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-WA\d+/i,
];

function fromFileName(name) {
  for (const re of FILE_PATTERNS) {
    const m = re.exec(name);
    if (m && plausible(Number(m[1]))) {
      const edtf = `${m[1]}-${m[2]}-${m[3]}`;
      if (isValid(edtf)) return edtf;
    }
  }
  return null;
}

// Folder names written by people: "2019", "2019-08 Da Lat", "Tet 1998", "Album 1962",
// "1960s", "196x", "Thap nien 60", "Anh cu 199x", "Nam 1975", "1958-1962".
function fromFolderName(raw) {
  const s = fold(raw).replace(/[_]+/g, ' ');
  let m;
  // Camera-made folders such as "100CANON", "DCIM" or "101_PANA" carry no date.
  if (/^(dcim|\d{3}[a-z_]{2,})$/i.test(s.trim())) return null;
  if ((m = /(?:^|[^\d])((?:18|19|20)\d{2})\s*[-–]\s*((?:18|19|20)\d{2})(?!\d)/.exec(s))) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (plausible(a) && plausible(b) && b > a) return { edtf: `${a}/${b}`, confidence: 'medium' };
  }
  if ((m = /(?:^|[^\d])((?:18|19|20)\d{2})[-. ](0[1-9]|1[0-2])(?:[-. ](0[1-9]|[12]\d|3[01]))?(?![\d])/.exec(s))) {
    if (plausible(Number(m[1]))) {
      return { edtf: m[3] ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`, confidence: 'medium' };
    }
  }
  if ((m = /\btet\s+((?:19|20)\d{2})(?!\d)/.exec(s)) && plausible(Number(m[1]))) {
    return { edtf: `${m[1]}-01/${m[1]}-02`, confidence: 'medium' };
  }
  if ((m = /(?:^|[^\d])((?:18|19|20)\d)0\s*'?s\b/.exec(s)) || (m = /(?:^|[^\d])((?:18|19|20)\d)x\b/.exec(s))) {
    return { edtf: `${m[1]}X`, confidence: 'low' };
  }
  if ((m = /\b(?:thap nien|nhung nam)\s+(?:19)?([1-9])0\b/.exec(s))) return { edtf: `19${m[1]}X`, confidence: 'low' };
  if ((m = /(?:^|[^\d])((?:18|19|20)\d{2})(?!\d)/.exec(s)) && plausible(Number(m[1]))) {
    return { edtf: m[1], confidence: 'medium' };
  }
  return null;
}

/**
 * Infer a date for a photo.
 * @param {{relPath:string, exif?:{taken?:string, make?:string, model?:string, software?:string}}} input
 *   relPath uses forward slashes, relative to the photo source.
 * @returns {{edtf:string, source:'camera'|'filename'|'folder', confidence:'high'|'medium'|'low',
 *            time?:string, clue?:string, scanner:boolean} | {edtf:null, scanner:boolean}}
 */
export function inferDate({ relPath, exif = {} }) {
  const scanner = isScanner(exif.make, exif.model, exif.software);
  const taken = fromExif(exif.taken);
  if (taken && !scanner && plausible(Number(taken.edtf.slice(0, 4)))) {
    return { edtf: taken.edtf, time: taken.time, source: 'camera', confidence: 'high', scanner };
  }
  const parts = relPath.split('/');
  const name = parts.pop() || '';
  const fileDate = fromFileName(name);
  if (fileDate) return { edtf: fileDate, source: 'filename', confidence: 'high', clue: name, scanner };
  for (let i = parts.length - 1; i >= 0; i--) {
    const g = fromFolderName(parts[i]);
    // "Scans 2021" names the year of scanning, not of the photograph: ignore it for scans.
    if (g && scanner && taken && g.edtf.slice(0, 4) === taken.edtf.slice(0, 4)) continue;
    if (g) return { ...g, source: 'folder', clue: parts[i], scanner };
  }
  return { edtf: null, scanner };
}

export { fromFolderName, fromFileName };
