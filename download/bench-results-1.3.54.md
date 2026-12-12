<!-- written by bench/run.py, do not edit by hand -->
Measured on the unpacked `avelrik-1.3.54` tarball on this machine (x86_64), best of 3
wall-clock runs with process start included. The native columns are built with the flags
`avelrik --flags` prints (`-O3 -ffp-contract=off -march=native`); the C column is
`gcc (Ubuntu 11.4.0-1ubuntu1~22.04.3) 11.4.0` on the hand-written C. Every row's output was compared to the C row's and they
matched - a row that disagreed would read `MISMATCH` here rather than a time.
Python rows marked `skipped` are the three programs whose Python run is minutes, not
seconds, so the runner leaves them out.

| program | C gcc -O3 (hand-written) | Avelrik -> C (checked) | Avelrik -> C (--unsafe) | Avelrik -> JS (node) | JavaScript (hand, node) | Python 3 |
|---|---|---|---|---|---|---|
| fib | 0.167s | 0.236s | 0.236s | 1.751s | 1.075s | 22.763s |
| sieve | 0.109s | 0.144s | 0.145s | 1.085s | 0.184s | 4.200s |
| mandel | 0.105s | 0.112s | 0.112s | 0.145s | 0.141s | 8.348s |
| matmul | 0.033s | 0.041s | 0.039s | 0.437s | 0.225s | 25.867s |
| collatz | 0.640s | 0.707s | 0.706s | 4.812s | 4.774s | 58.443s |
All outputs matched.
