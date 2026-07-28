# Aset Suara

Folder ini menampung efek suara game. **Aplikasi berjalan normal tanpa file apa pun di sini** — setiap suara yang belum ada hanya dilewati diam-diam.

## Cara menambahkan suara

1. Taruh file `.mp3` di folder ini dengan nama persis seperti tabel di bawah.
2. Buka [src/audio/sounds.ts](../../src/audio/sounds.ts), cari fungsi `loadAsset`.
3. Hapus tanda komentar (`//`) pada baris yang sesuai.
4. Jalankan ulang aplikasi. Tidak ada perubahan kode lain yang diperlukan.

Metro (bundler React Native) hanya bisa memuat aset lewat `require()` dengan path harfiah, jadi baris-baris itu tidak bisa dibuat otomatis.

## File yang dibutuhkan

| Nama file | Kapan berbunyi | Karakter yang cocok |
|---|---|---|
| `match.mp3` | Mencocokkan 3 hewan | Ceria, pendek, seperti "pop" lembut |
| `cascade.mp3` | Reaksi berantai (match otomatis) | Mirip `match` tapi sedikit lebih tinggi |
| `booster.mp3` | Roket/bom/pelangi meledak | Lebih bertenaga, tetap ramah anak |
| `fall.mp3` | Hewan baru berjatuhan | **Sangat pelan**, seperti gemerisik |
| `win.mp3` | Level selesai | Riang, jingle pendek |
| `lose.mp3` | Langkah habis | Lembut & menyemangati — **jangan** terdengar menghukum |
| `tap.mp3` | Menekan tombol | Klik halus |
| `star.mp3` | Melewati ambang bintang | Paling memuaskan; momen hadiah utama |

## Ketentuan teknis

- **Format:** `.mp3` (didukung Android & iOS)
- **Durasi:** 0,2–0,5 detik untuk efek; `win`/`lose` boleh sampai 1,5 detik
- **Ukuran:** ≤50 KB per file — ukuran aplikasi penting untuk HP kelas bawah
- **Channel:** mono sudah cukup, menghemat separuh ukuran
- **Volume:** normalisasi ke sekitar −3 dBFS; keseimbangan volume diatur di kode ([soundLogic.ts](../../src/audio/soundLogic.ts))

## Catatan untuk target anak SD

- **Hindari suara mengagetkan.** Tanpa nada tajam mendadak atau bunyi ledakan keras.
- **`lose.mp3` tidak boleh terdengar menghukum.** Anak yang kalah sudah kecewa; suaranya sebaiknya mengajak mencoba lagi, bukan menegaskan kegagalan.
- **Uji dengan volume penuh di HP murni.** Speaker HP kelas bawah mendistorsi bass jauh lebih cepat daripada headphone.

## Membuat sendiri

Kedelapan file di folder ini **sudah dibuat** lewat sintesis prosedural. Untuk
meregenerasi (misal setelah mengubah nada atau durasi):

```powershell
python assets\sounds\synth-sfx.py
```

[`synth-sfx.py`](synth-sfx.py) menghitung gelombangnya dari nol dengan pustaka
standar Python — tanpa numpy, tanpa akun, tanpa biaya — lalu memanggil
[`process-sfx.ps1`](process-sfx.ps1) untuk normalisasi puncak dan encoding MP3.
Semua angka yang menentukan karakter suara ada di dict `SPECS` di puncak file.

Hasilnya deterministik: menjalankan ulang memberi file yang identik, sehingga
perbandingan saat tweaking bisa diandalkan.

**Alternatif dengan AI generatif:** lihat [PANDUAN-AI.md](PANDUAN-AI.md) — berisi
prompt siap-pakai per suara. Berguna kalau ingin mengganti sebagian suara,
terutama `win`/`star` yang paling diuntungkan tekstur sungguhan. Perlu memeriksa
lisensi komersial tiap layanan.

## Musik latar

Empat loop, dibuat oleh script yang sama:

| Nama file | Kapan berbunyi | Karakter |
|---|---|---|
| `music-menu.mp3` | Layar utama dan Toko | Paling hangat; tempat memilih level |
| `music-level-easy.mp3` | Level 1–5 | Sedikit lebih hidup |
| `music-level-mid.mp3` | Level 6–12 | Lebih lapang, nada lebih panjang |
| `music-level-hard.mp3` | Level 13–20 | Paling tenang, hampir drone |

Age gate **senyap** — layar netral yang menanyakan tahun lahir, tidak pantas
diberi musik.

### Kenapa tier belakang justru lebih tenang

Berlawanan dengan kebiasaan, dan itu sengaja. Komentar di
[levels/index.ts](../../src/game/levels/index.ts) mencatat satu playthrough level 1
mencetak **~19.800 poin** sementara level 20 hanya **~1.700** — papan enam-hewan
jauh lebih jarang menghasilkan cascade. Permainan belakangan lebih sepi dan
hati-hati, jadi soundtrack yang meningkat intensitasnya akan melawan permainannya
sendiri, dan melawan aturan tertulis di README utama yang melarang menciptakan
tekanan.

### Ketentuan teknis musik (berbeda dari efek)

- **Durasi:** 25–31 detik per loop (batas verifikasi 40 s)
- **Ukuran:** ≤300 KB (bukan 50 KB seperti efek); saat ini 173–212 KB
- **Bitrate:** 56 kbps mono
- **Volume runtime:** `MUSIC_VOLUME = 0.18` di
  [musicLogic.ts](../../src/audio/musicLogic.ts) — di bawah `VOLUMES.fall` (0.35),
  cue paling pelan, karena musik lebih ambient lagi

### Kenapa `declick()` tidak dipakai untuk musik

Fade 3 ms di kedua ujung — yang benar untuk efek — justru **menciptakan lubang yang
terdengar tepat di titik sambungan loop**. Batas loop harus sample-exact; `loop`
native player yang menangani sambungannya.

Untuk alasan yang sama, `process-sfx.ps1` melewati `silenceremove`, `afade`, dan
truncate `-t` untuk setiap spec dengan `IsLoop = $true`.

### Cara memeriksa sambungan loop tanpa mendengar

`synth-sfx.py` mencetak kolom `sambungan` — selisih sampel pertama dan terakhir.
Angka besar berarti diskontinuitas yang akan berbunyi klik. Yang tidak terlihat dari
angka itu: ekor nada yang **habis** sebelum bar terakhir selesai, yang terasa sebagai
sendatan. `music-level-easy` sempat mengalaminya (RMS 20 ms terakhir hanya 0,0010);
perbaikannya memperpanjang nota penutup melewati batas bar sehingga terbungkus ke
awal.

### Catatan: `tap.mp3` belum terhubung

`tap` terdaftar di `SoundKey` dan punya entri di `VOLUMES`, tapi **tidak ada
`playSound('tap')` di seluruh `src/`**. Filenya sudah dibuat dan siap, namun
sampai ada pemanggil di kode UI, cue itu tidak akan pernah berbunyi.

## Sumber aset gratis

Cari dengan kata kunci "casual game UI sounds" atau "puzzle game sfx" — pastikan lisensinya mengizinkan penggunaan komersial:

- [Kenney.nl](https://kenney.nl/assets?q=audio) — domain publik (CC0), sangat cocok untuk game kasual
- [freesound.org](https://freesound.org) — periksa lisensi tiap berkas
- [OpenGameArt.org](https://opengameart.org) — periksa lisensi tiap berkas
