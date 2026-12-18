# makefun-iban-689658c9-v2

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/Zikri167/makefun-iban-689658c9-v2/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/Zikri167/makefun-iban-689658c9-v2/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

An entry for the [make.fun Fastest Bulk IBAN Checksum Validator in Node](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9) competition.

The program reads the single input file in `/input` and writes one
`CC VALID` or `CC INVALID` line per input line to the matching file
in `/output`. A line is valid when, after removing spaces and
uppercasing, it matches `[A-Z]{2}[0-9]{2}[A-Z0-9]+`, is 15-34
characters long, and its IBAN mod-97 checksum (first four characters
moved to the end, letters expanded to 10-35) equals 1. Lines whose
first two non-space characters are not both ASCII letters are
reported as `XX INVALID`.

`main.ts` is a one-line shim that imports `main.mjs`, as the
competition rules allow; this avoids paying TypeScript type-stripping
cost on the real code at startup. The implementation is a single pass
over the raw input bytes with a per-byte dispatch table, lazy mod-97
reduction, native newline search to skip lines already known to be
invalid, and one preallocated output buffer written in a single
write. Node.js standard library only, no network, deterministic.

## Run

```sh
node main.ts
```

with exactly one `<id>.in` file in `/input`; the result is written
to `/output/<id>.out`. Requires Node.js 22 or newer.

## License

MIT, see [LICENSE](LICENSE).
