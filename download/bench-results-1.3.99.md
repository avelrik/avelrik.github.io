<!-- written by bench/run.py, do not edit by hand -->
Measured on the unpacked `avelrik-1.3.99` tarball on this machine (x86_64), best of 3
wall-clock runs with process start included. The native columns are built with the flags
`avelrik --flags` prints (`-O3 -ffp-contract=off -march=native`); the C column is
`gcc (Ubuntu 11.4.0-1ubuntu1~22.04.3) 11.4.0` on the hand-written C. Every row's output was compared to the C row's and they
matched - a row that disagreed would read `MISMATCH` here rather than a time.
Python rows marked `skipped` are the three programs whose Python run is minutes, not
seconds, so the runner leaves them out.

| program | C gcc -O3 (hand-written) | Avelrik -> C (checked) | Avelrik -> C (--unsafe) | Avelrik -> JS (node) | JavaScript (hand, node) | Python 3 |
|---|---|---|---|---|---|---|
| fib | 0.132s | 0.182s | 0.182s | 1.448s | 0.795s | skipped |
| sieve | 0.103s | 0.119s | 0.116s | 0.836s | 0.173s | skipped |
| mandel | 0.066s | 0.075s | 0.075s | 0.094s | 0.090s | 6.060s |
| matmul | 0.022s | 0.029s | 0.029s | 0.358s | 0.189s | 18.255s |
| collatz | 0.637s | 0.620s | 0.618s | 4.368s | 4.280s | skipped |
All outputs matched.
