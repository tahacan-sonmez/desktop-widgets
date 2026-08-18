#!/bin/sh
# Uygulama menüsüne ve oturum açılışına kaydeder.
# Projeyi olduğu yerde bırakır — kaydın Exec yolu bu dizini gösterir.
#
#   ./install.sh            kur
#   ./install.sh --uninstall  kaldır

set -e

ROOT=$(CDPATH= cd -- "$(dirname -- "$(readlink -f -- "$0")")" && pwd)
APPS="$HOME/.local/share/applications"
AUTOSTART="$HOME/.config/autostart"
NAME=desktop-widgets.desktop

if [ "$1" = "--uninstall" ]; then
    rm -f "$APPS/$NAME" "$AUTOSTART/$NAME"
    pkill -f "$ROOT/src/main.js" 2>/dev/null || true
    echo "Kaldırıldı. Ayarlarınız ~/.config/desktop-widgets içinde duruyor."
    exit 0
fi

command -v gjs   >/dev/null || { echo "gjs bulunamadı (paket: gjs)"; exit 1; }
command -v xprop >/dev/null || { echo "xprop bulunamadı (paket: xorg-xprop)"; exit 1; }

if ! pkg-config --exists webkitgtk-6.0; then
    echo "WebKitGTK 6.0 bulunamadı (paket: webkit2gtk-6.0 / webkitgtk-6.0)"
    exit 1
fi

mkdir -p "$APPS" "$AUTOSTART"
sed "s|@BINDIR@|$ROOT/bin|g" "$ROOT/data/desktop-widgets.desktop.in" > "$APPS/$NAME"
cp "$APPS/$NAME" "$AUTOSTART/$NAME"
chmod +x "$ROOT/bin/desktop-widgets"

echo "Kuruldu."
echo "  Şimdi başlat : $ROOT/bin/desktop-widgets"
echo "  Oturum açılışında otomatik başlayacak."
