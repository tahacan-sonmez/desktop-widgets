# Masaüstü Widget'ları

GNOME 50 / Wayland için macOS tarzı bir masaüstü widget panosu.
Widget'ların tamamı **HTML + CSS + JavaScript** ile yazılır; veriler GJS tarafındaki
sağlayıcılardan gelir.

![Pano](docs/board.png)

- **24 widget** — saat, takvim, hava durumu, sistem, medya, piyasalar, haberler,
  notlar, Obsidian ve daha fazlası
- **Liquid Glass görünümü** — gerçek buzlu cam, açık/koyu tema, macOS sistem paleti
- **Sürükle-bırak pano** — beş boyut, ızgaraya hizalama, kalıcı yerleşim
- **Çözünürlüğe uyum** — ızgara ve tipografi ekran yüksekliğine göre ölçeklenir
- **Bağımlılık yok** — kurulum betiği ve dağıtım paketleri dışında hiçbir şey gerekmez;
  ağ istekleri anahtarsız, ücretsiz uç noktalara gider

## Neden uzantı değil?

GNOME Shell uzantıları shell sürecinin içinde GJS + Clutter/St ile çalışır ve
**HTML render edemez** — WebKit shell'e gömülemez. Bu yüzden proje, WebKitGTK 6.0
kullanan bağımsız bir GTK4 uygulaması olarak yazıldı ve pencere masaüstü katmanına
çivilendi. Sonuç kullanıcı açısından aynı: duvar kâğıdının üstünde, pencerelerin
altında duran, tüm çalışma alanlarında görünen widget'lar.

Mutter `wlr-layer-shell` protokolünü uygulamadığı için pencere XWayland üzerinde
açılır (`GDK_BACKEND=x11`) ve EWMH ile `_NET_WM_WINDOW_TYPE_DESKTOP` olarak
işaretlenir — bkz. [src/x11.js](src/x11.js).

## Gereksinimler

| Paket | Arch / CachyOS |
|---|---|
| GJS | `gjs` |
| GTK4 | `gtk4` |
| WebKitGTK 6.0 | `webkitgtk-6.0` |
| xprop | `xorg-xprop` |

```bash
sudo pacman -S --needed gjs gtk4 webkitgtk-6.0 xorg-xprop
```

## Kurulum

```bash
./install.sh
./bin/desktop-widgets
```

`install.sh` uygulama kaydını ve oturum açılışı girdisini oluşturur; proje dizinini
olduğu yerde bırakır. Kaldırmak için `./install.sh --uninstall`.

## Kullanım

| İşlem | Nasıl |
|---|---|
| Menüyü aç | Masaüstünde sağ tık |
| Widget ekle | Sağ tık → *Widget ekle…* |
| Düzenleme modu | Sağ tık → *Düzenleme modu* (çıkış: `Esc`) |
| Taşı | Düzenleme modunda sürükle — ya da `Ctrl` basılı tutup sürükle |
| Boyut değiştir | Düzenleme modunda widget'a çift tıkla |
| Kaldır | Düzenleme modunda sol üstteki ✕ |
| Widget ayarları | Düzenleme modunda sağ üstteki ⚙ |
| Hizala | Sağ tık → *Izgaraya hizala* |
| Yerleşimi sıfırla | Sağ tık → *Yerleşimi sıfırla* |
| Açık / koyu tema | Sağ tık → *Görünüm* (Otomatik → Açık → Koyu). Varsayılan **koyu**; *Otomatik* GNOME'un `color-scheme` ayarını izler. |
| Cam efekti | Sağ tık → *Cam efekti* |
| Yenile | Sağ tık → *Yenile* |

Yerleşim, notlar ve anımsatıcılar `~/.config/desktop-widgets/` altında JSON olarak tutulur.

### Ölçek

Widget boyutu ekran çözünürlüğünden türetilir. CSS 1080p'de 150 px'lik hücreye
göre yazıldı; gerçek hücre `screen.height / 1080` oranıyla büyütülür ve aynı
çarpan `--ui-scale` olarak widget gövdesine `transform: scale()` ile uygulanır.
Böylece tipografi, iç boşluklar ve göstergeler ızgarayla birlikte ölçeklenir —
yerleşim her çözünürlükte aynı davranır.

