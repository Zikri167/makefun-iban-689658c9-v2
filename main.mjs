// Bulk IBAN checksum validator.
//
// Reads the single file in /input and writes one "CC VALID" or
// "CC INVALID" line per input line to the matching file in /output,
// where CC is the line's first two non-space characters uppercased
// (or "XX" when they are not both ASCII letters). A line is valid
// when, after removing spaces and uppercasing, it is 15-34 characters
// of the form [A-Z]{2}[0-9]{2}[A-Z0-9]+ and the number formed by
// moving the first four characters to the end and expanding letters
// to 10-35 is 1 mod 97.
//
// How it runs fast:
// - One pass over the raw input bytes; no strings, no per-line
//   allocation. Everything hot is a local variable in main().
// - A 256-entry table folds letter case and maps each byte to its
//   checksum value (digits 0-9, letters 10-35, sentinels for space,
//   newline and everything else) and to the multiplier that value
//   needs in the mod-97 recurrence (10 for a digit, 100 for a
//   letter, because a letter expands to two decimal digits).
// - The head (country + check digits) is checked arithmetically and
//   folded into the remainder only at the end of the line, since the
//   checksum moves it behind the body. It expands to exactly six
//   decimal digits, so folding it in is one multiply-add.
// - The remainder is reduced mod 97 only once it passes 9e13. Below
//   that, one more multiply by 100 stays under 2^53, so every step
//   is exact integer arithmetic in a double and divisions are rare.
// - A line already known to be invalid (bad character, or a 35th
//   non-space character) is skipped with Buffer's native newline
//   search instead of scanning the rest byte by byte.
// - Output goes into one preallocated buffer with a single write,
//   through one small emit helper; keeping main() compact also
//   keeps its JIT compilation cheap.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

function main() {
  const name = readdirSync('/input')[0];
  let buf = readFileSync('/input/' + name);
  // The spec guarantees a trailing newline; add one if it is missing
  // so the scan can rely on every line ending with byte 10.
  if (buf.length > 0 && buf[buf.length - 1] !== 10)
    buf = Buffer.concat([buf, Buffer.from([10])]);
  const n = buf.length;

  // value[b]: checksum value of byte b, -1 space, -2 newline, -3 other.
  // mult[b]: 10 for digits, 100 for letters.
  const value = new Int8Array(256).fill(-3);
  const mult = new Uint8Array(256);
  for (let d = 0; d <= 9; d++) {
    value[48 + d] = d;
    mult[48 + d] = 10;
  }
  for (let l = 0; l < 26; l++) {
    value[65 + l] = 10 + l; // A-Z
    value[97 + l] = 10 + l; // a-z
    mult[65 + l] = 100;
    mult[97 + l] = 100;
  }
  value[32] = -1;
  value[10] = -2;

  // Every input line is at least its newline byte and produces at
  // most 11 output bytes ("XX INVALID\n"), so this cannot overflow.
  // allocUnsafe avoids zeroing pages that may never be touched, and
  // the Uint8Array view stores faster than the Buffer itself.
  const alloc = Buffer.allocUnsafe(n * 11);
  const out = new Uint8Array(alloc.buffer, alloc.byteOffset, alloc.length);

  // Write "CC VALID\n" or "CC INVALID\n" at o; return the new offset.
  const emitLine = (out, o, cc0, cc1, valid) => {
    out[o] = cc0;
    out[o + 1] = cc1;
    out[o + 2] = 32; // space
    if (valid) {
      out[o + 3] = 86; // V
      out[o + 4] = 65; // A
      out[o + 5] = 76; // L
      out[o + 6] = 73; // I
      out[o + 7] = 68; // D
      out[o + 8] = 10;
      return o + 9;
    }
    out[o + 3] = 73; // I
    out[o + 4] = 78; // N
    out[o + 5] = 86; // V
    out[o + 6] = 65; // A
    out[o + 7] = 76; // L
    out[o + 8] = 73; // I
    out[o + 9] = 68; // D
    out[o + 10] = 10;
    return o + 11;
  };

  let o = 0;
  let i = 0;

  while (i < n) {
    // First non-space byte must be an ASCII letter. (b | 32) folds
    // A-Z onto a-z; bytes that fold outside a-z are not letters.
    // Note bytes >= 128 (UTF-8 lead/continuation) never fold into
    // a-z, so non-ASCII characters are rejected here as required.
    let b = buf[i];
    while (b === 32) b = buf[++i];
    let a = (b | 32) - 97;
    if (a < 0 || a >= 26) {
      o = emitLine(out, o, 88, 88, false); // "XX INVALID"
      // skip to next line
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    const cc0 = b & 0xdf; // uppercase letter byte
    const head0 = a + 10; // checksum value 10-35

    // Second non-space byte must also be an ASCII letter.
    b = buf[++i];
    while (b === 32) b = buf[++i];
    a = (b | 32) - 97;
    if (a < 0 || a >= 26) {
      o = emitLine(out, o, 88, 88, false);
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    const cc1 = b & 0xdf;
    const head1 = a + 10;

    // Next two non-space bytes must be the check digits.
    b = buf[++i];
    while (b === 32) b = buf[++i];
    const check0 = b - 48;
    if (check0 < 0 || check0 > 9) {
      o = emitLine(out, o, cc0, cc1, false);
      // skip to next line
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    b = buf[++i];
    while (b === 32) b = buf[++i];
    const check1 = b - 48;
    if (check1 < 0 || check1 > 9) {
      o = emitLine(out, o, cc0, cc1, false);
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    i++;

    // Head expanded to six decimal digits, folded in after the body.
    const head = ((head0 * 100 + head1) * 10 + check0) * 10 + check1;

    // Body: letters, digits and spaces until the newline. Length
    // counts non-space characters only and must end up in 15..34;
    // a 35th one (or any other byte) makes the line invalid at once.
    let count = 4;
    let rem = 0;
    let bad = false;
    for (;;) {
      const byte = buf[i];
      const v = value[byte];
      if (v >= 0) {
        rem = rem * mult[byte] + v;
        if (rem > 9e13) rem %= 97;
        if (++count > 34) { bad = true; break; }
        i++;
      } else if (v === -1) {
        i++; // space
      } else if (v === -2) {
        i++; // newline: end of line
        break;
      } else {
        bad = true;
        break;
      }
    }
    if (bad) {
      o = emitLine(out, o, cc0, cc1, false);
      const j = buf.indexOf(10, i);
      i = j < 0 ? n : j + 1;
      continue;
    }

    const valid = count >= 15 && ((rem % 97) * 1000000 + head) % 97 === 1;
    o = emitLine(out, o, cc0, cc1, valid);
  }

  writeFileSync('/output/' + name.slice(0, -3) + '.out', out.subarray(0, o));
}

main();
