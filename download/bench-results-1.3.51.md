<!-- written by bench/run.py, do not edit by hand -->
Measured on the unpacked `avelrik-1.3.51` tarball on this machine (x86_64), best of 3
wall-clock runs with process start included. The native columns are built with the flags
`avelrik --flags` prints (`-O3 -ffp-contract=off -march=native`); the C column is
`gcc (Ubuntu 11.4.0-1ubuntu1~22.04.3) 11.4.0` on the hand-written C. Every row's output was compared to the C row's and they
matched - a row that disagreed would read `MISMATCH` here rather than a time.
Python rows marked `skipped` are the three programs whose Python run is minutes, not
seconds, so the runner leaves them out.

| program | C gcc -O3 (hand-written) | Avelrik -> C (checked) | Avelrik -> C (--unsafe) | Avelrik -> JS (node) | JavaScript (hand, node) | Python 3 |
|---|---|---|---|---|---|---|
| fib | 0.130s | 0.178s | 0.177s | 1.438s | 0.786s | skipped |
| sieve | 0.093s | 0.110s | 0.107s | 0.758s | 0.152s | skipped |
| mandel | 0.066s | 0.075s | 0.075s | 0.095s | 0.090s | 5.972s |
| matmul | 0.020s | 0.025s | 0.025s | 0.351s | 0.182s | 16.562s |
| collatz | 0.627s | 0.616s | 0.618s | 4.307s | 4.241s | skipped |
All outputs matched.