`screen.height` mantıksal CSS pikseli olduğu için HiDPI doğru çalışır: 4K ekran
%200 ölçeklemede 1080 bildirir ve çarpan 1 çıkar; %100'de 2160 bildirir ve
çarpan 2 olur. Çarpan 0.75–2.25 arasına sıkıştırılır.

İnce ayar için `settings.json` içine bir `scale` çarpanı yazılabilir
(ör. `"scale": 1.2` widget'ları %20 büyütür).

### Obsidian

Obsidian widget'ı kasanızı `~/.config/obsidian/obsidian.json` üzerinden bulur; birden
çok kasa varsa açık olanı seçer, ⚙ ile değiştirebilirsiniz. Bir nota tıklamak onu
`obsidian://open` ile Obsidian'da açar. Alttaki satıra yazıp Enter'a basmak günlük
nota zaman damgalı bir madde ekler — günlük not yoksa oluşturulur, biçim
`.obsidian/daily-notes.json` dosyasından okunur (`YYYY`, `MM`, `DD` belirteçleri).
Yazma işlemleri kasa dizininin dışına çıkamaz.

## Widget'lar

| Widget | Veri kaynağı |
|---|---|
| Saat, Dünya Saati, Takvim, Aylık Takvim | yerel |
| Hava Durumu, Hava Tahmini, Hava Kalitesi | Open-Meteo (anahtarsız) |
| Piller | `/sys/class/power_supply` |
| Piller (Aygıtlar) | `/sys` + UPower + BlueZ `Battery1` + AirPods BLE yayını |
| Sistem, Bu Bilgisayar | `/proc`, `/sys` |
| Şu An Çalıyor | MPRIS2 (D-Bus); kapak için YouTube küçük resmi |
| Anımsatıcılar, Not, Notlar | yerel JSON |
| Obsidian | Obsidian kasası (`~/.config/obsidian/obsidian.json`) |
| Fotoğraflar | XDG Resimler klasörü |
| Borsa | Yahoo Finance |
| Kripto | CoinGecko |
| Döviz | Frankfurter |
| Haberler | RSS / Atom |
| Etkinlikler | yerel JSON (elle girilir — makinede takvim kaynağı yok) |
| Hesap Makinesi, Zamanlayıcı | yerel |

Ağ isteklerinin tamamı GJS tarafında libsoup ile yapılır; web tarafı CORS'a takılmaz
ve dışarıya doğrudan istek atmaz.

## Kendi widget'ını yazmak

`web/js/widgets/` altına bir dosya ekleyip `index.html`'e `<script>` satırını koyun:

```js
(function () {
  const { define, call, el, fmt, scheduler } = window.Widgets;

  define({
    type: 'ping',
    name: 'Ping',
    icon: '📡',
    category: 'Araçlar',
    description: 'Örnek widget.',
    sizes: ['small', 'medium'],

    mount(ctx) {
      const line = el('div', { class: 'widget-title', text: 'Merhaba' });
      ctx.root.appendChild(line);

      // scheduler.every temizleyici döndürür; onu mount'tan döndürün.
      return scheduler.every(5, () => {
        call('system.cpu').then((cpu) => {
          line.textContent = `CPU ${fmt.percent(cpu.usage)}`;
        });
      });
    },
  });
})();
```

`mount(ctx)` şunları alır:

- `ctx.root` — widget'ın içi (`.widget-body`)
- `ctx.size` — geçerli boyut
- `ctx.config` / `ctx.saveConfig(patch)` — kalıcı widget ayarları
- `ctx.node` — dış widget kutusu (yüzey sınıfı eklemek için)
- döndürülen fonksiyon widget kaldırılırken çağrılır

### Yüzeyler

macOS'ta her widget uygulamasının zeminini taşır. `define({ surface: '…' })` ile
seçilir:

| Yüzey | Görünüm | Kullanan |
|---|---|---|
| *(yok)* | Buzlu cam materyali | Sistem, Medya, Piyasalar, Haberler |
| `card` | Beyaz kart (koyu temada siyah) | Saat, Takvim, Anımsatıcılar, Notlar, Obsidian |
| `weather` | Gökyüzü mavisi; `.is-night` ile lacivert | Hava Durumu, Hava Tahmini |

Widget içi düğmeler için `.w-btn` / `.w-btn--primary` kapsül sınıfları vardır.

Yüzeyler `--text` ve `--text-dim` gibi anahtarları kendi içinde ezer, böylece
renkli zeminde metin okunur kalır. Yeni yüzey eklemek için `base.css` içindeki
"Yüzeyler" bölümüne bir `.widget--surface-<ad>` kuralı yazmanız yeterli.

### Katman sırası

Liquid Glass görünümü `.widget` üzerinde üç katman kullanır ve sıralama önemlidir:

| z-index | Katman |
|---|---|
| 1 | `::after` — sol üstten gelen ışık lekesi |
| 2 | `::before` — kenar kırılma halkası |
| 3 | `.widget-body` — widget içeriği |
| 4 | `.widget-chip` — ✕ ve ⚙ rozetleri |

Rozetler gövdenin üstünde kalmalı; aksi hâlde gövde tıklamaları yutar.

İsteğe bağlı `settings(ctx)` tanımlarsanız ayarlar penceresine kendi alanlarınızı
eklersiniz.

### Yeni veri kaynağı

`src/providers/` altına modül ekleyin ve `src/providers/index.js` içinde
`bridge.registerNamespace('ad', { metot })` ile kaydedin. Web tarafından
`call('ad.metot', params)` ile erişilir; dönen değer JSON'a çevrilebilir olmalı.

## Bilinen sınırlar

- **Buzlu cam duvar kâğıdına bağlı.** WebKit kendi yüzeyinin arkasını göremediği
  için duvar kâğıdı GSettings'ten okunup sayfaya ekranla aynı hizada çizilir ve
  `backdrop-filter` onu bulanıklaştırır. Duvar kâğıdı okunamazsa (düz renk arka
  plan, alışılmadık `picture-options`, çok monitörlü kurulumlarda hizasızlık)
  efekt kapanır ve yarı saydam görünüme düşülür. Sağ tık menüsünden de kapatılabilir.
- Pano tam ekrandır ve masaüstüne yapılan tıklamaları alır. GNOME'da varsayılan
  olarak masaüstü simgeleri bulunmadığı için pratikte bir kaybı yok; ancak Masaüstü
  simgeleri uzantısı kullanıyorsanız çakışır.
- Bazı sürücülerde WebKit'in DMA-BUF yolu boş kare verir. `bin/desktop-widgets`
  içindeki `WEBKIT_DISABLE_DMABUF_RENDERER=1` satırının yorumunu kaldırın.
- **Chrome kapak vermez.** `mpris:artUrl` olarak verdiği geçici dosyayı hemen
  sildiği için yol ölüdür. Tarayıcıda çalan içerik için kapak, parça başlığı
  YouTube'da aranıp video kimliğinden kurulur — sonuç 6 saat önbelleklenir.
  YouTube işaretlemesini değiştirirse arama sessizce başarısız olur ve widget
  oynatıcının uygulama simgesine, o da yoksa parçadan türetilen renge düşer.
- Pil kalan süresi `power_now` ya da `current_now` gerektirir; bildirmeyen
  dizüstülerde widget pil sağlığını gösterir.
- **AirPods pili BLE yayınından okunur.** BlueZ, AirPods için `org.bluez.Battery1`
  arayüzünü yalnızca `/etc/bluetooth/main.conf` içinde `Experimental = true` iken
  açar. Bu root gerektirdiği için widget bunun yerine Apple'ın yakınlık yayınını
  (üretici kimliği `0x004C`, ileti tipi `0x07`) çözüyor — bkz.
  [src/providers/airpods.js](src/providers/airpods.js). Yayını yakalamak için BLE
  taraması gerekir; sürekli açık kalmasın diye 2 dakikada bir 6 saniyelik
  yoklama yapılır, okuma 10 dakika taze sayılır. Alan konumları Apple'ın
  belgelenmemiş biçiminden geldiği için biçim değişirse çözümleme sessizce
  başarısız olur ve yalnızca diğer piller listelenir.

  `Experimental = true` yapmayı tercih ederseniz BlueZ pili kendisi bildirir ve
  widget onu (BLE yolundan önce) kullanır — tarama da gereksizleşir.

## Katkı

Yeni bir widget eklemek için yukarıdaki *Kendi widget'ını yazmak* bölümü yeterli:
`web/js/widgets/` altına bir dosya, `index.html`'e bir `<script>` satırı. Yeni bir
veri kaynağı gerekiyorsa `src/providers/` altına modül ekleyip
`src/providers/index.js` içinde kaydedin.

Kod yorumları ve arayüz metinleri Türkçedir; aynı dilde devam etmeniz yeterli.

## Lisans

[MIT](LICENSE)
