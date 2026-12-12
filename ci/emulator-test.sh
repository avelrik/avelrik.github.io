#!/usr/bin/env bash
# Runs on the emulator. Installs the built APK, drives the real screens, saves screenshots.
# With NUFENA_OWNER_KEY set it also signs in, asks one question and proves the session
# survives a restart. Without it, it proves install, launch, input and the real server's answer
# to a wrong key, and says plainly that sign-in itself was not exercised.
set -uxo pipefail
APK="${1:?apk}"; OUT="${2:-shots}"; PKG=ai.nufena.app
mkdir -p "$OUT"
shot(){ adb exec-out screencap -p > "$OUT/$1.png"; }
dump(){ adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" >/dev/null 2>&1; }
center(){ # resource-id suffix -> "x y"
  python3 - "$1" "$OUT/ui.xml" <<'PY'
import re,sys,xml.etree.ElementTree as ET
rid,path=sys.argv[1],sys.argv[2]
for n in ET.parse(path).iter('node'):
    if n.get('resource-id','').endswith(':id/'+rid):
        x1,y1,x2,y2=map(int,re.findall(r'\d+',n.get('bounds')))
        print((x1+x2)//2,(y1+y2)//2); break
PY
}
has(){ dump; grep -q "$1" "$OUT/ui.xml"; }
tap(){ dump; read -r x y < <(center "$1"); [ -n "${x:-}" ] || { echo "no element $1"; return 1; }; adb shell input tap "$x" "$y"; }
waitfor(){ for i in $(seq 1 "$2"); do has "$1" && return 0; sleep 2; done; return 1; }

adb shell settings put global window_animation_scale 0
adb install -r "$APK"
adb shell pm clear "$PKG" >/dev/null 2>&1
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 6; shot 01-launch
FAIL=0
has "Sign in with key" && echo "ASSERT ok: sign-in screen drawn natively" || { echo "ASSERT FAIL: sign-in screen"; FAIL=1; }
adb shell dumpsys window | grep -E 'mCurrentFocus' || true

if [ -n "${NUFENA_OWNER_KEY:-}" ]; then
  tap keyIn; sleep 1
  adb shell input text "$NUFENA_OWNER_KEY"; sleep 1
  tap keyBtn
  waitfor "Hello" 20 && echo "ASSERT ok: signed in" || { echo "ASSERT FAIL: sign in"; FAIL=1; }
  sleep 4; shot 02-signed-in
  tap input; sleep 1
  adb shell input text "Reply%swith%sthe%sword%sPONG%sand%snothing%selse."; sleep 1
  shot 03-question-typed
  tap sendBtn
  waitfor "PONG" 40 && echo "ASSERT ok: answer arrived" || { echo "ASSERT FAIL: answer"; FAIL=1; }
  sleep 3; shot 04-answer
  adb shell am force-stop "$PKG"
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
  sleep 6; shot 05-after-restart
  has "Sign in with key" && { echo "ASSERT FAIL: asked to sign in again after restart"; FAIL=1; } || echo "ASSERT ok: still signed in after restart"
else
  tap keyIn; sleep 1
  adb shell input text "wrong-key-for-testing"; sleep 1
  shot 02-input-accepted
  tap keyBtn
  waitfor "not accepted" 15 && echo "ASSERT ok: server answered the wrong key" || { echo "ASSERT FAIL: no server answer"; FAIL=1; }
  sleep 2; shot 03-server-answer
  echo "NOTE: sign-in with a real key was NOT exercised in this run"
fi
dump
exit $FAIL
