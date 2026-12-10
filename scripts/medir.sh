#!/usr/bin/env bash
# bash scripts/medir.sh <carpeta> <id> [id…]  — compila y mide con proyectos de verdad.
cd "$(dirname "$0")/.." || exit 1
M="$1"; shift; mkdir -p "$M"; rm -f "$M/medir.log" "$M/fin"
npm run build > "$M/build.txt" 2>&1 || { tail -20 "$M/build.txt"; exit 1; }
node scripts/medir-real-armar.mjs || exit 1
timeout 580 node_modules/electron/dist/electron.exe out/medir/real.js "$M" "$@" > "$M/salida.txt" 2>&1
codigo=$?
echo "codigo $codigo"; cat "$M/medir.log"
exit $codigo
