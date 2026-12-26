# cacheprobe-cli

Probe a list of URLs for HTTP cache headers: one HEAD request per line, one JSONL
record out, so the stream pipes into jq without extra flags.

    node --experimental-strip-types src/cli.ts urls.txt --method HEAD

Each record carries the raw cache-control tokens, max-age, age, etag,
last-modified and a derived ttl in seconds. Blank lines and lines starting with
# in the url file are skipped.

Some origins reject HEAD; rerun with --method GET when that happens.

Flags: --method (HEAD or GET), --timeout ms (default 5000), --concurrency n
(1-32, default 4). Exit code 1 means at least one probe failed, 2 means bad
arguments or an unreadable file.

Tests: node --experimental-strip-types --test tests/

Source: https://github.com/erhorubovmihail/cacheprobe-cli
